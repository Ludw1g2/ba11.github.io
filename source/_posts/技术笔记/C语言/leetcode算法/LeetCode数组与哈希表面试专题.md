---
title: LeetCode 面试算法（一）—— 数组与哈希表：Two Sum、字母异位词和分组
date: 2026-08-04 15:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 哈希表
  - 数组
description: 面试高频数组与哈希表题型整理：Two Sum、Valid Anagram、Group Anagrams，重点讲清楚暴力法、哈希优化、C 语言手写哈希表和 C++ unordered_map 的写法。
---

刷 LeetCode 时，数组和哈希表是最早遇到、也是面试最常问的一类题。它们看起来简单，但很适合考察基本功：

- 会不会从暴力枚举想到“查找是否出现过”；
- 会不会分析时间复杂度；
- C 语言里能不能自己写一个小哈希表；
- C++ 里能不能正确使用 `unordered_map`、`unordered_set`；
- 是否知道计数数组、排序 key、字符串 key 等不同建模方式。

这篇从三个高频题型开始：

1. Two Sum：找两个数之和；
2. Valid Anagram：判断两个字符串是否为字母异位词；
3. Group Anagrams：把字母异位词分组。

## 1. 哈希表解决的核心问题

哈希表最常用于把一个问题从“每次都遍历查找”优化成“近似 O(1) 查找”。

比如 Two Sum：

```text
nums = [2, 7, 11, 15], target = 9
```

暴力思路：

```text
枚举 i
  枚举 j
    判断 nums[i] + nums[j] == target
```

时间复杂度是 `O(n^2)`。

哈希思路：

```text
遍历 nums[i]
  need = target - nums[i]
  如果 need 已经在哈希表中，答案出现
  否则把 nums[i] 放入哈希表
```

时间复杂度接近 `O(n)`。

面试里看到这些信号时，要想到哈希：

| 题目信号 | 常见建模 |
|---|---|
| 是否出现过 | `set` |
| 值到下标 | `map[value] = index` |
| 计数频率 | `map[value]++` |
| 字符串字符频率 | `int count[26]` |
| 分组 | 把某种特征做成 key |

## 2. Two Sum

题目：给定整数数组 `nums` 和目标值 `target`，返回两个数的下标，使它们相加等于 `target`。每个输入只对应一个答案，不能重复使用同一个元素。

### 2.1 暴力法

```c
int* twoSumBrute(int* nums, int numsSize, int target, int* returnSize)
{
    int* ans = (int*)malloc(sizeof(int) * 2);
    *returnSize = 0;

    for (int i = 0; i < numsSize; ++i) {
        for (int j = i + 1; j < numsSize; ++j) {
            if (nums[i] + nums[j] == target) {
                ans[0] = i;
                ans[1] = j;
                *returnSize = 2;
                return ans;
            }
        }
    }

    return ans;
}
```

复杂度：

```text
时间：O(n^2)
空间：O(1)，不算返回数组
```

暴力法面试时可以先讲，但不能停在这里。

### 2.2 C++ unordered_map 写法

```cpp
#include <vector>
#include <unordered_map>
using namespace std;

class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        unordered_map<int, int> index_map;

        for (int i = 0; i < (int)nums.size(); ++i) {
            int need = target - nums[i];

            auto it = index_map.find(need);
            if (it != index_map.end()) {
                return {it->second, i};
            }

            index_map[nums[i]] = i;
        }

        return {};
    }
};
```

关键点：

- 先查 `need`，再插入当前值；
- 这样可以避免 `target = 6`、当前值 `3` 时把自己用两次；
- map 保存的是“值 -> 下标”。

复杂度：

```text
时间：平均 O(n)
空间：O(n)
```

### 2.3 C 语言手写哈希表

LeetCode 的 C 语言环境没有 `unordered_map`。如果不用第三方 `uthash`，可以写一个简单链地址哈希表。

```c
#include <stdlib.h>

#define HASH_SIZE 20011

typedef struct HashNode {
    int key;
    int value;
    struct HashNode* next;
} HashNode;

static int hash_int(int key)
{
    long long x = key;
    if (x < 0) {
        x = -x;
    }
    return (int)(x % HASH_SIZE);
}

static HashNode* hash_find(HashNode** table, int key)
{
    int h = hash_int(key);
    HashNode* cur = table[h];
    while (cur != NULL) {
        if (cur->key == key) {
            return cur;
        }
        cur = cur->next;
    }
    return NULL;
}

static void hash_insert(HashNode** table, int key, int value)
{
    int h = hash_int(key);
    HashNode* node = (HashNode*)malloc(sizeof(HashNode));
    node->key = key;
    node->value = value;
    node->next = table[h];
    table[h] = node;
}

static void hash_free(HashNode** table)
{
    for (int i = 0; i < HASH_SIZE; ++i) {
        HashNode* cur = table[i];
        while (cur != NULL) {
            HashNode* next = cur->next;
            free(cur);
            cur = next;
        }
    }
}

int* twoSum(int* nums, int numsSize, int target, int* returnSize)
{
    HashNode** table = (HashNode**)calloc(HASH_SIZE, sizeof(HashNode*));
    int* ans = (int*)malloc(sizeof(int) * 2);
    *returnSize = 0;

    for (int i = 0; i < numsSize; ++i) {
        int need = target - nums[i];
        HashNode* found = hash_find(table, need);

        if (found != NULL) {
            ans[0] = found->value;
            ans[1] = i;
            *returnSize = 2;
            hash_free(table);
            free(table);
            return ans;
        }

        hash_insert(table, nums[i], i);
    }

    hash_free(table);
    free(table);
    return ans;
}
```

注意：

- `calloc` 初始化桶数组为 `NULL`；
- key 可能是负数，所以 hash 时处理负数；
- 找到答案前不要忘记释放哈希节点；
- LeetCode 要求返回的数组由调用方释放，所以 `ans` 不能在函数里 free。

## 3. Valid Anagram

题目：给定两个字符串 `s` 和 `t`，判断 `t` 是否是 `s` 的字母异位词。

例如：

```text
s = "anagram"
t = "nagaram"
true
```

如果题目限定只包含小写字母，最优方法不是哈希表，而是长度为 26 的计数数组。

### 3.1 C 语言计数数组

```c
#include <stdbool.h>
#include <string.h>

bool isAnagram(char* s, char* t)
{
    if (strlen(s) != strlen(t)) {
        return false;
    }

    int count[26] = {0};

    for (int i = 0; s[i] != '\0'; ++i) {
        count[s[i] - 'a']++;
        count[t[i] - 'a']--;
    }

    for (int i = 0; i < 26; ++i) {
        if (count[i] != 0) {
            return false;
        }
    }

    return true;
}
```

为什么可以同时 `++` 和 `--`？

```text
s 中出现一个字符，就加 1
t 中出现一个字符，就减 1
最后全部为 0，说明每个字符出现次数完全相同
```

复杂度：

```text
时间：O(n)
空间：O(1)，因为 26 是常量
```

### 3.2 C++ 写法

```cpp
#include <string>
#include <array>
using namespace std;

class Solution {
public:
    bool isAnagram(string s, string t) {
        if (s.size() != t.size()) {
            return false;
        }

        array<int, 26> count{};

        for (size_t i = 0; i < s.size(); ++i) {
            count[s[i] - 'a']++;
            count[t[i] - 'a']--;
        }

        for (int x : count) {
            if (x != 0) {
                return false;
            }
        }

        return true;
    }
};
```

## 4. Group Anagrams

题目：给定字符串数组，把字母异位词分到同一组。

示例：

```text
["eat","tea","tan","ate","nat","bat"]

结果：
[
  ["eat","tea","ate"],
  ["tan","nat"],
  ["bat"]
]
```

关键是为每个字符串设计一个“分组 key”。

常见 key：

1. 排序后的字符串：`eat -> aet`，`tea -> aet`；
2. 字符频率编码：`a1e1t1`；
3. 质数乘积：容易溢出，不推荐面试主写。

### 4.1 C++ 排序 key

```cpp
#include <vector>
#include <string>
#include <unordered_map>
#include <algorithm>
using namespace std;

class Solution {
public:
    vector<vector<string>> groupAnagrams(vector<string>& strs) {
        unordered_map<string, vector<string>> groups;

        for (const string& s : strs) {
            string key = s;
            sort(key.begin(), key.end());
            groups[key].push_back(s);
        }

        vector<vector<string>> ans;
        ans.reserve(groups.size());

        for (auto& kv : groups) {
            ans.push_back(move(kv.second));
        }

        return ans;
    }
};
```

复杂度：

```text
n = 字符串个数
k = 单个字符串最大长度
时间：O(n * k log k)
空间：O(n * k)
```

### 4.2 C++ 计数 key

如果字符串很长，排序成本会变高，可以用 26 维计数生成 key。

```cpp
#include <vector>
#include <string>
#include <unordered_map>
using namespace std;

class Solution {
public:
    vector<vector<string>> groupAnagrams(vector<string>& strs) {
        unordered_map<string, vector<string>> groups;

        for (const string& s : strs) {
            int count[26] = {0};
            for (char ch : s) {
                count[ch - 'a']++;
            }

            string key;
            for (int i = 0; i < 26; ++i) {
                key += '#';
                key += to_string(count[i]);
            }

            groups[key].push_back(s);
        }

        vector<vector<string>> ans;
        for (auto& kv : groups) {
            ans.push_back(move(kv.second));
        }
        return ans;
    }
};
```

为什么 key 要加分隔符？

```text
没有分隔符：
  [1, 11] 可能变成 "111"
  [11, 1] 也可能变成 "111"

有分隔符：
  "#1#11"
  "#11#1"
```

### 4.3 C 语言怎么写

C 语言版本会复杂很多，因为 LeetCode 要求返回 `char***`，还要维护每组大小、列大小和内存分配。面试时如果不是专门考 C 的内存管理，通常建议用 C++ 写这题。

如果必须用 C，核心思想仍然一样：

```text
字符串 -> 计算 key -> 查找分组 -> 加入该组
```

C 语言最容易错的地方：

- `char***` 返回值的内存布局；
- 每组字符串数组扩容；
- `returnSize` 和 `returnColumnSizes`；
- 字符串本身是否需要复制；
- 哈希表 key 的生命周期。

所以 C 语言面试中，`Two Sum` 很适合手写哈希，`Group Anagrams` 更适合讲思路或用 C++ 实现。

## 5. 面试总结

数组哈希题的套路：

```text
1. 暴力枚举关系
2. 观察内层循环是不是在“查找某个值”
3. 用哈希表保存已经见过的信息
4. 把 O(n^2) 降到 O(n)
```

常见边界：

- 数组为空；
- 只有一个元素；
- 有重复元素；
- 有负数；
- 字符串长度不同；
- 哈希 key 是否冲突；
- C 语言内存是否释放。

面试回答建议：

```text
先讲暴力法，说明复杂度；
再讲哈希优化，说明保存什么；
最后补边界和复杂度。
```

这一类题不难，但非常看基本功。C++ 的 `unordered_map` 能快速写出答案，C 语言手写哈希则能体现你对内存、链表和数组的理解。


---
title: LeetCode 面试算法（二）—— 双指针与滑动窗口：有序数组、反转字符串、最长无重复子串
date: 2026-08-04 16:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 双指针
  - 滑动窗口
description: 面试高频双指针和滑动窗口题型整理：Two Sum II、反转字符串、移除元素、最长无重复子串，讲清楚左右指针、快慢指针和窗口收缩条件。
---

双指针和滑动窗口是数组、字符串题里最常见的优化套路。

它们的核心不是“用了两个变量”，而是：**用两个指针维护一个有意义的区间或位置关系，避免重复扫描。**

常见类型：

| 类型 | 指针含义 | 代表题 |
|---|---|---|
| 左右指针 | 从两端向中间靠近 | Two Sum II、反转字符串 |
| 快慢指针 | 一个扫描，一个维护有效区间 | 移除元素、去重 |
| 滑动窗口 | `[left, right]` 表示当前窗口 | 最长无重复子串、最小覆盖子串 |

## 1. Two Sum II：有序数组找两数之和

题目：给定一个升序数组 `numbers`，找两个数之和等于 `target`，返回下标，题目下标从 1 开始。

示例：

```text
numbers = [2, 7, 11, 15], target = 9
返回 [1, 2]
```

### 1.1 为什么可以用左右指针

数组有序：

```text
left 指向较小值
right 指向较大值
sum = numbers[left] + numbers[right]
```

如果：

- `sum == target`：找到答案；
- `sum < target`：说明当前和太小，需要让左边变大，`left++`；
- `sum > target`：说明当前和太大，需要让右边变小，`right--`。

每次移动都会排除一批不可能答案。

### 1.2 C 语言实现

```c
#include <stdlib.h>

int* twoSum(int* numbers, int numbersSize, int target, int* returnSize)
{
    int left = 0;
    int right = numbersSize - 1;
    int* ans = (int*)malloc(sizeof(int) * 2);
    *returnSize = 0;

    while (left < right) {
        int sum = numbers[left] + numbers[right];

        if (sum == target) {
            ans[0] = left + 1;
            ans[1] = right + 1;
            *returnSize = 2;
            return ans;
        }

        if (sum < target) {
            left++;
        } else {
            right--;
        }
    }

    return ans;
}
```

复杂度：

```text
时间：O(n)
空间：O(1)，不算返回数组
```

### 1.3 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    vector<int> twoSum(vector<int>& numbers, int target) {
        int left = 0;
        int right = (int)numbers.size() - 1;

        while (left < right) {
            int sum = numbers[left] + numbers[right];

            if (sum == target) {
                return {left + 1, right + 1};
            }

            if (sum < target) {
                ++left;
            } else {
                --right;
            }
        }

        return {};
    }
};
```

## 2. 反转字符串

题目：原地反转字符数组。

```text
['h','e','l','l','o'] -> ['o','l','l','e','h']
```

### 2.1 C 语言实现

```c
void reverseString(char* s, int sSize)
{
    int left = 0;
    int right = sSize - 1;

    while (left < right) {
        char tmp = s[left];
        s[left] = s[right];
        s[right] = tmp;

        left++;
        right--;
    }
}
```

这类题的关键是“原地”：

```text
不能新建字符串返回；
只能交换左右两端字符；
空间复杂度 O(1)。
```

### 2.2 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    void reverseString(vector<char>& s) {
        int left = 0;
        int right = (int)s.size() - 1;

        while (left < right) {
            swap(s[left], s[right]);
            ++left;
            --right;
        }
    }
};
```

## 3. 移除元素：快慢指针

题目：给定数组 `nums` 和值 `val`，原地移除所有等于 `val` 的元素，返回新长度。

不要求保持被移除元素之后的内容。

示例：

```text
nums = [3,2,2,3], val = 3
返回 2，前两个元素为 [2,2]
```

### 3.1 快慢指针含义

```text
fast：扫描每一个元素
slow：下一个有效元素应该写入的位置
```

如果 `nums[fast] != val`，说明它应该保留：

```text
nums[slow] = nums[fast]
slow++
```

### 3.2 C 语言实现

```c
int removeElement(int* nums, int numsSize, int val)
{
    int slow = 0;

    for (int fast = 0; fast < numsSize; ++fast) {
        if (nums[fast] != val) {
            nums[slow] = nums[fast];
            slow++;
        }
    }

    return slow;
}
```

复杂度：

```text
时间：O(n)
空间：O(1)
```

### 3.3 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    int removeElement(vector<int>& nums, int val) {
        int slow = 0;

        for (int fast = 0; fast < (int)nums.size(); ++fast) {
            if (nums[fast] != val) {
                nums[slow++] = nums[fast];
            }
        }

        return slow;
    }
};
```

## 4. 最长无重复子串

题目：给定字符串 `s`，找出不含重复字符的最长子串长度。

示例：

```text
s = "abcabcbb"
答案 = 3
最长子串是 "abc"
```

这是滑动窗口经典题。

### 4.1 窗口定义

维护一个窗口：

```text
[left, right]
```

保证窗口内没有重复字符。

每次右指针加入一个字符：

```text
count[s[right]]++
```

如果这个字符出现次数超过 1，说明窗口非法，需要移动左指针直到窗口恢复合法：

```text
while count[s[right]] > 1:
    count[s[left]]--
    left++
```

每次窗口合法时更新答案：

```text
ans = max(ans, right - left + 1)
```

### 4.2 C 语言实现

如果字符串只按 ASCII 处理，可以用长度 128 或 256 的计数数组。

```c
#include <string.h>

static int max_int(int a, int b)
{
    return a > b ? a : b;
}

int lengthOfLongestSubstring(char* s)
{
    int count[256] = {0};
    int left = 0;
    int ans = 0;
    int n = (int)strlen(s);

    for (int right = 0; right < n; ++right) {
        unsigned char ch = (unsigned char)s[right];
        count[ch]++;

        while (count[ch] > 1) {
            unsigned char left_ch = (unsigned char)s[left];
            count[left_ch]--;
            left++;
        }

        ans = max_int(ans, right - left + 1);
    }

    return ans;
}
```

为什么使用 `unsigned char`？

```text
char 在某些编译器上可能是 signed char；
如果字符值大于 127，直接作为数组下标可能变成负数；
转成 unsigned char 更安全。
```

### 4.3 C++ 实现：计数窗口

```cpp
#include <string>
#include <array>
#include <algorithm>
using namespace std;

class Solution {
public:
    int lengthOfLongestSubstring(string s) {
        array<int, 256> count{};
        int left = 0;
        int ans = 0;

        for (int right = 0; right < (int)s.size(); ++right) {
            unsigned char ch = static_cast<unsigned char>(s[right]);
            count[ch]++;

            while (count[ch] > 1) {
                unsigned char left_ch = static_cast<unsigned char>(s[left]);
                count[left_ch]--;
                ++left;
            }

            ans = max(ans, right - left + 1);
        }

        return ans;
    }
};
```

### 4.4 C++ 实现：最后出现位置

还有一种写法：记录每个字符上一次出现的位置。

```cpp
#include <string>
#include <vector>
#include <algorithm>
using namespace std;

class Solution {
public:
    int lengthOfLongestSubstring(string s) {
        vector<int> last(256, -1);
        int left = 0;
        int ans = 0;

        for (int right = 0; right < (int)s.size(); ++right) {
            unsigned char ch = static_cast<unsigned char>(s[right]);

            if (last[ch] >= left) {
                left = last[ch] + 1;
            }

            last[ch] = right;
            ans = max(ans, right - left + 1);
        }

        return ans;
    }
};
```

这版不需要 `while`，但要理解：

```text
只有当字符上次出现位置 >= left 时，才说明它在当前窗口内重复。
```

## 5. 滑动窗口模板

很多窗口题都可以按这个模板想：

```text
初始化 left = 0
for right in [0, n):
    加入 s[right]

    while 窗口不满足条件:
        移除 s[left]
        left++

    更新答案
```

比如：

- 最长无重复子串：窗口不能有重复；
- 最小长度子数组：窗口和要大于等于 target；
- 找所有字母异位词：窗口长度固定为 `p.size()`；
- 最小覆盖子串：窗口需要包含目标字符频率。

## 6. 面试常见错误

### 6.1 left 移动条件写错

最长无重复子串里，遇到重复字符不一定直接 `left++` 一次就够。

例如：

```text
s = "abba"
```

如果处理第二个 `b` 后只移动一次，窗口可能仍然有重复。计数法要用 `while`。

### 6.2 窗口长度计算错

窗口 `[left, right]` 是闭区间：

```text
长度 = right - left + 1
```

如果写成 `right - left`，会少 1。

### 6.3 C 语言字符下标风险

```c
count[s[right]]++;
```

如果 `char` 是有符号类型，可能有负下标。更稳：

```c
count[(unsigned char)s[right]]++;
```

## 7. 总结

双指针的本质：

```text
用指针移动排除不可能答案。
```

滑动窗口的本质：

```text
用 left/right 维护一个满足条件的连续区间。
```

面试时讲清楚三件事：

1. 指针分别代表什么；
2. 什么时候移动哪个指针；
3. 移动后不变量是什么。

只要不变量讲清楚，这类题就不容易写乱。


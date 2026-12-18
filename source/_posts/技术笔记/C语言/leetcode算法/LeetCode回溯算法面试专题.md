---
title: LeetCode 面试算法（十）—— 回溯：子集、组合、全排列和括号生成
date: 2026-08-05 12:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 回溯
  - DFS
description: 面试高频回溯题整理：子集、组合、全排列、括号生成。重点讲路径、选择列表、结束条件、撤销选择，以及 C/C++ 实现方式。
---

回溯本质上是 DFS，只是它特别强调：

```text
做选择
递归
撤销选择
```

很多人写回溯会乱，是因为没有分清三个东西：

| 名称 | 含义 |
|---|---|
| path | 当前已经选择的内容 |
| choices | 当前还能选择什么 |
| result | 所有合法答案 |

回溯适合这些题：

- 子集；
- 组合；
- 全排列；
- 棋盘搜索；
- 括号生成；
- 分割字符串；
- N 皇后。

## 1. 回溯模板

通用模板：

```text
backtrack(path, choices):
    if 满足结束条件:
        保存 path
        return

    for choice in choices:
        if choice 不合法:
            continue

        做选择
        backtrack(path, 新 choices)
        撤销选择
```

代码结构：

```cpp
void backtrack(...) {
    if (结束条件) {
        ans.push_back(path);
        return;
    }

    for (...) {
        path.push_back(x);
        backtrack(...);
        path.pop_back();
    }
}
```

`path.pop_back()` 就是撤销选择。

## 2. 子集

题目：给定不含重复元素的数组，返回所有子集。

示例：

```text
nums = [1,2,3]

结果：
[]
[1]
[2]
[3]
[1,2]
[1,3]
[2,3]
[1,2,3]
```

### 2.1 思路

每个元素都有两种选择：

```text
选
不选
```

更常用的写法是：

```text
每到一个节点，都把当前 path 加入答案；
然后从 start 开始继续选后面的数。
```

### 2.2 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    vector<vector<int>> subsets(vector<int>& nums) {
        vector<vector<int>> ans;
        vector<int> path;
        backtrack(nums, 0, path, ans);
        return ans;
    }

private:
    void backtrack(vector<int>& nums, int start,
                   vector<int>& path, vector<vector<int>>& ans) {
        ans.push_back(path);

        for (int i = start; i < (int)nums.size(); ++i) {
            path.push_back(nums[i]);
            backtrack(nums, i + 1, path, ans);
            path.pop_back();
        }
    }
};
```

为什么递归传 `i + 1`？

```text
子集不能重复选择同一个元素；
也不关心顺序；
选了 nums[i] 后，只能往后选。
```

## 3. 组合

题目：从 `1..n` 中选出 `k` 个数的所有组合。

示例：

```text
n = 4, k = 2
[1,2], [1,3], [1,4], [2,3], [2,4], [3,4]
```

### 3.1 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    vector<vector<int>> combine(int n, int k) {
        vector<vector<int>> ans;
        vector<int> path;
        backtrack(1, n, k, path, ans);
        return ans;
    }

private:
    void backtrack(int start, int n, int k,
                   vector<int>& path, vector<vector<int>>& ans) {
        if ((int)path.size() == k) {
            ans.push_back(path);
            return;
        }

        for (int x = start; x <= n; ++x) {
            path.push_back(x);
            backtrack(x + 1, n, k, path, ans);
            path.pop_back();
        }
    }
};
```

### 3.2 剪枝优化

如果剩余数字不够选，就没必要继续。

还需要选：

```text
need = k - path.size()
```

当前从 `x` 开始到 `n` 一共有：

```text
n - x + 1
```

必须满足：

```text
n - x + 1 >= need
```

所以循环上界可以改成：

```cpp
for (int x = start; x <= n - need + 1; ++x)
```

优化版：

```cpp
void backtrack(int start, int n, int k,
               vector<int>& path, vector<vector<int>>& ans) {
    if ((int)path.size() == k) {
        ans.push_back(path);
        return;
    }

    int need = k - (int)path.size();
    for (int x = start; x <= n - need + 1; ++x) {
        path.push_back(x);
        backtrack(x + 1, n, k, path, ans);
        path.pop_back();
    }
}
```

## 4. 全排列

题目：给定不含重复数字的数组，返回所有排列。

示例：

```text
[1,2,3]

[1,2,3]
[1,3,2]
[2,1,3]
[2,3,1]
[3,1,2]
[3,2,1]
```

### 4.1 和组合的区别

组合：

```text
[1,2] 和 [2,1] 是同一个组合
```

排列：

```text
[1,2] 和 [2,1] 是不同排列
```

所以排列每一层都可以从所有元素里选，但不能重复使用同一个元素。需要 `used` 数组。

### 4.2 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    vector<vector<int>> permute(vector<int>& nums) {
        vector<vector<int>> ans;
        vector<int> path;
        vector<int> used(nums.size(), 0);
        backtrack(nums, used, path, ans);
        return ans;
    }

private:
    void backtrack(vector<int>& nums, vector<int>& used,
                   vector<int>& path, vector<vector<int>>& ans) {
        if (path.size() == nums.size()) {
            ans.push_back(path);
            return;
        }

        for (int i = 0; i < (int)nums.size(); ++i) {
            if (used[i]) {
                continue;
            }

            used[i] = 1;
            path.push_back(nums[i]);

            backtrack(nums, used, path, ans);

            path.pop_back();
            used[i] = 0;
        }
    }
};
```

撤销选择有两步：

```text
path.pop_back()
used[i] = 0
```

这两个都不能漏。

## 5. 括号生成

题目：给定 `n` 对括号，生成所有合法括号组合。

示例：

```text
n = 3
((()))
(()())
(())()
()(())
()()()
```

### 5.1 状态定义

递归中维护：

```text
left：已经使用的左括号数量
right：已经使用的右括号数量
path：当前字符串
```

规则：

```text
left < n 时，可以放左括号
right < left 时，可以放右括号
```

为什么右括号条件是 `right < left`？

```text
任何前缀中，右括号数量不能超过左括号数量。
```

### 5.2 C++ 实现

```cpp
#include <vector>
#include <string>
using namespace std;

class Solution {
public:
    vector<string> generateParenthesis(int n) {
        vector<string> ans;
        string path;
        backtrack(n, 0, 0, path, ans);
        return ans;
    }

private:
    void backtrack(int n, int left, int right,
                   string& path, vector<string>& ans) {
        if ((int)path.size() == 2 * n) {
            ans.push_back(path);
            return;
        }

        if (left < n) {
            path.push_back('(');
            backtrack(n, left + 1, right, path, ans);
            path.pop_back();
        }

        if (right < left) {
            path.push_back(')');
            backtrack(n, left, right + 1, path, ans);
            path.pop_back();
        }
    }
};
```

## 6. C 语言回溯怎么写

C 语言写回溯更麻烦，因为结果数组需要自己管理。

以括号生成为例，需要：

```text
char** ans
int returnSize
int capacity
char* path
```

简化实现：

```c
#include <stdlib.h>
#include <string.h>

static void add_answer(char*** ans, int* size, int* cap, char* path)
{
    if (*size >= *cap) {
        int new_cap = (*cap == 0) ? 16 : (*cap * 2);
        *ans = (char**)realloc(*ans, sizeof(char*) * new_cap);
        *cap = new_cap;
    }

    (*ans)[*size] = (char*)malloc(strlen(path) + 1);
    strcpy((*ans)[*size], path);
    (*size)++;
}

static void dfs(int n, int left, int right, int pos,
                char* path, char*** ans, int* size, int* cap)
{
    if (pos == 2 * n) {
        path[pos] = '\0';
        add_answer(ans, size, cap, path);
        return;
    }

    if (left < n) {
        path[pos] = '(';
        dfs(n, left + 1, right, pos + 1, path, ans, size, cap);
    }

    if (right < left) {
        path[pos] = ')';
        dfs(n, left, right + 1, pos + 1, path, ans, size, cap);
    }
}

char** generateParenthesis(int n, int* returnSize)
{
    char** ans = NULL;
    int cap = 0;
    char* path = (char*)malloc(2 * n + 1);

    *returnSize = 0;
    dfs(n, 0, 0, 0, path, &ans, returnSize, &cap);

    free(path);
    return ans;
}
```

注意：

- 每个答案字符串必须单独 `malloc`；
- `path` 是临时路径，不能直接把 `path` 指针塞进答案；
- 因为后续递归会覆盖 `path` 内容。

## 7. 回溯题常见错误

### 7.1 忘记撤销选择

```cpp
path.push_back(x);
backtrack(...);
path.pop_back();
```

`pop_back()` 不能漏。

### 7.2 start 和 used 混用

组合/子集：

```text
用 start，防止重复选择前面的元素
```

排列：

```text
用 used，因为每层都可以从所有元素中选
```

### 7.3 保存 path 时没有拷贝

C++ 的 `ans.push_back(path)` 会拷贝当前 vector/string。

C 语言必须自己复制，否则答案会全变成最后一次 path。

## 8. 总结

回溯三件套：

```text
path：当前路径
choices：选择列表
ans：结果集合
```

题型对应：

| 题型 | 关键 |
|---|---|
| 子集 | 每个节点都是答案，递归传 i+1 |
| 组合 | path.size()==k 时保存，使用 start |
| 排列 | path.size()==n 时保存，使用 used |
| 括号生成 | left<n 可放左，right<left 可放右 |

面试时不要只说“DFS 一下”，要讲：

```text
这一层有哪些选择；
怎么判断选择合法；
递归后如何撤销。
```


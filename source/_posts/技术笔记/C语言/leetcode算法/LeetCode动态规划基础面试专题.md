---
title: LeetCode 面试算法（六）—— 动态规划入门：爬楼梯、打家劫舍、最大子数组和
date: 2026-08-04 20:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 动态规划
  - 数组
description: 面试高频动态规划入门题整理：爬楼梯、打家劫舍、最大子数组和。重点讲 dp 定义、状态转移、初始化、滚动变量优化，以及 C/C++ 写法。
---

动态规划是很多同学刷题时最怕的一类。其实入门题并不神秘，核心就是：

```text
把大问题拆成小问题；
保存小问题答案；
用状态转移推出当前答案。
```

面试里讲 DP，最重要的是四件事：

1. `dp[i]` 表示什么；
2. 状态转移方程是什么；
3. 初始条件是什么；
4. 最终答案在哪里。

这篇用三个入门高频题建立感觉：

1. Climbing Stairs：爬楼梯；
2. House Robber：打家劫舍；
3. Maximum Subarray：最大子数组和。

## 1. 爬楼梯

题目：每次可以爬 1 或 2 阶，爬到第 `n` 阶有多少种方法？

示例：

```text
n = 2
方法：
1 + 1
2
答案 = 2

n = 3
方法：
1 + 1 + 1
1 + 2
2 + 1
答案 = 3
```

### 1.1 dp 定义

```text
dp[i] 表示爬到第 i 阶的方法数
```

### 1.2 状态转移

到第 `i` 阶，最后一步只有两种可能：

```text
从 i - 1 阶爬 1 阶
从 i - 2 阶爬 2 阶
```

所以：

```text
dp[i] = dp[i - 1] + dp[i - 2]
```

### 1.3 初始化

```text
dp[1] = 1
dp[2] = 2
```

### 1.4 C 语言实现

```c
int climbStairs(int n)
{
    if (n <= 2) {
        return n;
    }

    int prev2 = 1; /* dp[1] */
    int prev1 = 2; /* dp[2] */
    int cur = 0;

    for (int i = 3; i <= n; ++i) {
        cur = prev1 + prev2;
        prev2 = prev1;
        prev1 = cur;
    }

    return prev1;
}
```

这里没有开 `dp` 数组，而是用滚动变量：

```text
计算 dp[i] 只需要 dp[i - 1] 和 dp[i - 2]
```

空间从 `O(n)` 优化为 `O(1)`。

### 1.5 C++ 实现

```cpp
class Solution {
public:
    int climbStairs(int n) {
        if (n <= 2) {
            return n;
        }

        int prev2 = 1;
        int prev1 = 2;

        for (int i = 3; i <= n; ++i) {
            int cur = prev1 + prev2;
            prev2 = prev1;
            prev1 = cur;
        }

        return prev1;
    }
};
```

## 2. 打家劫舍

题目：给定数组 `nums`，每个元素表示一家金额。不能偷相邻两家，求最大金额。

示例：

```text
nums = [1,2,3,1]
答案 = 4
偷第 0 家和第 2 家
```

### 2.1 dp 定义

```text
dp[i] 表示考虑前 i 家，也就是下标 0..i 的最大金额
```

### 2.2 状态转移

对第 `i` 家有两种选择：

```text
不偷第 i 家：dp[i - 1]
偷第 i 家：dp[i - 2] + nums[i]
```

取最大：

```text
dp[i] = max(dp[i - 1], dp[i - 2] + nums[i])
```

### 2.3 初始化

```text
dp[0] = nums[0]
dp[1] = max(nums[0], nums[1])
```

### 2.4 C 语言实现

```c
static int max_int(int a, int b)
{
    return a > b ? a : b;
}

int rob(int* nums, int numsSize)
{
    if (numsSize == 0) {
        return 0;
    }
    if (numsSize == 1) {
        return nums[0];
    }

    int prev2 = nums[0];
    int prev1 = max_int(nums[0], nums[1]);

    for (int i = 2; i < numsSize; ++i) {
        int cur = max_int(prev1, prev2 + nums[i]);
        prev2 = prev1;
        prev1 = cur;
    }

    return prev1;
}
```

### 2.5 C++ 实现

```cpp
#include <vector>
#include <algorithm>
using namespace std;

class Solution {
public:
    int rob(vector<int>& nums) {
        if (nums.empty()) {
            return 0;
        }
        if (nums.size() == 1) {
            return nums[0];
        }

        int prev2 = nums[0];
        int prev1 = max(nums[0], nums[1]);

        for (int i = 2; i < (int)nums.size(); ++i) {
            int cur = max(prev1, prev2 + nums[i]);
            prev2 = prev1;
            prev1 = cur;
        }

        return prev1;
    }
};
```

复杂度：

```text
时间：O(n)
空间：O(1)
```

## 3. 最大子数组和

题目：给定整数数组，找到和最大的连续子数组。

示例：

```text
nums = [-2,1,-3,4,-1,2,1,-5,4]
答案 = 6
子数组 [4,-1,2,1]
```

这是 Kadane 算法，也是动态规划。

### 3.1 dp 定义

```text
dp[i] 表示以 nums[i] 结尾的最大连续子数组和
```

注意：必须以 `i` 结尾。

### 3.2 状态转移

以 `nums[i]` 结尾的最大子数组有两种：

```text
只选 nums[i]
接在前一个最大子数组后面：dp[i - 1] + nums[i]
```

所以：

```text
dp[i] = max(nums[i], dp[i - 1] + nums[i])
```

全局答案：

```text
ans = max(ans, dp[i])
```

### 3.3 C 语言实现

```c
static int max_int(int a, int b)
{
    return a > b ? a : b;
}

int maxSubArray(int* nums, int numsSize)
{
    int cur = nums[0];
    int ans = nums[0];

    for (int i = 1; i < numsSize; ++i) {
        cur = max_int(nums[i], cur + nums[i]);
        ans = max_int(ans, cur);
    }

    return ans;
}
```

为什么不能把 `ans` 初始化为 0？

```text
如果数组全是负数，例如 [-3, -2, -5]
最大子数组和应该是 -2
如果 ans 初始化为 0，会错误返回 0
```

### 3.4 C++ 实现

```cpp
#include <vector>
#include <algorithm>
using namespace std;

class Solution {
public:
    int maxSubArray(vector<int>& nums) {
        int cur = nums[0];
        int ans = nums[0];

        for (int i = 1; i < (int)nums.size(); ++i) {
            cur = max(nums[i], cur + nums[i]);
            ans = max(ans, cur);
        }

        return ans;
    }
};
```

## 4. DP 做题模板

动态规划题可以按这个顺序写：

### 4.1 定义状态

问自己：

```text
dp[i] 是什么？
dp[i][j] 是什么？
```

定义必须清楚。比如最大子数组和里：

```text
dp[i] 不是前 i 个元素的最大子数组和；
dp[i] 是以 i 结尾的最大子数组和。
```

这两个定义会导致完全不同的转移。

### 4.2 找状态转移

通常从“最后一步”思考：

```text
爬楼梯：最后一步从 i-1 或 i-2 来
打家劫舍：第 i 家偷或不偷
最大子数组：nums[i] 单独开始，或接在前一个子数组后面
```

### 4.3 初始化

DP 很多错误来自初始化：

```text
dp[0] 是什么？
dp[1] 是否存在？
空数组怎么处理？
```

### 4.4 返回答案

有的题答案是：

```text
dp[n]
dp[n - 1]
max(dp[i])
```

不要默认最后一个状态就是答案。

## 5. 递归、记忆化和 DP 的关系

以爬楼梯为例，最自然的递归：

```c
int climb(int n)
{
    if (n <= 2) {
        return n;
    }
    return climb(n - 1) + climb(n - 2);
}
```

问题是重复计算：

```text
climb(5)
  climb(4)
    climb(3)
  climb(3)
```

`climb(3)` 被算了多次。

记忆化递归：

```c
static int dfs(int n, int* memo)
{
    if (n <= 2) {
        return n;
    }
    if (memo[n] != 0) {
        return memo[n];
    }

    memo[n] = dfs(n - 1, memo) + dfs(n - 2, memo);
    return memo[n];
}
```

动态规划则是从小到大填表：

```text
dp[1] -> dp[2] -> dp[3] -> ... -> dp[n]
```

三者关系：

```text
暴力递归：自顶向下，大量重复
记忆化递归：自顶向下，保存结果
动态规划：自底向上，按顺序填表
```

## 6. 面试常见错误

### 6.1 dp 定义模糊

如果说不清 `dp[i]` 表示什么，代码通常会靠感觉写。

### 6.2 初始化漏掉小规模输入

例如打家劫舍：

```text
numsSize == 0
numsSize == 1
numsSize == 2
```

都要安全。

### 6.3 最大子数组和初始化为 0

全负数场景会错。

### 6.4 滚动变量更新顺序错

打家劫舍里：

```c
int cur = max(prev1, prev2 + nums[i]);
prev2 = prev1;
prev1 = cur;
```

不能先改 `prev1`，否则 `prev2` 会丢。

## 7. 总结

DP 入门题先掌握这三类：

| 题目 | dp 定义 | 转移 |
|---|---|---|
| 爬楼梯 | `dp[i]` 到第 i 阶方法数 | `dp[i-1] + dp[i-2]` |
| 打家劫舍 | `dp[i]` 前 i 家最大金额 | `max(dp[i-1], dp[i-2]+nums[i])` |
| 最大子数组和 | `dp[i]` 以 i 结尾最大和 | `max(nums[i], dp[i-1]+nums[i])` |

面试中讲 DP，按这个顺序：

```text
我先定义 dp[i] 的含义；
然后从最后一步推状态转移；
再处理初始化；
最后说明答案和复杂度。
```

动态规划不是背题，而是把“当前状态依赖哪些更小状态”讲清楚。


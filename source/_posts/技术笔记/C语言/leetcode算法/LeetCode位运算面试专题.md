---
title: LeetCode 面试算法（十一）—— 位运算：只出现一次的数字、汉明重量、位掩码和异或技巧
date: 2026-08-05 13:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 位运算
  - 异或
description: 面试高频位运算题整理：只出现一次的数字、汉明重量、2 的幂、缺失数字、位掩码枚举。重点讲与或异或、n & (n-1)、C/C++ 写法和常见陷阱。
---

位运算在嵌入式、驱动、协议、寄存器配置中非常常见，算法面试里也经常出现。

基础运算：

| 运算 | 符号 | 含义 |
|---|---|---|
| 与 | `&` | 两位都为 1 才为 1 |
| 或 | `|` | 任一位为 1 就为 1 |
| 异或 | `^` | 两位不同为 1，相同为 0 |
| 取反 | `~` | 0/1 翻转 |
| 左移 | `<<` | 乘 2 的幂 |
| 右移 | `>>` | 除 2 的幂，注意符号位 |

## 1. 异或性质

异或最常用的性质：

```text
x ^ x = 0
x ^ 0 = x
a ^ b ^ a = b
异或满足交换律和结合律
```

所以：

```text
2 ^ 3 ^ 2 = 3
```

## 2. 只出现一次的数字

题目：数组中每个元素都出现两次，只有一个元素出现一次，找出它。

示例：

```text
[4,1,2,1,2] -> 4
```

### 2.1 思路

把所有数异或起来：

```text
4 ^ 1 ^ 2 ^ 1 ^ 2
= 4 ^ (1 ^ 1) ^ (2 ^ 2)
= 4 ^ 0 ^ 0
= 4
```

### 2.2 C 语言实现

```c
int singleNumber(int* nums, int numsSize)
{
    int ans = 0;

    for (int i = 0; i < numsSize; ++i) {
        ans ^= nums[i];
    }

    return ans;
}
```

### 2.3 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    int singleNumber(vector<int>& nums) {
        int ans = 0;
        for (int x : nums) {
            ans ^= x;
        }
        return ans;
    }
};
```

复杂度：

```text
时间：O(n)
空间：O(1)
```

## 3. 汉明重量

题目：返回一个无符号整数二进制表示中 1 的个数。

示例：

```text
n = 00000000000000000000000000001011
答案 = 3
```

### 3.1 普通检查每一位

```c
#include <stdint.h>

int hammingWeight(uint32_t n)
{
    int count = 0;

    while (n != 0) {
        count += n & 1U;
        n >>= 1;
    }

    return count;
}
```

### 3.2 `n & (n - 1)` 技巧

性质：

```text
n & (n - 1) 会消掉 n 最低位的 1
```

例子：

```text
n      = 101100
n - 1  = 101011
结果   = 101000
```

代码：

```c
#include <stdint.h>

int hammingWeight(uint32_t n)
{
    int count = 0;

    while (n != 0) {
        n &= (n - 1);
        count++;
    }

    return count;
}
```

这个循环执行次数等于 1 的个数。

C++：

```cpp
#include <cstdint>
using namespace std;

class Solution {
public:
    int hammingWeight(uint32_t n) {
        int count = 0;
        while (n != 0) {
            n &= (n - 1);
            ++count;
        }
        return count;
    }
};
```

## 4. 判断是否为 2 的幂

题目：判断整数 `n` 是否是 2 的幂。

2 的幂二进制只有一个 1：

```text
1  = 0001
2  = 0010
4  = 0100
8  = 1000
```

所以：

```text
n > 0 && (n & (n - 1)) == 0
```

C 语言：

```c
#include <stdbool.h>

bool isPowerOfTwo(int n)
{
    return n > 0 && (n & (n - 1)) == 0;
}
```

C++：

```cpp
class Solution {
public:
    bool isPowerOfTwo(int n) {
        return n > 0 && (n & (n - 1)) == 0;
    }
};
```

为什么要 `n > 0`？

```text
0 & -1 == 0
但 0 不是 2 的幂
负数也不是
```

## 5. 缺失数字

题目：数组包含 `[0, n]` 中的 `n` 个数，缺失一个，找出缺失数字。

示例：

```text
nums = [3,0,1]
n = 3
缺失 2
```

### 5.1 异或思路

把 `0..n` 和数组所有元素一起异或：

```text
0 ^ 1 ^ 2 ^ 3 ^ 3 ^ 0 ^ 1 = 2
```

C：

```c
int missingNumber(int* nums, int numsSize)
{
    int ans = numsSize;

    for (int i = 0; i < numsSize; ++i) {
        ans ^= i;
        ans ^= nums[i];
    }

    return ans;
}
```

C++：

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    int missingNumber(vector<int>& nums) {
        int ans = (int)nums.size();

        for (int i = 0; i < (int)nums.size(); ++i) {
            ans ^= i;
            ans ^= nums[i];
        }

        return ans;
    }
};
```

也可以用求和，但求和可能溢出，异或更稳。

## 6. 位掩码枚举子集

如果集合大小为 `n`，每个元素选或不选，一共有：

```text
2^n
```

可以用一个整数的二进制位表示选择状态。

例如 `nums = [1,2,3]`：

```text
mask = 000 -> []
mask = 001 -> [1]
mask = 010 -> [2]
mask = 011 -> [1,2]
mask = 100 -> [3]
...
```

C++ 子集写法：

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    vector<vector<int>> subsets(vector<int>& nums) {
        int n = (int)nums.size();
        vector<vector<int>> ans;

        for (int mask = 0; mask < (1 << n); ++mask) {
            vector<int> path;
            for (int i = 0; i < n; ++i) {
                if (mask & (1 << i)) {
                    path.push_back(nums[i]);
                }
            }
            ans.push_back(path);
        }

        return ans;
    }
};
```

注意：

- `1 << n` 要保证 `n` 不太大；
- 如果 `n >= 31`，`int` 左移可能溢出；
- 子集题通常 `n` 较小。

## 7. 位运算在嵌入式里的对应

算法里的位运算和嵌入式寄存器操作是一套东西。

设置某一位：

```c
reg |= (1U << bit);
```

清除某一位：

```c
reg &= ~(1U << bit);
```

翻转某一位：

```c
reg ^= (1U << bit);
```

判断某一位：

```c
if (reg & (1U << bit)) {
    /* bit is set */
}
```

面试如果聊到位运算，可以顺便结合寄存器、GPIO、状态标志位讲，会更贴近嵌入式方向。

## 8. 常见错误

### 8.1 `&&` 和 `&` 混用

```c
if (a && b)  // 逻辑与
if (a & b)   // 位与
```

位运算题要用 `&`，条件组合用 `&&`。

### 8.2 左移有符号数

推荐写：

```c
1U << bit
```

不要写：

```c
1 << 31
```

有符号整数左移到符号位可能有未定义行为风险。

### 8.3 负数右移

有符号负数右移在不同实现里可能表现为算术右移。算法题中如果处理二进制位，优先用无符号类型：

```c
uint32_t
unsigned int
```

## 9. 总结

位运算高频技巧：

```text
x ^ x = 0
x ^ 0 = x
n & (n - 1) 消掉最低位 1
n & 1 判断奇偶
1U << bit 生成位掩码
mask 枚举子集
```

常见题：

| 题目 | 技巧 |
|---|---|
| 只出现一次的数字 | 异或抵消 |
| 汉明重量 | `n & (n-1)` |
| 2 的幂 | 只有一个 1 |
| 缺失数字 | 下标和值一起异或 |
| 子集 | 位掩码枚举 |

位运算题代码通常很短，但解释必须清楚。面试时不要只写一行，要说明为什么这个性质成立。


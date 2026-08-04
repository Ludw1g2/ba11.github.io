---
title: LeetCode 面试算法（五）—— 二分查找：模板、边界、搜索插入位置和旋转数组
date: 2026-08-04 19:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 二分查找
  - 数组
description: 面试高频二分查找题整理：标准二分、搜索插入位置、查找左右边界、旋转排序数组。重点讲 left/right 的定义、闭区间模板、mid 防溢出和边界收缩。
---

二分查找看起来简单，但非常容易写错边界。

常见错误：

- `while (left < right)` 和 `while (left <= right)` 混用；
- `right = mid` 和 `right = mid - 1` 混用；
- 找不到时返回值不清楚；
- `mid = (left + right) / 2` 可能溢出；
- 旋转数组判断哪一边有序时条件写反。

这篇统一用“闭区间模板”开始：

```text
搜索区间：[left, right]
left 和 right 都是有效下标
循环条件：left <= right
```

## 1. 标准二分查找

题目：给定升序数组 `nums` 和目标值 `target`，返回目标值下标，找不到返回 `-1`。

### 1.1 C 语言实现

```c
int search(int* nums, int numsSize, int target)
{
    int left = 0;
    int right = numsSize - 1;

    while (left <= right) {
        int mid = left + (right - left) / 2;

        if (nums[mid] == target) {
            return mid;
        }

        if (nums[mid] < target) {
            left = mid + 1;
        } else {
            right = mid - 1;
        }
    }

    return -1;
}
```

为什么 `mid` 这样写？

```c
int mid = left + (right - left) / 2;
```

比下面更安全：

```c
int mid = (left + right) / 2;
```

因为 `left + right` 在极大数组下可能整型溢出。

### 1.2 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    int search(vector<int>& nums, int target) {
        int left = 0;
        int right = (int)nums.size() - 1;

        while (left <= right) {
            int mid = left + (right - left) / 2;

            if (nums[mid] == target) {
                return mid;
            }

            if (nums[mid] < target) {
                left = mid + 1;
            } else {
                right = mid - 1;
            }
        }

        return -1;
    }
};
```

复杂度：

```text
时间：O(log n)
空间：O(1)
```

## 2. 搜索插入位置

题目：给定升序数组和目标值，如果找到返回下标；如果找不到，返回应该插入的位置。

示例：

```text
nums = [1,3,5,6], target = 5 -> 2
nums = [1,3,5,6], target = 2 -> 1
nums = [1,3,5,6], target = 7 -> 4
```

### 2.1 思路

本质是找第一个 `>= target` 的位置。

闭区间二分结束时：

```text
left 是第一个大于等于 target 的位置
```

### 2.2 C 语言实现

```c
int searchInsert(int* nums, int numsSize, int target)
{
    int left = 0;
    int right = numsSize - 1;

    while (left <= right) {
        int mid = left + (right - left) / 2;

        if (nums[mid] < target) {
            left = mid + 1;
        } else {
            right = mid - 1;
        }
    }

    return left;
}
```

为什么返回 `left`？

```text
循环结束时 left > right
right 左边都小于 target
left 指向第一个 >= target 的位置
```

### 2.3 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    int searchInsert(vector<int>& nums, int target) {
        int left = 0;
        int right = (int)nums.size() - 1;

        while (left <= right) {
            int mid = left + (right - left) / 2;

            if (nums[mid] < target) {
                left = mid + 1;
            } else {
                right = mid - 1;
            }
        }

        return left;
    }
};
```

## 3. 查找左右边界

题目：在升序数组中查找目标值的起始位置和结束位置。

示例：

```text
nums = [5,7,7,8,8,10], target = 8
返回 [3,4]
```

### 3.1 找左边界

找第一个 `>= target` 的位置。

```c
static int lower_bound_int(int* nums, int numsSize, int target)
{
    int left = 0;
    int right = numsSize - 1;

    while (left <= right) {
        int mid = left + (right - left) / 2;

        if (nums[mid] < target) {
            left = mid + 1;
        } else {
            right = mid - 1;
        }
    }

    return left;
}
```

### 3.2 找右边界

找最后一个 `<= target` 的位置，也可以找第一个 `> target` 的位置再减 1。

```c
static int upper_bound_int(int* nums, int numsSize, int target)
{
    int left = 0;
    int right = numsSize - 1;

    while (left <= right) {
        int mid = left + (right - left) / 2;

        if (nums[mid] <= target) {
            left = mid + 1;
        } else {
            right = mid - 1;
        }
    }

    return left;
}
```

`upper_bound_int` 返回第一个 `> target` 的位置，所以右边界是：

```text
upper_bound - 1
```

### 3.3 C 语言完整实现

```c
#include <stdlib.h>

static int lower_bound_int(int* nums, int numsSize, int target)
{
    int left = 0;
    int right = numsSize - 1;

    while (left <= right) {
        int mid = left + (right - left) / 2;
        if (nums[mid] < target) {
            left = mid + 1;
        } else {
            right = mid - 1;
        }
    }

    return left;
}

static int upper_bound_int(int* nums, int numsSize, int target)
{
    int left = 0;
    int right = numsSize - 1;

    while (left <= right) {
        int mid = left + (right - left) / 2;
        if (nums[mid] <= target) {
            left = mid + 1;
        } else {
            right = mid - 1;
        }
    }

    return left;
}

int* searchRange(int* nums, int numsSize, int target, int* returnSize)
{
    int* ans = (int*)malloc(sizeof(int) * 2);
    *returnSize = 2;
    ans[0] = -1;
    ans[1] = -1;

    int left = lower_bound_int(nums, numsSize, target);
    int right = upper_bound_int(nums, numsSize, target) - 1;

    if (left <= right && left < numsSize && nums[left] == target) {
        ans[0] = left;
        ans[1] = right;
    }

    return ans;
}
```

### 3.4 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    vector<int> searchRange(vector<int>& nums, int target) {
        int left = lowerBound(nums, target);
        int right = upperBound(nums, target) - 1;

        if (left <= right && left < (int)nums.size() && nums[left] == target) {
            return {left, right};
        }

        return {-1, -1};
    }

private:
    int lowerBound(vector<int>& nums, int target) {
        int left = 0;
        int right = (int)nums.size() - 1;

        while (left <= right) {
            int mid = left + (right - left) / 2;
            if (nums[mid] < target) {
                left = mid + 1;
            } else {
                right = mid - 1;
            }
        }
        return left;
    }

    int upperBound(vector<int>& nums, int target) {
        int left = 0;
        int right = (int)nums.size() - 1;

        while (left <= right) {
            int mid = left + (right - left) / 2;
            if (nums[mid] <= target) {
                left = mid + 1;
            } else {
                right = mid - 1;
            }
        }
        return left;
    }
};
```

## 4. 搜索旋转排序数组

题目：升序数组经过旋转，例如：

```text
[0,1,2,4,5,6,7] -> [4,5,6,7,0,1,2]
```

给定 `target`，返回下标，找不到返回 `-1`。

### 4.1 核心观察

每次取 `mid` 后，左右两边至少有一边是有序的。

```text
如果 nums[left] <= nums[mid]
  左半边有序
否则
  右半边有序
```

然后判断 target 是否落在有序区间里。

### 4.2 C 语言实现

```c
int search(int* nums, int numsSize, int target)
{
    int left = 0;
    int right = numsSize - 1;

    while (left <= right) {
        int mid = left + (right - left) / 2;

        if (nums[mid] == target) {
            return mid;
        }

        if (nums[left] <= nums[mid]) {
            /* 左半边有序 */
            if (nums[left] <= target && target < nums[mid]) {
                right = mid - 1;
            } else {
                left = mid + 1;
            }
        } else {
            /* 右半边有序 */
            if (nums[mid] < target && target <= nums[right]) {
                left = mid + 1;
            } else {
                right = mid - 1;
            }
        }
    }

    return -1;
}
```

### 4.3 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    int search(vector<int>& nums, int target) {
        int left = 0;
        int right = (int)nums.size() - 1;

        while (left <= right) {
            int mid = left + (right - left) / 2;

            if (nums[mid] == target) {
                return mid;
            }

            if (nums[left] <= nums[mid]) {
                if (nums[left] <= target && target < nums[mid]) {
                    right = mid - 1;
                } else {
                    left = mid + 1;
                }
            } else {
                if (nums[mid] < target && target <= nums[right]) {
                    left = mid + 1;
                } else {
                    right = mid - 1;
                }
            }
        }

        return -1;
    }
};
```

## 5. 二分题面试检查表

写完二分后问自己：

1. 搜索区间是闭区间还是左闭右开？
2. 循环条件为什么是 `<=` 或 `<`？
3. `mid` 是否防溢出？
4. `left` 和 `right` 更新后，是否排除了 `mid`？
5. 找不到时返回什么？
6. 空数组是否安全？
7. 重复元素时要找任意位置，还是左右边界？

## 6. 总结

闭区间模板：

```text
left = 0
right = n - 1

while left <= right:
    mid = left + (right - left) / 2
    if nums[mid] == target:
        return mid
    else if nums[mid] < target:
        left = mid + 1
    else:
        right = mid - 1
```

找边界时，不要在等于时直接返回，而是继续收缩：

```text
找左边界：nums[mid] >= target 时 right = mid - 1
找右边界：nums[mid] <= target 时 left = mid + 1
```

二分查找最怕“差不多”。面试时不要背模板，要说清楚区间定义和边界更新理由。


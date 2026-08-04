---
title: LeetCode 面试算法（八）—— 堆与优先队列：Top K、数据流中位数和合并 K 个链表
date: 2026-08-05 10:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 堆
  - 优先队列
description: 面试高频堆题整理：数组中第 K 大元素、前 K 个高频元素、数据流中位数、合并 K 个升序链表。讲清楚小根堆、大根堆、C++ priority_queue 和 C 语言手写堆。
---

堆是一种用数组实现的完全二叉树，常用于动态维护最大值或最小值。

常见题型：

| 题型 | 解法 |
|---|---|
| 第 K 大 / 第 K 小 | 大根堆或小根堆 |
| Top K 高频 | 计数 + 小根堆 |
| 数据流中位数 | 一个大根堆 + 一个小根堆 |
| 合并 K 个有序链表 | 小根堆 |
| 调度/最短时间 | 优先队列 |

## 1. 堆的基本概念

数组下标从 0 开始时：

```text
parent(i) = (i - 1) / 2
left(i)   = 2 * i + 1
right(i)  = 2 * i + 2
```

小根堆：

```text
父节点 <= 子节点
堆顶是最小值
```

大根堆：

```text
父节点 >= 子节点
堆顶是最大值
```

## 2. 数组中第 K 大元素

题目：给定数组和整数 `k`，返回数组中第 `k` 大的元素。

示例：

```text
nums = [3,2,1,5,6,4], k = 2
答案 = 5
```

### 2.1 小根堆思路

维护一个大小为 `k` 的小根堆：

```text
堆里保存当前最大的 k 个元素
堆顶是这 k 个元素中最小的
```

遍历数组：

```text
如果堆大小 < k，直接入堆
否则如果 nums[i] > 堆顶：
  弹出堆顶
  插入 nums[i]
```

遍历结束后，堆顶就是第 K 大。

复杂度：

```text
时间：O(n log k)
空间：O(k)
```

### 2.2 C++ priority_queue 写法

C++ 默认 `priority_queue<int>` 是大根堆。如果要小根堆：

```cpp
priority_queue<int, vector<int>, greater<int>>
```

完整代码：

```cpp
#include <vector>
#include <queue>
#include <functional>
using namespace std;

class Solution {
public:
    int findKthLargest(vector<int>& nums, int k) {
        priority_queue<int, vector<int>, greater<int>> heap;

        for (int x : nums) {
            if ((int)heap.size() < k) {
                heap.push(x);
            } else if (x > heap.top()) {
                heap.pop();
                heap.push(x);
            }
        }

        return heap.top();
    }
};
```

### 2.3 C 语言手写小根堆

```c
static void swap_int(int* a, int* b)
{
    int t = *a;
    *a = *b;
    *b = t;
}

static void heap_push(int* heap, int* size, int value)
{
    int i = (*size)++;
    heap[i] = value;

    while (i > 0) {
        int parent = (i - 1) / 2;
        if (heap[parent] <= heap[i]) {
            break;
        }
        swap_int(&heap[parent], &heap[i]);
        i = parent;
    }
}

static void heapify_down(int* heap, int size, int i)
{
    while (1) {
        int left = i * 2 + 1;
        int right = i * 2 + 2;
        int smallest = i;

        if (left < size && heap[left] < heap[smallest]) {
            smallest = left;
        }
        if (right < size && heap[right] < heap[smallest]) {
            smallest = right;
        }
        if (smallest == i) {
            break;
        }

        swap_int(&heap[i], &heap[smallest]);
        i = smallest;
    }
}

static void heap_replace_top(int* heap, int size, int value)
{
    heap[0] = value;
    heapify_down(heap, size, 0);
}

int findKthLargest(int* nums, int numsSize, int k)
{
    int* heap = (int*)malloc(sizeof(int) * k);
    int size = 0;

    for (int i = 0; i < numsSize; ++i) {
        if (size < k) {
            heap_push(heap, &size, nums[i]);
        } else if (nums[i] > heap[0]) {
            heap_replace_top(heap, size, nums[i]);
        }
    }

    int ans = heap[0];
    free(heap);
    return ans;
}
```

## 3. 前 K 个高频元素

题目：给定数组，返回出现频率最高的 `k` 个元素。

思路：

```text
1. 统计每个数字出现频率
2. 用大小为 k 的小根堆保存最高频元素
3. 堆按频率比较
```

C++ 实现：

```cpp
#include <vector>
#include <queue>
#include <unordered_map>
using namespace std;

class Solution {
public:
    vector<int> topKFrequent(vector<int>& nums, int k) {
        unordered_map<int, int> freq;
        for (int x : nums) {
            freq[x]++;
        }

        using Node = pair<int, int>; // {freq, value}
        priority_queue<Node, vector<Node>, greater<Node>> heap;

        for (auto& kv : freq) {
            heap.push({kv.second, kv.first});
            if ((int)heap.size() > k) {
                heap.pop();
            }
        }

        vector<int> ans;
        while (!heap.empty()) {
            ans.push_back(heap.top().second);
            heap.pop();
        }

        return ans;
    }
};
```

复杂度：

```text
n = 数组长度
m = 不同元素数量
时间：O(n + m log k)
空间：O(m + k)
```

## 4. 数据流中位数

题目：不断加入数字，随时返回中位数。

设计两个堆：

```text
left：大根堆，保存较小的一半
right：小根堆，保存较大的一半
```

保持：

```text
left.size() == right.size()
或 left.size() == right.size() + 1

left.top() <= right.top()
```

如果总数为奇数：

```text
中位数 = left.top()
```

如果总数为偶数：

```text
中位数 = (left.top() + right.top()) / 2
```

C++ 实现：

```cpp
#include <queue>
#include <vector>
#include <functional>
using namespace std;

class MedianFinder {
public:
    MedianFinder() {}

    void addNum(int num) {
        if (left_.empty() || num <= left_.top()) {
            left_.push(num);
        } else {
            right_.push(num);
        }

        if (left_.size() > right_.size() + 1) {
            right_.push(left_.top());
            left_.pop();
        } else if (right_.size() > left_.size()) {
            left_.push(right_.top());
            right_.pop();
        }
    }

    double findMedian() {
        if (left_.size() == right_.size()) {
            return ((double)left_.top() + (double)right_.top()) / 2.0;
        }
        return (double)left_.top();
    }

private:
    priority_queue<int> left_;
    priority_queue<int, vector<int>, greater<int>> right_;
};
```

注意强转为 `double`，避免两个大整数相加溢出或整数除法。

## 5. 合并 K 个升序链表

题目：给定 `k` 个升序链表，合并成一个升序链表。

思路：

```text
把每个链表头节点放入小根堆；
每次取出最小节点接到答案尾部；
如果该节点有 next，把 next 放入堆。
```

C++ 实现：

```cpp
#include <vector>
#include <queue>
using namespace std;

struct CompareNode {
    bool operator()(ListNode* a, ListNode* b) const {
        return a->val > b->val; // 小根堆
    }
};

class Solution {
public:
    ListNode* mergeKLists(vector<ListNode*>& lists) {
        priority_queue<ListNode*, vector<ListNode*>, CompareNode> heap;

        for (ListNode* node : lists) {
            if (node != nullptr) {
                heap.push(node);
            }
        }

        ListNode dummy;
        ListNode* tail = &dummy;

        while (!heap.empty()) {
            ListNode* node = heap.top();
            heap.pop();

            tail->next = node;
            tail = tail->next;

            if (node->next != nullptr) {
                heap.push(node->next);
            }
        }

        return dummy.next;
    }
};
```

复杂度：

```text
N = 总节点数
k = 链表个数
时间：O(N log k)
空间：O(k)
```

## 6. 堆题总结

看到这些关键词要想到堆：

```text
最大/最小
第 K 大/第 K 小
动态加入后查询最大/最小
合并多个有序序列
Top K
调度
```

选择大根堆还是小根堆：

| 目标 | 常用堆 |
|---|---|
| 维护最大的 K 个 | 小根堆，堆顶是 K 个里最小的 |
| 维护最小的 K 个 | 大根堆，堆顶是 K 个里最大的 |
| 每次取当前最小 | 小根堆 |
| 每次取当前最大 | 大根堆 |

C++ 面试中优先用 `priority_queue`，C 语言面试如果要求手写堆，至少要会：

- `push` 上浮；
- `pop/replace top` 下沉；
- 数组下标关系；
- 比较函数决定大根堆还是小根堆。


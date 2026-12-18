---
title: LeetCode 面试算法（三）—— 链表：反转链表、合并有序链表、环形链表
date: 2026-08-04 17:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 链表
  - 双指针
description: 面试高频链表题整理：反转链表、合并两个有序链表、判断链表是否有环。重点讲 dummy 节点、prev/cur/next 三指针、快慢指针和 C/C++ 写法。
---

链表题非常适合考察指针基本功。数组题写错通常是下标问题，链表题写错往往是：

- `next` 没保存就断链；
- 空链表没处理；
- 头节点变化忘记返回新头；
- 需要 dummy 节点却硬写一堆特殊分支；
- 快慢指针循环条件写错导致空指针访问。

这篇整理三个高频题：

1. Reverse Linked List：反转链表；
2. Merge Two Sorted Lists：合并两个有序链表；
3. Linked List Cycle：判断链表是否有环。

## 1. 链表节点定义

LeetCode C/C++ 常见节点：

```c
struct ListNode {
    int val;
    struct ListNode *next;
};
```

C++ 中通常是：

```cpp
struct ListNode {
    int val;
    ListNode *next;
    ListNode() : val(0), next(nullptr) {}
    ListNode(int x) : val(x), next(nullptr) {}
    ListNode(int x, ListNode *next) : val(x), next(next) {}
};
```

## 2. 反转链表

题目：给定链表头节点 `head`，反转链表并返回新的头节点。

```text
1 -> 2 -> 3 -> 4 -> NULL

变成：

4 -> 3 -> 2 -> 1 -> NULL
```

### 2.1 三指针思路

维护三个指针：

```text
prev：已经反转好的前一段头部
cur：当前正在处理的节点
next：临时保存 cur->next，防止断链
```

每次做：

```text
next = cur->next
cur->next = prev
prev = cur
cur = next
```

### 2.2 C 语言实现

```c
struct ListNode* reverseList(struct ListNode* head)
{
    struct ListNode* prev = NULL;
    struct ListNode* cur = head;

    while (cur != NULL) {
        struct ListNode* next = cur->next;
        cur->next = prev;
        prev = cur;
        cur = next;
    }

    return prev;
}
```

为什么返回 `prev`？

```text
循环结束时 cur == NULL
prev 指向原链表最后一个节点，也就是新链表头
```

复杂度：

```text
时间：O(n)
空间：O(1)
```

### 2.3 C++ 实现

```cpp
class Solution {
public:
    ListNode* reverseList(ListNode* head) {
        ListNode* prev = nullptr;
        ListNode* cur = head;

        while (cur != nullptr) {
            ListNode* next = cur->next;
            cur->next = prev;
            prev = cur;
            cur = next;
        }

        return prev;
    }
};
```

### 2.4 递归写法

递归写法更短，但面试中不如迭代稳。

```cpp
class Solution {
public:
    ListNode* reverseList(ListNode* head) {
        if (head == nullptr || head->next == nullptr) {
            return head;
        }

        ListNode* new_head = reverseList(head->next);
        head->next->next = head;
        head->next = nullptr;
        return new_head;
    }
};
```

递归理解：

```text
先把 head->next 后面的链表反转好；
再把 head 接到反转后链表的尾部。
```

递归空间复杂度是 `O(n)`，因为有函数调用栈。

## 3. 合并两个有序链表

题目：合并两个升序链表，返回合并后的升序链表。

```text
l1: 1 -> 2 -> 4
l2: 1 -> 3 -> 4

ans: 1 -> 1 -> 2 -> 3 -> 4 -> 4
```

### 3.1 为什么用 dummy 节点

如果不用 dummy，处理头节点会有很多分支：

```text
答案链表还没有头
答案链表已经有头
```

dummy 节点让所有插入都变成“接到 tail 后面”：

```text
dummy -> ...
tail 指向当前答案链表最后一个节点
```

最后返回：

```text
dummy.next
```

### 3.2 C 语言实现

```c
struct ListNode* mergeTwoLists(struct ListNode* list1, struct ListNode* list2)
{
    struct ListNode dummy;
    struct ListNode* tail = &dummy;
    dummy.next = NULL;

    while (list1 != NULL && list2 != NULL) {
        if (list1->val <= list2->val) {
            tail->next = list1;
            list1 = list1->next;
        } else {
            tail->next = list2;
            list2 = list2->next;
        }
        tail = tail->next;
    }

    if (list1 != NULL) {
        tail->next = list1;
    } else {
        tail->next = list2;
    }

    return dummy.next;
}
```

注意：

- 这里没有新建节点，只是复用原链表节点；
- `dummy` 是栈上变量，但返回的是 `dummy.next`，不是 `&dummy`；
- 返回 `&dummy` 是严重错误，因为函数结束后栈变量失效。

### 3.3 C++ 实现

```cpp
class Solution {
public:
    ListNode* mergeTwoLists(ListNode* list1, ListNode* list2) {
        ListNode dummy;
        ListNode* tail = &dummy;

        while (list1 != nullptr && list2 != nullptr) {
            if (list1->val <= list2->val) {
                tail->next = list1;
                list1 = list1->next;
            } else {
                tail->next = list2;
                list2 = list2->next;
            }
            tail = tail->next;
        }

        tail->next = (list1 != nullptr) ? list1 : list2;
        return dummy.next;
    }
};
```

复杂度：

```text
时间：O(m + n)
空间：O(1)
```

## 4. 环形链表

题目：判断链表是否有环。

例如：

```text
1 -> 2 -> 3 -> 4
     ^         |
     |_________|
```

### 4.1 快慢指针

Floyd 判圈算法：

```text
slow 每次走 1 步
fast 每次走 2 步
```

如果有环：

```text
fast 最终会追上 slow
```

如果无环：

```text
fast 会先走到 NULL
```

### 4.2 C 语言实现

```c
#include <stdbool.h>

bool hasCycle(struct ListNode *head)
{
    struct ListNode* slow = head;
    struct ListNode* fast = head;

    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;

        if (slow == fast) {
            return true;
        }
    }

    return false;
}
```

循环条件必须是：

```c
while (fast != NULL && fast->next != NULL)
```

不能只写：

```c
while (fast != NULL)
```

因为循环里会访问 `fast->next->next`。

### 4.3 C++ 实现

```cpp
class Solution {
public:
    bool hasCycle(ListNode *head) {
        ListNode* slow = head;
        ListNode* fast = head;

        while (fast != nullptr && fast->next != nullptr) {
            slow = slow->next;
            fast = fast->next->next;

            if (slow == fast) {
                return true;
            }
        }

        return false;
    }
};
```

复杂度：

```text
时间：O(n)
空间：O(1)
```

## 5. 找环入口

进阶题：如果链表有环，返回环入口节点。

结论：

```text
快慢指针第一次相遇后；
让一个指针从 head 出发；
另一个指针从相遇点出发；
两者每次都走 1 步；
再次相遇的位置就是环入口。
```

C++ 实现：

```cpp
class Solution {
public:
    ListNode *detectCycle(ListNode *head) {
        ListNode* slow = head;
        ListNode* fast = head;

        while (fast != nullptr && fast->next != nullptr) {
            slow = slow->next;
            fast = fast->next->next;

            if (slow == fast) {
                ListNode* p1 = head;
                ListNode* p2 = slow;

                while (p1 != p2) {
                    p1 = p1->next;
                    p2 = p2->next;
                }

                return p1;
            }
        }

        return nullptr;
    }
};
```

C 语言同理：

```c
struct ListNode *detectCycle(struct ListNode *head)
{
    struct ListNode* slow = head;
    struct ListNode* fast = head;

    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;

        if (slow == fast) {
            struct ListNode* p1 = head;
            struct ListNode* p2 = slow;

            while (p1 != p2) {
                p1 = p1->next;
                p2 = p2->next;
            }

            return p1;
        }
    }

    return NULL;
}
```

## 6. 链表题调试技巧

### 6.1 画节点，不要只看代码

反转链表时一定画：

```text
prev <- cur -> next
```

每次修改 `cur->next` 前，先保存 `next`。

### 6.2 dummy 节点解决头节点变化

遇到这些题，优先考虑 dummy：

- 合并链表；
- 删除链表元素；
- 删除倒数第 N 个节点；
- 分隔链表；
- 两两交换节点。

### 6.3 循环条件先保证访问安全

只要代码里有：

```c
fast->next->next
```

循环条件必须先保证：

```c
fast != NULL && fast->next != NULL
```

## 7. 总结

链表题核心模板：

```text
反转链表：prev / cur / next
合并链表：dummy / tail
判断有环：slow / fast
删除节点：dummy / prev / cur
```

链表题不怕慢，怕指针断。面试时可以边写边说：

```text
我先保存 next，避免修改 cur->next 后丢掉后续链表。
```

这句话能体现你真的知道指针在干什么。


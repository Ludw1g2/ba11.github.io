---
title: LeetCode 面试算法（七）—— 栈与队列：有效括号、最小栈、单调栈和用队列实现栈
date: 2026-08-05 09:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 栈
  - 队列
description: 面试高频栈与队列题整理：有效括号、最小栈、每日温度、用队列实现栈。重点讲 LIFO/FIFO、辅助栈、单调栈和 C/C++ 实现。
---

栈和队列是面试中非常基础但很容易扩展的结构。

栈的特点：

```text
后进先出：Last In First Out
```

队列的特点：

```text
先进先出：First In First Out
```

常见题型：

| 题型 | 关键词 | 常见解法 |
|---|---|---|
| 括号匹配 | 最近打开的括号要先关闭 | 栈 |
| 最小栈 | O(1) 获取最小值 | 数据栈 + 辅助栈 |
| 下一个更大元素 | 找右边第一个更大值 | 单调栈 |
| BFS | 一层一层扩展 | 队列 |
| 用队列实现栈 | API 模拟 | 两个队列或一个队列 |

## 1. 有效括号

题目：给定字符串，只包含 `()[]{}`，判断括号是否有效。

有效条件：

1. 左括号必须用同类型右括号闭合；
2. 左括号必须按正确顺序闭合；
3. 每个右括号都有对应左括号。

示例：

```text
"()"       true
"()[]{}"   true
"(]"       false
"([)]"     false
"{[]}"     true
```

### 1.1 为什么用栈

括号匹配满足：

```text
最近出现的左括号，必须最先被匹配
```

这正是栈的 LIFO。

过程：

```text
遇到左括号：入栈
遇到右括号：
  栈为空 -> false
  栈顶不是对应左括号 -> false
  栈顶匹配 -> 出栈
遍历结束：
  栈为空 -> true
```

### 1.2 C 语言实现

```c
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

static bool match(char left, char right)
{
    return (left == '(' && right == ')') ||
           (left == '[' && right == ']') ||
           (left == '{' && right == '}');
}

bool isValid(char* s)
{
    int n = (int)strlen(s);
    char* stack = (char*)malloc(sizeof(char) * n);
    int top = 0;

    for (int i = 0; i < n; ++i) {
        char ch = s[i];

        if (ch == '(' || ch == '[' || ch == '{') {
            stack[top++] = ch;
        } else {
            if (top == 0) {
                free(stack);
                return false;
            }

            char left = stack[--top];
            if (!match(left, ch)) {
                free(stack);
                return false;
            }
        }
    }

    bool ok = (top == 0);
    free(stack);
    return ok;
}
```

注意：

- `top` 表示下一个可写位置，不是栈顶下标；
- 入栈：`stack[top++] = ch`；
- 出栈：`char left = stack[--top]`；
- 提前返回前要 `free(stack)`。

### 1.3 C++ 实现

```cpp
#include <string>
#include <stack>
using namespace std;

class Solution {
public:
    bool isValid(string s) {
        stack<char> st;

        for (char ch : s) {
            if (ch == '(' || ch == '[' || ch == '{') {
                st.push(ch);
            } else {
                if (st.empty()) {
                    return false;
                }

                char left = st.top();
                st.pop();

                if (!match(left, ch)) {
                    return false;
                }
            }
        }

        return st.empty();
    }

private:
    bool match(char left, char right) {
        return (left == '(' && right == ')') ||
               (left == '[' && right == ']') ||
               (left == '{' && right == '}');
    }
};
```

复杂度：

```text
时间：O(n)
空间：O(n)
```

## 2. 最小栈

题目：设计一个栈，支持：

```text
push
pop
top
getMin
```

要求 `getMin()` 在 `O(1)` 时间返回当前栈最小值。

### 2.1 辅助栈思路

普通栈无法 O(1) 获取最小值，因为最小值可能在栈底。

解决方案：

```text
data_stack: 保存正常数据
min_stack:  保存每一层对应的当前最小值
```

入栈 `x` 时：

```text
data_stack push x
min_stack push min(x, 当前最小值)
```

这样 `min_stack` 栈顶永远是当前最小值。

### 2.2 C++ 实现

```cpp
#include <stack>
#include <algorithm>
using namespace std;

class MinStack {
public:
    MinStack() {}

    void push(int val) {
        data_.push(val);

        if (mins_.empty()) {
            mins_.push(val);
        } else {
            mins_.push(min(val, mins_.top()));
        }
    }

    void pop() {
        data_.pop();
        mins_.pop();
    }

    int top() {
        return data_.top();
    }

    int getMin() {
        return mins_.top();
    }

private:
    stack<int> data_;
    stack<int> mins_;
};
```

### 2.3 C 语言实现

LeetCode 的 C 版本通常会要求定义 `MinStack` 结构。

```c
#include <stdlib.h>

typedef struct {
    int* data;
    int* mins;
    int top;
    int cap;
} MinStack;

static int min_int(int a, int b)
{
    return a < b ? a : b;
}

MinStack* minStackCreate()
{
    MinStack* obj = (MinStack*)malloc(sizeof(MinStack));
    obj->cap = 16;
    obj->top = 0;
    obj->data = (int*)malloc(sizeof(int) * obj->cap);
    obj->mins = (int*)malloc(sizeof(int) * obj->cap);
    return obj;
}

static void ensure_capacity(MinStack* obj)
{
    if (obj->top < obj->cap) {
        return;
    }

    obj->cap *= 2;
    obj->data = (int*)realloc(obj->data, sizeof(int) * obj->cap);
    obj->mins = (int*)realloc(obj->mins, sizeof(int) * obj->cap);
}

void minStackPush(MinStack* obj, int val)
{
    ensure_capacity(obj);

    obj->data[obj->top] = val;
    if (obj->top == 0) {
        obj->mins[obj->top] = val;
    } else {
        obj->mins[obj->top] = min_int(val, obj->mins[obj->top - 1]);
    }
    obj->top++;
}

void minStackPop(MinStack* obj)
{
    obj->top--;
}

int minStackTop(MinStack* obj)
{
    return obj->data[obj->top - 1];
}

int minStackGetMin(MinStack* obj)
{
    return obj->mins[obj->top - 1];
}

void minStackFree(MinStack* obj)
{
    free(obj->data);
    free(obj->mins);
    free(obj);
}
```

注意：

- `top` 仍然表示下一个可写位置；
- `top - 1` 才是当前栈顶；
- `pop` 只需要 `top--`，不必清空数组；
- 真实工程中要检查 `malloc/realloc` 失败，LeetCode 里通常简化。

## 3. 每日温度：单调栈

题目：给定温度数组，返回每一天要等多少天才能遇到更高温度；如果之后没有更高温度，返回 0。

示例：

```text
temperatures = [73,74,75,71,69,72,76,73]
answer       = [1,1,4,2,1,1,0,0]
```

### 3.1 单调栈是什么

单调栈保存的是一组“还没找到答案”的元素下标，并保持某种单调性。

本题需要找“右边第一个更大温度”。

维护一个温度递减栈：

```text
栈里保存下标
对应温度从栈底到栈顶递减
```

遍历当前下标 `i`：

```text
只要当前温度 > 栈顶下标对应温度
  栈顶那一天的答案就是 i - top
  出栈
当前下标入栈
```

### 3.2 C 语言实现

```c
#include <stdlib.h>

int* dailyTemperatures(int* temperatures, int temperaturesSize, int* returnSize)
{
    int* ans = (int*)calloc(temperaturesSize, sizeof(int));
    int* stack = (int*)malloc(sizeof(int) * temperaturesSize);
    int top = 0;

    *returnSize = temperaturesSize;

    for (int i = 0; i < temperaturesSize; ++i) {
        while (top > 0 && temperatures[i] > temperatures[stack[top - 1]]) {
            int prev = stack[--top];
            ans[prev] = i - prev;
        }

        stack[top++] = i;
    }

    free(stack);
    return ans;
}
```

为什么 `ans` 用 `calloc`？

```text
没有更高温度的位置答案就是 0；
calloc 可以直接初始化为 0。
```

### 3.3 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    vector<int> dailyTemperatures(vector<int>& temperatures) {
        int n = (int)temperatures.size();
        vector<int> ans(n, 0);
        vector<int> st;

        for (int i = 0; i < n; ++i) {
            while (!st.empty() && temperatures[i] > temperatures[st.back()]) {
                int prev = st.back();
                st.pop_back();
                ans[prev] = i - prev;
            }

            st.push_back(i);
        }

        return ans;
    }
};
```

复杂度：

```text
时间：O(n)，每个下标最多入栈一次、出栈一次
空间：O(n)
```

## 4. 用队列实现栈

题目：只使用队列实现栈的 `push/pop/top/empty`。

C++ 可以用一个队列：

```text
push(x):
  q.push(x)
  把前面 size-1 个元素依次弹出再入队
```

这样队头就是栈顶。

### 4.1 C++ 实现

```cpp
#include <queue>
using namespace std;

class MyStack {
public:
    MyStack() {}

    void push(int x) {
        int n = (int)q_.size();
        q_.push(x);

        for (int i = 0; i < n; ++i) {
            q_.push(q_.front());
            q_.pop();
        }
    }

    int pop() {
        int x = q_.front();
        q_.pop();
        return x;
    }

    int top() {
        return q_.front();
    }

    bool empty() {
        return q_.empty();
    }

private:
    queue<int> q_;
};
```

复杂度：

```text
push：O(n)
pop/top/empty：O(1)
```

如果用两个队列，也可以让 `push` O(1)，`pop` O(n)。面试时说明权衡即可。

## 5. 栈队列题总结

识别信号：

| 题目描述 | 优先想到 |
|---|---|
| 最近的元素先处理 | 栈 |
| 成对匹配、括号、撤销 | 栈 |
| 下一个更大/更小 | 单调栈 |
| 按层扩展、最短步数 | 队列 |
| 固定窗口最大值 | 单调队列 |

面试讲法：

```text
我先说明这个结构维护什么；
再说明入栈/出栈条件；
最后说明每个元素最多进出一次，所以复杂度是 O(n)。
```

栈队列题常见 bug：

- 空栈时访问栈顶；
- `top` 下标含义混乱；
- 单调栈存值还是存下标不清楚；
- C 语言提前返回忘记释放内存；
- 队列实现没有处理容量。

掌握有效括号、最小栈、单调栈和 BFS 队列后，大部分基础栈队列题都能稳定写出来。


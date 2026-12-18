---
title: LeetCode 面试算法（四）—— 二叉树：递归、层序遍历、最大深度和路径和
date: 2026-08-04 18:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 二叉树
  - DFS
  - BFS
description: 面试高频二叉树题整理：前中后序遍历、层序遍历、最大深度、路径总和。重点讲递归边界、返回值设计、队列 BFS，以及 C 和 C++ 实现。
---

二叉树题是面试里非常经典的一类题。它考察的不只是会不会递归，更重要的是：

- 会不会定义递归函数的含义；
- 会不会写清楚空节点边界；
- 会不会区分前序、中序、后序；
- 会不会用队列做层序遍历；
- 会不会根据题目选择“自顶向下”还是“自底向上”。

这篇整理四个核心题型：

1. 二叉树遍历；
2. 层序遍历；
3. 最大深度；
4. 路径总和。

## 1. 二叉树节点定义

LeetCode C 语言节点：

```c
struct TreeNode {
    int val;
    struct TreeNode *left;
    struct TreeNode *right;
};
```

C++ 节点：

```cpp
struct TreeNode {
    int val;
    TreeNode *left;
    TreeNode *right;
    TreeNode() : val(0), left(nullptr), right(nullptr) {}
    TreeNode(int x) : val(x), left(nullptr), right(nullptr) {}
    TreeNode(int x, TreeNode *left, TreeNode *right)
        : val(x), left(left), right(right) {}
};
```

## 2. 三种 DFS 遍历

DFS 的三种顺序：

```text
前序：根 -> 左 -> 右
中序：左 -> 根 -> 右
后序：左 -> 右 -> 根
```

区别只在“访问根节点”的位置。

### 2.1 C++ 前序遍历

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    vector<int> preorderTraversal(TreeNode* root) {
        vector<int> ans;
        dfs(root, ans);
        return ans;
    }

private:
    void dfs(TreeNode* node, vector<int>& ans) {
        if (node == nullptr) {
            return;
        }

        ans.push_back(node->val);
        dfs(node->left, ans);
        dfs(node->right, ans);
    }
};
```

### 2.2 C 语言前序遍历

LeetCode C 返回数组时，需要自己分配空间。题目通常节点数有上限，可以先分配一个足够大的数组；更严谨的方式是动态扩容。

下面用动态扩容：

```c
#include <stdlib.h>

static void push_value(int** arr, int* size, int* cap, int value)
{
    if (*size >= *cap) {
        int new_cap = (*cap == 0) ? 16 : (*cap * 2);
        int* new_arr = (int*)realloc(*arr, sizeof(int) * new_cap);
        if (new_arr == NULL) {
            return;
        }
        *arr = new_arr;
        *cap = new_cap;
    }

    (*arr)[*size] = value;
    (*size)++;
}

static void preorder_dfs(struct TreeNode* root, int** arr, int* size, int* cap)
{
    if (root == NULL) {
        return;
    }

    push_value(arr, size, cap, root->val);
    preorder_dfs(root->left, arr, size, cap);
    preorder_dfs(root->right, arr, size, cap);
}

int* preorderTraversal(struct TreeNode* root, int* returnSize)
{
    int* ans = NULL;
    int cap = 0;
    *returnSize = 0;

    preorder_dfs(root, &ans, returnSize, &cap);
    return ans;
}
```

注意：

- `returnSize` 要写入实际元素数量；
- 返回数组由 LeetCode 释放；
- `realloc` 失败这里简单返回，真实工程里要有错误处理。

## 3. 最大深度

题目：给定二叉树，返回最大深度。

示例：

```text
    3
   / \
  9  20
     / \
    15  7

最大深度 = 3
```

### 3.1 递归定义

定义函数：

```text
maxDepth(root) 表示以 root 为根的树的最大深度
```

如果 `root == NULL`：

```text
深度 = 0
```

否则：

```text
深度 = max(左子树深度, 右子树深度) + 1
```

### 3.2 C 语言实现

```c
static int max_int(int a, int b)
{
    return a > b ? a : b;
}

int maxDepth(struct TreeNode* root)
{
    if (root == NULL) {
        return 0;
    }

    int left = maxDepth(root->left);
    int right = maxDepth(root->right);

    return max_int(left, right) + 1;
}
```

### 3.3 C++ 实现

```cpp
#include <algorithm>
using namespace std;

class Solution {
public:
    int maxDepth(TreeNode* root) {
        if (root == nullptr) {
            return 0;
        }

        return max(maxDepth(root->left), maxDepth(root->right)) + 1;
    }
};
```

复杂度：

```text
时间：O(n)，每个节点访问一次
空间：O(h)，h 是树高，来自递归调用栈
```

## 4. 层序遍历 BFS

题目：按层从左到右返回二叉树节点值。

```text
[
  [3],
  [9,20],
  [15,7]
]
```

层序遍历要用队列。

### 4.1 C++ 实现

```cpp
#include <vector>
#include <queue>
using namespace std;

class Solution {
public:
    vector<vector<int>> levelOrder(TreeNode* root) {
        vector<vector<int>> ans;
        if (root == nullptr) {
            return ans;
        }

        queue<TreeNode*> q;
        q.push(root);

        while (!q.empty()) {
            int level_size = (int)q.size();
            vector<int> level;
            level.reserve(level_size);

            for (int i = 0; i < level_size; ++i) {
                TreeNode* node = q.front();
                q.pop();

                level.push_back(node->val);

                if (node->left != nullptr) {
                    q.push(node->left);
                }
                if (node->right != nullptr) {
                    q.push(node->right);
                }
            }

            ans.push_back(level);
        }

        return ans;
    }
};
```

关键点：

```text
每轮 while 开始时，队列中刚好是当前层的所有节点；
先记录 level_size；
for 循环只处理这一层；
新加入的孩子节点留给下一轮处理。
```

### 4.2 C 语言层序遍历思路

C 语言版本返回 `int**` 和 `returnColumnSizes`，代码比 C++ 长很多。核心队列可以这样写：

```c
typedef struct {
    struct TreeNode** data;
    int front;
    int rear;
    int cap;
} Queue;
```

基础操作：

```c
static void queue_init(Queue* q, int cap)
{
    q->data = (struct TreeNode**)malloc(sizeof(struct TreeNode*) * cap);
    q->front = 0;
    q->rear = 0;
    q->cap = cap;
}

static int queue_empty(Queue* q)
{
    return q->front == q->rear;
}

static int queue_size(Queue* q)
{
    return q->rear - q->front;
}

static void queue_push(Queue* q, struct TreeNode* node)
{
    q->data[q->rear++] = node;
}

static struct TreeNode* queue_pop(Queue* q)
{
    return q->data[q->front++];
}
```

如果题目节点数上限已知，可以直接分配上限队列；真实工程里要做环形队列或扩容。

## 5. 路径总和

题目：判断树中是否存在一条从根节点到叶子节点的路径，使路径和等于 `targetSum`。

```text
路径必须到叶子节点。
```

这句话很重要。不能只要中间节点满足就返回 true。

### 5.1 递归思路

每到一个节点，就从目标值里减去当前节点值：

```text
targetSum -= root->val
```

如果当前节点是叶子：

```text
targetSum == 0 才返回 true
```

否则递归检查左右子树。

### 5.2 C 语言实现

```c
#include <stdbool.h>

bool hasPathSum(struct TreeNode* root, int targetSum)
{
    if (root == NULL) {
        return false;
    }

    targetSum -= root->val;

    if (root->left == NULL && root->right == NULL) {
        return targetSum == 0;
    }

    return hasPathSum(root->left, targetSum) ||
           hasPathSum(root->right, targetSum);
}
```

### 5.3 C++ 实现

```cpp
class Solution {
public:
    bool hasPathSum(TreeNode* root, int targetSum) {
        if (root == nullptr) {
            return false;
        }

        targetSum -= root->val;

        if (root->left == nullptr && root->right == nullptr) {
            return targetSum == 0;
        }

        return hasPathSum(root->left, targetSum) ||
               hasPathSum(root->right, targetSum);
    }
};
```

## 6. 递归题怎么向面试官解释

很多人写递归容易像背代码。更好的解释方式是三步：

### 6.1 明确函数含义

例如：

```text
maxDepth(root) 返回以 root 为根的树的最大深度。
hasPathSum(root, target) 判断从 root 到叶子是否存在和为 target 的路径。
```

### 6.2 明确终止条件

```text
root == NULL
叶子节点
```

### 6.3 明确递推关系

```text
maxDepth = max(left_depth, right_depth) + 1
hasPathSum = left_has || right_has
```

只要这三件事清楚，递归代码通常就不会乱。

## 7. DFS 和 BFS 怎么选

| 题目需求 | 选择 |
|---|---|
| 深度、路径、子树信息 | DFS |
| 按层输出、最短层数 | BFS |
| 需要自底向上汇总 | 后序 DFS |
| 需要从根往下携带状态 | 前序 DFS |

例如：

- 最大深度：DFS；
- 路径总和：DFS；
- 层序遍历：BFS；
- 二叉树直径：后序 DFS；
- 二叉树右视图：BFS 或 DFS 都可以。

## 8. 总结

二叉树题的核心不是记很多题，而是建立模板：

```text
DFS:
  if root == NULL:
      return base
  处理 root
  递归 left
  递归 right

BFS:
  queue.push(root)
  while queue not empty:
      level_size = queue.size()
      处理当前层
```

面试中最容易出错的是：

- 空树；
- 叶子节点判断；
- 层序遍历忘记固定 `level_size`；
- 递归函数返回值设计不清楚。

把“函数含义、终止条件、递推关系”讲清楚，二叉树题就会稳定很多。


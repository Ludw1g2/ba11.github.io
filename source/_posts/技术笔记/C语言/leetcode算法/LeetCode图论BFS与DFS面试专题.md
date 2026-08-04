---
title: LeetCode 面试算法（九）—— 图论基础：岛屿数量、课程表、最短路径 BFS
date: 2026-08-05 11:00:00
categories:
  - 技术笔记
  - C语言
  - LeetCode算法
tags:
  - LeetCode
  - C语言
  - C++
  - 图论
  - BFS
  - DFS
description: 面试高频图论题整理：岛屿数量、课程表拓扑排序、无权图最短路径。重点讲邻接表、visited、DFS/BFS、入度和队列。
---

图论题在面试中不像数组链表那么高频，但一旦出现，通常很能区分候选人的思维清晰度。

常见图题不是上来就考复杂算法，而是这些基础：

- 网格 DFS/BFS；
- 无权图最短路径；
- 拓扑排序；
- 并查集；
- 判断连通块；
- 判断是否有环。

这篇先整理三个最常见模式：

1. 岛屿数量：网格 DFS/BFS；
2. 课程表：拓扑排序；
3. 无权图最短路径：BFS。

## 1. 图的表示

图可以表示为：

### 1.1 邻接矩阵

```text
matrix[u][v] = 1 表示 u -> v 有边
```

优点：

- 判断两点是否有边是 O(1)。

缺点：

- 空间 O(n^2)，稀疏图浪费。

### 1.2 邻接表

```text
adj[u] = u 能到达的所有点
```

优点：

- 空间 O(n + m)，适合稀疏图。

C++ 写法：

```cpp
vector<vector<int>> graph(n);
graph[u].push_back(v);
```

C 语言可以用链表或动态数组。LeetCode 中为了方便，很多题会直接给边数组。

## 2. 岛屿数量

题目：给定 `m x n` 网格，`'1'` 表示陆地，`'0'` 表示水，求岛屿数量。上下左右相邻的陆地属于同一个岛。

示例：

```text
11110
11010
11000
00000

答案：1
```

### 2.1 DFS 思路

遍历每个格子：

```text
如果遇到 '1':
  岛屿数量 +1
  从这个点开始 DFS，把整座岛标记为 '0'
```

这样每座岛只会被计数一次。

### 2.2 C 语言实现

```c
static void dfs(char** grid, int rows, int cols, int r, int c)
{
    if (r < 0 || r >= rows || c < 0 || c >= cols) {
        return;
    }
    if (grid[r][c] != '1') {
        return;
    }

    grid[r][c] = '0';

    dfs(grid, rows, cols, r + 1, c);
    dfs(grid, rows, cols, r - 1, c);
    dfs(grid, rows, cols, r, c + 1);
    dfs(grid, rows, cols, r, c - 1);
}

int numIslands(char** grid, int gridSize, int* gridColSize)
{
    if (gridSize == 0) {
        return 0;
    }

    int rows = gridSize;
    int cols = gridColSize[0];
    int count = 0;

    for (int r = 0; r < rows; ++r) {
        for (int c = 0; c < cols; ++c) {
            if (grid[r][c] == '1') {
                count++;
                dfs(grid, rows, cols, r, c);
            }
        }
    }

    return count;
}
```

注意：

- 这里直接把访问过的陆地改成 `'0'`；
- 如果题目不允许修改原数组，需要额外 `visited`；
- 深递归可能栈溢出，极端大图可用 BFS。

### 2.3 C++ 实现

```cpp
#include <vector>
using namespace std;

class Solution {
public:
    int numIslands(vector<vector<char>>& grid) {
        int rows = (int)grid.size();
        if (rows == 0) {
            return 0;
        }
        int cols = (int)grid[0].size();
        int ans = 0;

        for (int r = 0; r < rows; ++r) {
            for (int c = 0; c < cols; ++c) {
                if (grid[r][c] == '1') {
                    ++ans;
                    dfs(grid, r, c);
                }
            }
        }

        return ans;
    }

private:
    void dfs(vector<vector<char>>& grid, int r, int c) {
        int rows = (int)grid.size();
        int cols = (int)grid[0].size();

        if (r < 0 || r >= rows || c < 0 || c >= cols) {
            return;
        }
        if (grid[r][c] != '1') {
            return;
        }

        grid[r][c] = '0';
        dfs(grid, r + 1, c);
        dfs(grid, r - 1, c);
        dfs(grid, r, c + 1);
        dfs(grid, r, c - 1);
    }
};
```

复杂度：

```text
时间：O(mn)
空间：O(mn)，最坏递归栈
```

## 3. 课程表：拓扑排序

题目：有 `numCourses` 门课，`prerequisites[i] = [a, b]` 表示学 `a` 前必须先学 `b`。判断能否完成所有课程。

这本质是判断有向图是否有环。

```text
b -> a
```

如果存在环：

```text
0 依赖 1
1 依赖 0
```

就无法完成。

### 3.1 入度 BFS 思路

入度：

```text
有多少条边指向这个点
```

算法：

```text
构建图和入度数组
把所有入度为 0 的点入队
while 队列不空:
  弹出课程 u
  已学习数量 +1
  对 u 指向的每个 v:
    indegree[v]--
    如果 indegree[v] == 0，入队
最后如果已学习数量 == numCourses，说明无环
```

### 3.2 C++ 实现

```cpp
#include <vector>
#include <queue>
using namespace std;

class Solution {
public:
    bool canFinish(int numCourses, vector<vector<int>>& prerequisites) {
        vector<vector<int>> graph(numCourses);
        vector<int> indegree(numCourses, 0);

        for (auto& edge : prerequisites) {
            int a = edge[0];
            int b = edge[1];
            graph[b].push_back(a);
            indegree[a]++;
        }

        queue<int> q;
        for (int i = 0; i < numCourses; ++i) {
            if (indegree[i] == 0) {
                q.push(i);
            }
        }

        int learned = 0;
        while (!q.empty()) {
            int u = q.front();
            q.pop();
            learned++;

            for (int v : graph[u]) {
                indegree[v]--;
                if (indegree[v] == 0) {
                    q.push(v);
                }
            }
        }

        return learned == numCourses;
    }
};
```

### 3.3 C 语言实现思路

C 语言可以用邻接表链表：

```c
typedef struct EdgeNode {
    int to;
    struct EdgeNode* next;
} EdgeNode;
```

建图：

```c
EdgeNode** graph = calloc(numCourses, sizeof(EdgeNode*));
int* indegree = calloc(numCourses, sizeof(int));
```

插入 `b -> a`：

```c
EdgeNode* node = malloc(sizeof(EdgeNode));
node->to = a;
node->next = graph[b];
graph[b] = node;
indegree[a]++;
```

队列可以用数组：

```c
int* queue = malloc(sizeof(int) * numCourses);
int front = 0;
int rear = 0;
```

完整代码：

```c
#include <stdbool.h>
#include <stdlib.h>

typedef struct EdgeNode {
    int to;
    struct EdgeNode* next;
} EdgeNode;

bool canFinish(int numCourses, int** prerequisites, int prerequisitesSize, int* prerequisitesColSize)
{
    (void)prerequisitesColSize;

    EdgeNode** graph = (EdgeNode**)calloc(numCourses, sizeof(EdgeNode*));
    int* indegree = (int*)calloc(numCourses, sizeof(int));
    int* queue = (int*)malloc(sizeof(int) * numCourses);
    int front = 0;
    int rear = 0;

    for (int i = 0; i < prerequisitesSize; ++i) {
        int a = prerequisites[i][0];
        int b = prerequisites[i][1];

        EdgeNode* node = (EdgeNode*)malloc(sizeof(EdgeNode));
        node->to = a;
        node->next = graph[b];
        graph[b] = node;
        indegree[a]++;
    }

    for (int i = 0; i < numCourses; ++i) {
        if (indegree[i] == 0) {
            queue[rear++] = i;
        }
    }

    int learned = 0;
    while (front < rear) {
        int u = queue[front++];
        learned++;

        EdgeNode* cur = graph[u];
        while (cur != NULL) {
            int v = cur->to;
            indegree[v]--;
            if (indegree[v] == 0) {
                queue[rear++] = v;
            }
            cur = cur->next;
        }
    }

    for (int i = 0; i < numCourses; ++i) {
        EdgeNode* cur = graph[i];
        while (cur != NULL) {
            EdgeNode* next = cur->next;
            free(cur);
            cur = next;
        }
    }
    free(graph);
    free(indegree);
    free(queue);

    return learned == numCourses;
}
```

复杂度：

```text
时间：O(V + E)
空间：O(V + E)
```

## 4. 无权图最短路径 BFS

无权图中，如果每条边代价都一样，BFS 第一次到达某个点时，就是最短路径。

典型场景：

- 迷宫最短路；
- 单词接龙；
- 网格中从起点到终点最少步数；
- 二叉树最小深度。

模板：

```text
queue.push(start)
visited[start] = true
dist[start] = 0

while queue not empty:
  u = queue.pop()
  for v in neighbors(u):
    if not visited[v]:
      visited[v] = true
      dist[v] = dist[u] + 1
      queue.push(v)
```

## 5. DFS/BFS 怎么选

| 需求 | 更适合 |
|---|---|
| 判断连通块数量 | DFS/BFS 都可 |
| 找所有可能路径 | DFS / 回溯 |
| 求无权最短路径 | BFS |
| 拓扑排序 | BFS 入度或 DFS 染色 |
| 检测环 | DFS 染色或拓扑排序 |

## 6. 图题常见错误

### 6.1 visited 标记太晚

BFS 中通常在入队时标记 visited：

```text
visited[v] = true
queue.push(v)
```

不要等出队时才标记，否则同一个点可能被重复入队。

### 6.2 网格边界判断漏掉

网格 DFS 必须先判断：

```text
r < 0 || r >= rows || c < 0 || c >= cols
```

再访问 `grid[r][c]`。

### 6.3 课程表边方向建反

`[a, b]` 表示学 a 前要先学 b：

```text
b -> a
```

入度增加的是 `a`。

## 7. 总结

图论基础题记住三个模板：

```text
网格 DFS:
  越界 return
  不是目标 return
  标记 visited
  遍历四个方向

BFS:
  入队时 visited
  每次扩展邻居
  dist[v] = dist[u] + 1

拓扑排序:
  建图 + 入度
  入度为 0 入队
  出队后降低邻居入度
```

如果准备秋招，图论先掌握这些就够打很多基础面试题。更深入的 Dijkstra、并查集、最小生成树可以作为第二阶段补充。


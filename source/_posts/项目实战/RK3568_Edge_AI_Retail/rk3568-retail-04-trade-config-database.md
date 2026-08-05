---
title: RK3568 边缘 AI 无人零售系统（四）—— 交易状态、配置校验与本地数据边界
date: 2026-08-07 10:00:00
categories:
  - 项目实战
  - RK3568_Edge_AI_Retail
tags:
  - RK3568
  - 无人零售
  - 状态机
  - SQLite
  - 配置管理
description: 梳理无人零售终端从商品检测到购物车、交易记录和本地持久化的设计边界，并结合当前源码中的配置校验、交易类型和数据库接口说明后续实现路径。
cover: /img/covers/articles/rk3568-retail-04-trade-config-database.png
top_img: /img/covers/articles/rk3568-retail-04-trade-config-database.png
---

> **系列导航：** [架构与构建](/2026/08/04/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-01-architecture-build/) → [V4L2 摄像头与 Qt 终端预览](/2026/08/05/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-02-camera-qt-preview/) → [YOLO 到 RKNN 的模型部署](/2026/08/06/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-03-yolo-rknn-npu/) → 交易、配置与本地数据边界（本文） → [视频、网络、音频与运行监控](/2026/08/08/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-05-video-network-audio-monitor/) → [RK3568 交叉编译、部署与板端排障](/2026/08/09/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-06-rk3568-deploy-debug/)

## 1. 先说明当前状态

当前工程里，交易和数据库还没有完整业务实现：

- `src/trade/trade_types.hpp` 已定义交易状态、购物车条目和交易对象；
- `src/trade/trade_engine.cpp` 当前为空命名空间；
- `src/database/database_store.hpp/.cpp` 当前是接口占位；
- `config/device.json` 已经包含 SQLite 数据库路径；
- Qt 订单页当前是静态占位，不会真的根据 AI 结果生成订单。

所以本文不是“已经完成无人零售结算”的复盘，而是基于当前代码和计划书，整理交易/存储模块应该如何接入，哪些边界已经在工程里预留好了。

## 2. 为什么要把交易和 AI 分开

AI 检测结果不是订单。摄像头里出现一瓶可乐，只能说明“画面里有可乐”，不能直接说明“用户购买了一瓶可乐”。

从工程角度看，至少要分三层：

```text
AIResult
    │  只描述画面中检测到什么
    ▼
CartCandidate
    │  经过稳定性、区域、持续时间、去重判断
    ▼
CartItem / Transaction
    │  进入交易状态机和数据库
```

如果把 AI 检测框直接写进购物车，会出现很多问题：

- 同一个商品每帧都被重复加入；
- 手经过商品区域时误触发；
- 商品短暂丢检导致购物车闪烁；
- 多商品重叠时频繁增减；
- 交易失败后无法回滚；
- 网络断开时不知道本地状态是否已保存。

因此交易模块必须是一个独立状态机，不应该塞在 AI 后处理或 UI 绘制里。

## 3. 当前交易类型

当前 `trade_types.hpp` 中定义了交易状态：

```cpp
enum class TradeState {
    kIdle,
    kDetecting,
    kCartReady,
    kPaying,
    kSuccess,
    kFailed,
    kCancelled,
};
```

这组状态可以映射为：

| 状态 | 含义 |
|---|---|
| `kIdle` | 空闲，没有有效购物车 |
| `kDetecting` | AI 正在识别商品，候选结果尚未稳定 |
| `kCartReady` | 购物车已形成，可结算 |
| `kPaying` | 进入支付或确认阶段 |
| `kSuccess` | 交易成功 |
| `kFailed` | 交易失败 |
| `kCancelled` | 用户取消或超时取消 |

购物车条目：

```cpp
struct CartItem {
    int product_id{0};
    std::string name;
    int quantity{0};
    int unit_price_cent{0};
};
```

交易对象：

```cpp
struct Transaction {
    std::string transaction_id;
    std::uint64_t start_time{0};
    std::uint64_t end_time{0};
    int total_amount_cent{0};
    std::string status;
    std::vector<CartItem> items;
};
```

这里金额使用 `cent`，不是 `float price`，这是正确方向。交易金额不应该用浮点数做累计。

## 4. 建议的交易状态机

基于当前类型，可以实现这样的状态转移：

```text
kIdle
  │ 检测到候选商品
  ▼
kDetecting
  │ 候选结果稳定 N 帧 / T 毫秒
  ▼
kCartReady
  │ 用户确认 / 自动确认
  ▼
kPaying
  │ 支付成功
  ▼
kSuccess
  │ 保存交易、提示音、上报后台
  ▼
kIdle
```

异常路径：

```text
kDetecting ── 长时间无稳定商品 ──► kIdle
kCartReady ── 用户取消/超时 ─────► kCancelled ─► kIdle
kPaying ──── 支付失败/超时 ─────► kFailed ─────► kCartReady 或 kIdle
```

后续代码可以把状态机接口设计成：

```cpp
class TradeEngine {
public:
    bool configure(const ProductCatalog& catalog);
    TradeSnapshot updateDetections(const ai::AIResult& result);
    TradeSnapshot confirm();
    TradeSnapshot cancel();
    TradeSnapshot paymentSucceeded(const std::string& payment_id);
    TradeSnapshot paymentFailed(const std::string& reason);
};
```

核心原则是：输入事件，输出快照。不要让 UI 或数据库直接改内部状态。

## 5. 商品稳定性判断

AI 检测到商品后，不建议立刻加入购物车。可以先做一个轻量稳定器：

```text
每个 class_id 维护最近窗口
    │
统计 confidence、框面积、中心点位置
    │
连续出现 >= N 帧
    │
置信度均值 >= threshold
    │
中心点落在有效购物区域
    │
生成 CartCandidate
```

可配置参数：

| 参数 | 示例 | 用途 |
|---|---:|---|
| `stable_frame_count` | 5 | 连续出现多少帧才确认 |
| `candidate_ttl_ms` | 800 | 短暂丢检时保留候选 |
| `min_confidence` | 0.4 | 最低置信度 |
| `roi` | 货架/结算区 | 过滤背景商品 |
| `max_quantity_per_class` | 5 | 防止误重复 |

如果后续只做 demo，第一版可以简化成“同类商品稳定出现 N 帧后加入 1 件”，但仍然要把去重逻辑写出来。

## 6. 商品目录

AI 输出的 `class_id` 不能直接等于商品价格。需要商品目录：

```json
{
  "products": [
    {
      "product_id": 1,
      "class_id": 0,
      "name": "农夫山泉",
      "sku": "water_nongfu_550ml",
      "unit_price_cent": 200,
      "enabled": true
    }
  ]
}
```

这样可以解决：

- 同一个 AI 类别对应不同规格商品；
- 商品改价不用重新训练模型；
- 后台下发商品目录；
- UI 显示中文名称；
- 交易记录保存 SKU 和价格版本。

当前工程尚未实现商品目录文件，但 `CartItem` 已经有 `product_id/name/unit_price_cent`，后续接入比较自然。

## 7. 本地数据库边界

配置中已经有数据库路径：

```json
{
  "database": {
    "path": "data/edge_retail.db"
  }
}
```

建议 SQLite 表设计：

```sql
CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  start_time_ms INTEGER NOT NULL,
  end_time_ms INTEGER NOT NULL,
  total_amount_cent INTEGER NOT NULL,
  status TEXT NOT NULL,
  synced INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE transaction_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price_cent INTEGER NOT NULL,
  amount_cent INTEGER NOT NULL
);

CREATE TABLE detection_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id TEXT,
  frame_id INTEGER NOT NULL,
  class_id INTEGER NOT NULL,
  class_name TEXT NOT NULL,
  confidence REAL NOT NULL,
  x1 REAL NOT NULL,
  y1 REAL NOT NULL,
  x2 REAL NOT NULL,
  y2 REAL NOT NULL,
  timestamp_ms INTEGER NOT NULL
);
```

交易记录和检测事件最好分开。交易表是业务结果，检测事件是证据和调试数据。

## 8. 数据不能丢的地方

摄像头帧可以丢，交易数据不能丢。后续实现数据库模块时，至少要保证：

1. `kSuccess` 交易必须先落本地 SQLite，再上报后台；
2. 网络断开时交易仍可本地保存；
3. 上报成功后再把 `synced` 改为 1；
4. 部署脚本不能覆盖板端数据库；
5. 数据库写失败要进入明确错误状态，不能假装交易成功。

当前部署脚本已经有一个好习惯：不会复制 `data/` 目录，也排除 `*.db`、`*.sqlite`、SQLite sidecar 文件。这可以避免每次部署覆盖板端真实交易数据。

## 9. 配置校验已经完成的部分

`common/config.cpp` 已经实现配置加载和校验，覆盖：

- 文件不存在；
- JSON 语法错误；
- 必填字段缺失；
- 字段类型不匹配；
- 数值范围错误；
- 默认值填充；
- 敏感字段不出现在错误信息中。

单元测试中的一个例子：

```cpp
const auto missing = loader.loadFile(missing_path.string());
expectCode(missing,
           ErrorCode::kConfigMissingRequiredField,
           "ai.model_path");
```

端口范围也有测试：

```json
"network": {
  "host": "127.0.0.1",
  "port": 70000
}
```

期望返回：

```text
field=network.port
code=kConfigOutOfRange
```

这对交易和数据库也有意义。比如后续商品价格、数据库路径、同步间隔都应该走同一套配置诊断。

## 10. UI 与交易状态的关系

当前 Qt 界面有订单页，但它还不是业务订单：

```text
订单页：静态购物车占位
商品页：静态商品卡片
首页：摄像头预览 + 检测框
状态页：设备和摄像头/AI 指标
```

后续合理的数据流应是：

```text
TradeEngine
    │
TradeSnapshot
    │
TerminalView::updateTransaction()
    │
订单页刷新购物车、总价、状态
```

而不是 UI 自己根据检测框拼购物车。UI 只显示状态，不拥有业务状态。

## 11. 建议测试

交易模块实现后，单元测试可以从这些场景开始：

| 测试 | 目标 |
|---|---|
| 空检测保持 `kIdle` | 避免误创建交易 |
| 连续 N 帧同商品进入 `kCartReady` | 验证稳定性 |
| 短暂丢检不清空购物车 | 抗抖动 |
| 同一商品不按帧重复加购 | 去重 |
| 支付成功生成交易 ID 和总价 | 金额正确 |
| 取消交易清空购物车 | 状态回收 |
| 数据库写失败阻止 success | 数据安全 |
| 网络断开时 `synced=0` | 离线可用 |

集成测试可以用 fake AI result，不需要摄像头和 RKNN：

```text
FakeAIResult sequence
    │
TradeEngine
    │
DatabaseStore mock
    │
assert Transaction
```

## 12. 当前阶段总结

交易和数据库是无人零售项目里最容易被“AI 检测 demo”掩盖的部分。这个工程当前已经把交易类型、配置项、数据库路径、部署保护和 UI 更新入口预留出来，但还没有实现完整购物车和交易持久化。

后续真正补这块时，要坚持一个原则：

```text
AI 只提供候选事实；
TradeEngine 负责业务判断；
DatabaseStore 负责不可丢记录；
UI 只负责展示快照。
```

这样项目从“能识别商品”走向“能可靠处理一笔交易”时，结构不会散掉。

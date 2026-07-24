---
title: Car Gateway 实战（四）—— SQLite、CAN 路由、历史回放与故障黑匣子
date: 2026-06-27 10:00:00
categories:
  - 项目实战
  - Car_Gateway
tags:
  - SQLite
  - CAN路由
  - 数据回放
  - 故障快照
  - 黑匣子
description: 将原始 CAN、信号、告警和车道状态持久化，实现配置化路由、1/2/5 倍速历史回放，并在故障触发时保存前后 10 秒证据。
---

> **系列导航：** [架构与构建](/2026/06/24/项目实战/Car_Gateway/car-gateway-01-architecture-and-build/) → [SocketCAN 与 ECU 模拟](/2026/06/25/项目实战/Car_Gateway/car-gateway-02-socketcan-queue-simulator/) → [信号解析与状态诊断](/2026/06/26/项目实战/Car_Gateway/car-gateway-03-signal-state-diagnostics/) → 存储、路由、回放与快照（本文） → [车道检测与状态融合](/2026/06/28/项目实战/Car_Gateway/car-gateway-05-lane-detection-fusion/) → [状态服务与 Qt Dashboard](/2026/06/29/项目实战/Car_Gateway/car-gateway-06-status-server-qt-dashboard/) → [RK3568 上板联调](/2026/06/30/项目实战/Car_Gateway/car-gateway-07-rk3568-deployment/)

## 1. 为什么网关不能只有终端日志

终端输出只能回答“现在发生了什么”，不能可靠回答：

- 故障前 10 秒收到了哪些帧；
- 某个告警第一次出现和恢复的时间；
- 车速异常来自真实帧还是回放；
- 版本升级后同一数据是否产生不同状态；
- CAN 转发到底成功、被规则拦截还是发送失败。

本项目建立两套证据：

```text
SQLite：连续历史数据
FaultSnapshot：围绕一次严重故障的冻结现场
```

## 2. SQLite 表设计

初始化时一次事务创建：

```sql
CREATE TABLE IF NOT EXISTS can_raw_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp INTEGER NOT NULL,
  can_if TEXT NOT NULL,
  can_id INTEGER NOT NULL,
  dlc INTEGER NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vehicle_signal_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp INTEGER NOT NULL,
  signal_name TEXT NOT NULL,
  value REAL NOT NULL,
  unit TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alarm_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp INTEGER NOT NULL,
  alarm_type TEXT NOT NULL,
  alarm_level TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ecu_status (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ecu_name TEXT NOT NULL,
  last_seen INTEGER NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lane_status_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp INTEGER NOT NULL,
  lane_detected INTEGER NOT NULL,
  left_lane_detected INTEGER NOT NULL,
  right_lane_detected INTEGER NOT NULL,
  lane_center_x REAL NOT NULL,
  vehicle_center_x REAL NOT NULL,
  center_offset_px REAL NOT NULL,
  lane_lost INTEGER NOT NULL,
  departure_warning INTEGER NOT NULL
);
```

实际字段以源码 `createSchemaLocked()` 为准。核心原则是：

- 原始数据与解释后的信号分表；
- alarm 保存 active 和 recovered 事件；
- ECU 状态使用 upsert；
- 车道状态限频写入。

## 3. 资源生命周期与线程安全

`SQLiteStorage` 持有一个 `sqlite3*`，所有公开写操作使用同一把 mutex。

打开：

```cpp
sqlite3_open(database_path.c_str(), &database_);
sqlite3_busy_timeout(database_, 3000);
createSchemaLocked();
```

每次插入使用 prepared statement：

```cpp
sqlite3_prepare_v2(database_, sql, -1, &statement, nullptr);
sqlite3_bind_int64(statement, 1, timestamp);
sqlite3_bind_text(statement, 2, name.c_str(), -1, SQLITE_TRANSIENT);
sqlite3_step(statement);
sqlite3_finalize(statement);
```

不能把 CAN data 拼接进 SQL。当前实现先把 8 字节数据编码成可读十六进制文本，再使用 `sqlite3_bind_text`；普通文本使用 `SQLITE_TRANSIENT`，确保 SQLite 在 step 完成前拥有可用副本。

析构和 `close()`：

- finalize 所有 statement；
- 关闭数据库；
- 指针恢复为空；
- 重复 close 不崩溃。

## 4. 为什么同帧信号要用事务

Engine 一帧包含 RPM、速度和水温。如果第三条插入失败而前两条成功，数据库就产生一个不存在于运行状态的“半帧”。

项目使用：

```sql
BEGIN IMMEDIATE TRANSACTION;
-- insert all signals
COMMIT;
```

任何一条失败：

```sql
ROLLBACK;
```

这和前一篇解析层的“同帧原子性”一致。

## 5. 控制车道状态写入频率

视频可能 30 FPS，若每帧写 SQLite：

```text
30 × 60 × 60 = 108000 rows/hour
```

第一版把 `lane_status_log` 限制为约 1 Hz。判断使用状态时间戳：

```cpp
if (!has_last_write) return true;
if (timestamp < last_timestamp) return false;
return timestamp - last_timestamp >= 1000;
```

UI 可以继续显示 30 FPS，数据库只保存趋势数据。故障快照另外冻结故障时刻状态，不依赖 1 Hz 表。

## 6. 验证数据库

启动：

```bash
./build/vehicle_gateway \
  -i vcan0 \
  -d gateway.db
```

产生数据后：

```bash
sqlite3 gateway.db ".tables"
sqlite3 gateway.db ".schema can_raw_log"
sqlite3 gateway.db \
  "SELECT timestamp, printf('0x%X', can_id), dlc, data
   FROM can_raw_log ORDER BY id DESC LIMIT 10;"

sqlite3 gateway.db \
  "SELECT timestamp, alarm_type, alarm_level, status
   FROM alarm_log ORDER BY id DESC LIMIT 10;"
```

完整性检查：

```bash
sqlite3 gateway.db "PRAGMA integrity_check;"
```

期望输出 `ok`。

## 7. 配置化 CAN 路由

默认链路：

```text
vcan0 → CanReceiver → CanRouter → CanSender → vcan1
```

规则：

```json
{
  "allow_ids": ["0x100", "0x101", "0x102"],
  "block_ids": ["0x200", "0x300"]
}
```

第一版只接受标准 11-bit CAN ID。规则语义：

```text
未加载规则 → 不转发
不在 allow → blocked
在 block → block 优先
输入接口等于输出接口 → 防自回环，blocked
send 失败 → send_failed
```

统计：

```cpp
struct CanRouterStatistics {
    std::uint64_t rx;
    std::uint64_t forwarded;
    std::uint64_t blocked;
    std::uint64_t send_failed;
};
```

## 8. 真实路由验证

终端 A：

```bash
candump vcan1
```

终端 B：

```bash
./build/vehicle_gateway \
  -i vcan0 \
  -o vcan1 \
  -r config/forward_rules.json
```

终端 C：

```bash
cansend vcan0 100#40063C7800000000
cansend vcan0 555#0102030405060708
```

期望：

- `0x100` 出现在 vcan1；
- `0x555` 被拦截；
- 统计中 rx=2、forwarded=1、blocked=1。

## 9. 从 SQLite 回放 CAN

回放工具是独立进程，不侵入 Gateway 生命周期：

```bash
./build/replay_from_db \
  --database gateway.db \
  --if vcan0 \
  --speed 2
```

支持 1、2、5 倍速。

算法：

1. 按 `timestamp, id` 稳定顺序读取；
2. 校验 CAN ID、DLC 和 BLOB 长度；
3. 第一帧立即发送；
4. 后续帧等待 `(current_ts - previous_ts) / speed`；
5. 调用 `CanSender`；
6. stop 时 condition variable 提前唤醒。

回放前停止正在写同一数据库的 Gateway，避免回放帧再次被记录并形成数据膨胀。

验证：

```bash
candump -tz vcan0
./build/replay_from_db \
  --database gateway.db \
  --if vcan0 \
  --speed 5
```

## 10. 故障快照为什么还需要内存环形缓存

SQLite 已有所有帧，但故障发生后再执行复杂查询可能遇到：

- 数据库正忙；
- 进程即将崩溃；
- 查询窗口和版本信息未冻结；
- 现场需要一份可以整体打包的目录。

`FaultSnapshotRecorder` 在内存保存最近 10 秒：

```text
deque<TimedCanFrame> before_frames
```

每次追加时删除超出窗口的旧帧。严重 active 告警触发后：

```text
fault_YYYYMMDD_HHMMSS_<alarm_type>/
├── snapshot.json
├── can_before_10s.log
├── can_after_10s.log
├── vehicle_state.json
├── lane_status.json
├── active_alarms.json
├── signal_quality.json
├── system_status.json
└── config_manifest.json
```

触发后继续写 10 秒 CAN。收集期间重复触发被抑制，避免同一故障生成大量目录。

## 11. 项目中真实生成的快照

`fault_20260622_175511_dtc_detected` 记录：

```json
{
  "vehicle_mode": "FAULT",
  "before_window_ms": 10000,
  "after_window_ms": 10000,
  "before_frame_count": 4
}
```

车辆状态包含：

```json
{
  "engine_rpm": 800,
  "vehicle_speed": 0,
  "battery_voltage": 12.2,
  "dtc_code": 4660,
  "engine_ecu_online": true,
  "body_ecu_online": true,
  "bms_ecu_online": true
}
```

`4660` 即 `0x1234`，与联调发送值一致。这比只展示“告警弹窗截图”更能证明数据链路闭环。

## 12. 测试

```bash
ctest --test-dir build --output-on-failure -R \
  "sqlite_storage_test|can_router_test|replay_manager_test|fault_snapshot_recorder_test"
```

至少覆盖：

- 建表和重复打开；
- BLOB 参数绑定；
- 信号事务回滚；
- lane 1 Hz 限频；
- allow/block 冲突；
- send failed 统计；
- 非法数据库行跳过；
- 倍速时序；
- stop 提前结束；
- before 窗口裁剪；
- after 收集；
- 重复快照抑制；
- 不可写目录失败。

下一篇进入视觉链路：视频采集、Canny/ROI/HoughLinesP、连续丢线去抖，以及转向灯抑制下的 CAN-Video 融合。

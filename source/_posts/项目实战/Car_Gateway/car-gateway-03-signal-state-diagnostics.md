---
title: Car Gateway 实战（三）—— CAN 信号解析、车辆状态与质量诊断
date: 2026-06-26 10:00:00
categories:
  - 项目实战
  - Car_Gateway
tags:
  - CAN协议
  - 状态机
  - 信号质量
  - 诊断规则
  - 告警
description: 实现四类 CAN 报文的原子解析、线程安全车辆状态、ECU 超时、信号质量评估、车辆模式状态机和 active/recovered 告警。
---

> **系列导航：** [架构与构建](/2026/06/24/项目实战/Car_Gateway/car-gateway-01-architecture-and-build/) → [SocketCAN 与 ECU 模拟](/2026/06/25/项目实战/Car_Gateway/car-gateway-02-socketcan-queue-simulator/) → 信号解析与状态诊断（本文） → [存储、路由、回放与快照](/2026/06/27/项目实战/Car_Gateway/car-gateway-04-storage-routing-replay-snapshot/) → [车道检测与状态融合](/2026/06/28/项目实战/Car_Gateway/car-gateway-05-lane-detection-fusion/) → [状态服务与 Qt Dashboard](/2026/06/29/项目实战/Car_Gateway/car-gateway-06-status-server-qt-dashboard/) → [RK3568 上板联调](/2026/06/30/项目实战/Car_Gateway/car-gateway-07-rk3568-deployment/)

## 1. 本篇数据流

```text
CanFrame
   │
   ▼
SignalParser
   │ vector<SignalValue>
   ▼
SignalQualityEvaluator
   ├─ accepted_signals
   └─ quality_events
          │
          ▼
VehicleStateManager
   │ VehicleState snapshot
   ├─ VehicleStateMachine
   ├─ AlarmManager
   └─ DiagnosticRuleEngine
```

解析、状态、质量和告警分层的原因是：字段解码正确，不代表数据可信；数据可信，也不代表当前状态危险。

## 2. 统一 SignalValue

```cpp
struct SignalValue {
    std::string name;
    double value{0.0};
    std::string unit;
    std::uint64_t timestamp_ms{0};
};
```

统一类型让状态、数据库和规则层不再依赖 CAN byte layout。

## 3. 原子解析四种报文

小端读取：

```cpp
std::uint16_t readLittleEndianU16(const std::uint8_t* data) {
    return static_cast<std::uint16_t>(data[0]) |
           static_cast<std::uint16_t>(
               static_cast<std::uint16_t>(data[1]) << 8);
}
```

Engine：

```cpp
engine_rpm = readLittleEndianU16(data) * 0.25;
vehicle_speed = data[2];
coolant_temp = data[3] - 40.0;
```

Body：

```cpp
left_front_door = data[0] & 0x01;
right_front_door = (data[0] >> 1) & 0x01;
left_turn_signal = (data[0] >> 2) & 0x01;
right_turn_signal = (data[0] >> 3) & 0x01;
gear = data[1];
```

关键规则：先检查 DLC 和整帧语义，再产生任何输出。

```cpp
if (frame.dlc < 2 || frame.data[1] > 3) {
    return {};
}
```

如果 gear 非法却先返回了门状态，会导致同一 CAN 帧只更新一半车辆状态。当前实现失败时返回空 vector，保持“同帧全成或全败”。

未知 CAN ID 静默忽略。真实总线包含大量非本模块 ID，逐帧打印 unknown 会淹没故障日志。

## 4. 车辆状态如何安全合并

`VehicleState` 包含：

```text
vehicle_speed, engine_rpm, coolant_temp
battery_voltage, battery_temp
gear, door, turn signals
dtc_code
engine/body/bms/diagnosis online
state_version
```

`VehicleStateManager::updateFromSignals()` 在同一把 mutex 下：

1. 复制当前状态到 candidate；
2. 应用本帧全部信号；
3. 任一字段非法则整帧拒绝；
4. 更新对应 ECU last_seen；
5. 增加 state_version；
6. 一次性提交 candidate。

读取：

```cpp
VehicleState getCurrentState() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return state_;
}
```

返回拷贝而不是引用，调用者看到的是同一时刻的完整快照。

## 5. ECU online/offline

周期：

```text
Engine 100 ms
Body   200 ms
BMS    500 ms
```

状态管理器记录各 ECU 最后有效报文的 `steady_clock` 时间。主循环周期调用超时检查，而不是每个 ECU 创建一个线程。

Diagnosis 是事件型 ECU：

- 收到 `0x200` 后标记 online；
- 不按周期超时；
- DTC 清除通过发送 `0x0000`。

离线后保留最后一次值，但把 online 置 false。这样 Dashboard 可以显示“最后值 + 数据源离线”，告警层则必须检查 online，避免使用陈旧值。

## 6. 为什么还需要 SignalQualityEvaluator

ECU online 只能说明“最近收到了帧”，不能识别：

- 车速 300 km/h；
- 1 秒内从 0 跳到 180；
- BMS 值超过 3 秒未更新；
- P 挡却有较高车速；
- 车速与发动机转速关系异常。

质量枚举：

```cpp
enum class SignalQuality {
    GOOD,
    TIMEOUT,
    INVALID,
    STALE,
    JUMP,
    CONFLICT
};
```

返回：

```cpp
struct SignalQualityReport {
    std::vector<QualifiedSignal> qualified_signals;
    std::vector<SignalValue> accepted_signals;
    std::vector<SignalQualityEvent> events;
};
```

处理策略：

| 质量 | 是否更新状态 |
|---|---:|
| GOOD | 是 |
| STALE | 通常否 |
| TIMEOUT | 否 |
| INVALID | 否 |
| JUMP | 否 |
| CONFLICT | 第一版允许单信号提交，同时产生事件 |

## 7. 第一版质量规则

物理范围：

| 信号 | 合法范围 |
|---|---|
| vehicle_speed | 0～250 km/h |
| engine_rpm | 0～8000 rpm |
| coolant_temp | -40～150 ℃ |
| battery_voltage | 0～60 V |
| battery_temp | -40～120 ℃ |
| gear | 0/1/2/3 |

跳变：

```text
vehicle_speed 在 1 秒内变化超过 120 km/h
→ JUMP
→ 不更新车辆状态
```

BMS 超时：

```text
battery_voltage 或 battery_temp 3 秒未更新
→ TIMEOUT
```

测试中使用 `evaluateAt()` 和 `checkTimeoutsAt()` 注入 `steady_clock` 时间，避免真实 `sleep(3)`，让边界测试快速且确定。

## 8. 车辆运行模式状态机

模式：

```text
POWER_OFF
IGNITION_ON
READY
DRIVING
FAULT
SAFE_MODE
```

状态机读取完整快照，不自己保存 CAN 字段。典型优先级：

```text
严重故障 / DTC → FAULT
关键 ECU 离线 → SAFE_MODE
车速 > 0 → DRIVING
ECU 就绪 → READY / IGNITION_ON
否则 → POWER_OFF
```

只有模式变化才输出：

```text
[VEHICLE_MODE] mode=FAULT reason=dtc_detected
```

这样避免每 200 ms 重复打印相同模式。

## 9. active/recovered 告警生命周期

基础告警：

| type | 触发 | 来源要求 |
|---|---|---|
| coolant_temp_high | `>105` | Engine online |
| battery_voltage_low | `<11.5` | BMS online |
| engine_rpm_high | `>6000` | Engine online |
| door_open_while_moving | speed `>5` 且前门开 | Engine、Body online |
| dtc_detected | DTC 非 0 | Diagnosis online |
| *_ecu_offline | 曾在线后超时 | 对应 ECU |

每条规则都是：

```text
recovered + 条件成立 → active 事件一次
active + 条件仍成立 → 无事件
active + 恢复条件成立 → recovered 事件一次
recovered + 条件不成立 → 无事件
```

系统启动时 ECU 默认 offline。只有观察到至少一次 online 后再离线，才生成 offline 告警，避免 Gateway 比模拟器早启动时出现三条假告警。

## 10. 配置化诊断规则

`config/alarm_rules.json` 将阈值和组合条件外置。例如：

```json
{
  "type": "door_open_while_moving",
  "enabled": true,
  "level": "critical",
  "trigger": {
    "all": [
      {"signal": "vehicle_speed", "operator": ">", "value": 5},
      {
        "any": [
          {"signal": "left_front_door", "operator": "==", "value": 1},
          {"signal": "right_front_door", "operator": "==", "value": 1}
        ]
      }
    ]
  }
}
```

规则引擎支持：

- `all`；
- `any`；
- 数值比较；
- 质量事件；
- source online；
- active/recovered 去重。

当前项目为了减少 RK3568 依赖，在实现中使用了针对规则结构的小型 JSON 解析器。它不是通用 JSON 库；配置扩展前需要补解析测试。

## 11. 端到端故障验证

启动 Gateway：

```bash
./build/vehicle_gateway \
  -c config/gateway_ubuntu_full.json
```

发送正常状态：

```bash
cansend vcan0 100#800C3C7800000000
cansend vcan0 101#0003000000000000
cansend vcan0 102#7A00410000000000
```

发送 DTC `0x1234`：

```bash
cansend vcan0 200#3412000000000000
```

清除：

```bash
cansend vcan0 200#0000000000000000
```

预期顺序：

```text
dtc_detected active
vehicle mode → FAULT
生成 fault_snapshot
dtc_detected recovered
vehicle mode 离开 FAULT
```

## 12. 自动化验证

```bash
ctest --test-dir build --output-on-failure -R \
  "signal_parser_test|vehicle_state_manager_test|vehicle_state_machine_test|signal_quality_evaluator_test|diagnostic_rule_engine_test|alarm_manager_test"
```

重点用例：

- DLC 不足不返回部分信号；
- gear 非法整帧拒绝；
- 同帧状态版本只增加一次；
- 状态快照为拷贝；
- ECU 超时和恢复；
- 车速跳变拒绝提交；
- 告警不重复；
- 来源离线不使用旧值宣布恢复；
- 多条件规则和质量事件规则。

下一篇把帧、信号、告警和车道状态写入 SQLite，实现 allow/block 路由、倍速回放，并在故障点保存前后 10 秒黑匣子。


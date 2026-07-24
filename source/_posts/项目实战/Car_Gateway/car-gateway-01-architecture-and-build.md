---
title: Car Gateway 实战（一）—— 从需求到可运行的 CAN-Video 边缘网关
date: 2026-06-24 10:00:00
categories:
  - 项目实战
  - Car_Gateway
tags:
  - RK3568
  - 车载网关
  - SocketCAN
  - CMake
  - C++
description: 基于真实 car_wangguan 工程梳理系统架构、模块边界、Ubuntu 开发环境、CMake 构建与测试方法，并记录一次真实的旧缓存和相对路径排障。
---

> **系列导航：** 架构与构建（本文） → [SocketCAN 与 ECU 模拟](/2026/06/25/项目实战/Car_Gateway/car-gateway-02-socketcan-queue-simulator/) → [信号解析与状态诊断](/2026/06/26/项目实战/Car_Gateway/car-gateway-03-signal-state-diagnostics/) → [存储、路由、回放与快照](/2026/06/27/项目实战/Car_Gateway/car-gateway-04-storage-routing-replay-snapshot/) → [车道检测与状态融合](/2026/06/28/项目实战/Car_Gateway/car-gateway-05-lane-detection-fusion/) → [状态服务与 Qt Dashboard](/2026/06/29/项目实战/Car_Gateway/car-gateway-06-status-server-qt-dashboard/) → [RK3568 上板联调](/2026/06/30/项目实战/Car_Gateway/car-gateway-07-rk3568-deployment/)

## 1. 项目真实性和验证边界

这个系列直接来自本地 `car_wangguan` 工程，不是根据架构图倒推出来的概念项目。写作时对应的代码版本为：

```text
commit: 1ed66c9
branch: tmp001
baseline tag: v0.2.0-rk3568-can-run
```

代码仓库里保留了：

- C++11/CMake 源码；
- Python ECU 模拟器；
- 13 个后端自动化测试；
- Qt Widgets Dashboard；
- 两段车道线测试视频；
- SQLite 存储与 CAN 回放；
- 两次真实故障快照；
- 2026-06-22 的 RK3568 上板记录；
- 每日开发日志和模块设计文档。

我也保留了未完成项：

- Gateway 侧视频融合链路尚未完整上板；
- 状态服务当前只监听 `127.0.0.1`；
- RK3568 到 PC 的 JPEG 视频传输尚未完成；
- 上板使用 `can0 loopback`，不是实际整车外部 CAN 总线；
- Qt 本地独占摄像头，Gateway 的视频入口在该次联调中关闭。

作品集最忌讳把“代码存在”“单元测试通过”和“硬件完整链路通过”混成同一个结论。后续每篇都会单独写清楚验证层级。

## 2. 要解决的实际问题

项目目标是在 RK3568 Linux 上实现一个轻量级车载边缘网关：

```text
Engine ECU ─┐
Body ECU   ─┼─ SocketCAN ─ 网关 ─ SQLite / 告警 / 状态服务
BMS ECU    ─┤                  │
Diagnosis  ─┘                  ├─ CAN 路由与历史回放
                              │
USB Camera ─ OpenCV ─ 车道检测 ─┴─ 状态融合
                                      │
                                      ▼
                              Qt Dashboard
```

它不是简单的 `candump` 包装，而是要处理：

1. CAN 接收线程不能被解析和数据库阻塞；
2. 协议字段要按比例、偏移和位域解析；
3. 多个 ECU 的信号要合并成线程安全的车辆快照；
4. ECU 超时、信号跳变和冲突不能污染状态；
5. 告警要有 active/recovered 生命周期，不能每帧刷屏；
6. 原始帧、信号、告警和车道状态要持久化；
7. 故障发生时要保存前后 10 秒证据；
8. Qt 界面不能阻塞 Gateway 后端；
9. PC 代码最终要在 aarch64 RK3568 上运行。

## 3. 为什么按模块拆，而不是全部写进 main.cpp

项目的主数据链路是：

```text
CanReceiver
    │ callback
    ▼
BlockingQueue<CanFrame>
    │
    ▼
解析线程
    ├─ SignalParser
    ├─ SignalQualityEvaluator
    ├─ VehicleStateManager
    ├─ SQLiteStorage
    └─ FusionStateManager
            │
            ▼
主循环
    ├─ ECU timeout
    ├─ VehicleStateMachine
    ├─ AlarmManager / DiagnosticRuleEngine
    ├─ FaultSnapshotRecorder
    └─ StatusServer
```

每个模块只承担一个稳定职责：

| 模块 | 输入 | 输出 | 不负责 |
|---|---|---|---|
| `CanReceiver` | SocketCAN | `CanFrame` | 协议解析 |
| `BlockingQueue` | 任意值对象 | FIFO 数据 | 创建业务线程 |
| `SignalParser` | `CanFrame` | `SignalValue[]` | 保存车辆状态 |
| `SignalQualityEvaluator` | 信号、当前状态 | 质量报告 | 修改状态 |
| `VehicleStateManager` | 同帧信号 | `VehicleState` 快照 | 告警规则 |
| `AlarmManager` | 状态快照 | 状态变化事件 | ECU 超时计算 |
| `SQLiteStorage` | 帧、信号、告警 | 数据库记录 | 业务判断 |
| `StatusServer` | 聚合状态 | 换行分隔 JSON | Qt 绘制 |

这种拆分让 CTest 可以在没有真实 CAN、摄像头和 RK3568 的情况下验证大部分逻辑。

## 4. 项目目录

```text
car_wangguan/
├── CMakeLists.txt
├── include/
│   ├── alarm/
│   ├── can/
│   ├── config/
│   ├── diagnostic/
│   ├── queue/
│   ├── replay/
│   ├── snapshot/
│   ├── state/
│   ├── status/
│   ├── storage/
│   └── video/
├── src/
│   ├── main.cpp
│   └── 与 include 对应的实现目录
├── simulator/
├── dashboard_qt/
├── config/
├── tests/
├── scripts/
├── test_videos/
├── fault_snapshot/
└── docs/
```

构建产物目录不应该从另一台机器复制使用。CMakeCache 中会保存源码绝对路径、编译器、Qt 和 OpenCV 路径。

## 5. Ubuntu 环境准备

项目基础后端依赖：

```bash
sudo apt update
sudo apt install -y \
  build-essential cmake \
  can-utils iproute2 kmod \
  sqlite3 libsqlite3-dev \
  python3 python3-pip
```

视觉和 Qt：

```bash
sudo apt install -y \
  libopencv-dev v4l-utils \
  qtbase5-dev qt5-qmake
```

Python ECU：

```bash
python3 -m pip install python-can
```

检查：

```bash
cmake --version
g++ --version
pkg-config --modversion sqlite3
pkg-config --modversion opencv4
python3 -c "import can; print(can.__version__)"
```

项目要求 CMake 3.16+、C++11、Threads 和 SQLite3。OpenCV、Python3、Qt 是条件依赖：没有 OpenCV 时 CAN 后端仍可构建。

## 6. 第一次构建

在源码根目录执行：

```bash
cmake -S . -B build \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_CXX_FLAGS="-Wall -Wextra -Wpedantic"

cmake --build build --parallel
ctest --test-dir build --output-on-failure
```

主要目标：

```text
vehicle_gateway
replay_from_db
blocking_queue_test
signal_parser_test
vehicle_state_manager_test
fusion_state_manager_test
vehicle_state_machine_test
signal_quality_evaluator_test
diagnostic_rule_engine_test
fault_snapshot_recorder_test
alarm_manager_test
sqlite_storage_test
can_router_test
replay_manager_test
simulator_test
```

若找到 OpenCV，还会构建视频库和可选测试。启用 Qt：

```bash
cmake -S . -B build-qt \
  -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_QT_DASHBOARD=ON
cmake --build build-qt --parallel
```

## 7. 我这次重新验证时遇到的两个真实问题

### 7.1 旧 CMake 缓存指向另一台机器

已有 `build-qt` 的 CTest 仍指向：

```text
/home/linzhicheng/car_wangguan/build-qt/...
```

当前源码实际在：

```text
/home/lwj/桌面/项目/car_wangguan
```

因此 `ctest -N` 报“Could not find executable”，即使目录里明明有二进制。

处理方式不是复制文件到旧路径，而是重新配置：

```bash
cmake -S . -B build-clean
cmake --build build-clean --parallel
ctest --test-dir build-clean --output-on-failure
```

经验：构建目录不是可移植产物。迁移机器、源码位置或工具链后都要重新生成。

### 7.2 任意外置构建目录暴露配置相对路径假设

我在 `/tmp/car-gateway-build.*` 重新构建。编译全部成功，12 个测试通过，但 `diagnostic_rule_engine_test` 找不到：

```text
config/alarm_rules.json
../config/alarm_rules.json
```

因为 CTest 工作目录在 `/tmp/car-gateway-build.*`，第二个路径会解析成 `/tmp/config`，不是源码目录。

从源码根目录单独执行同一个测试：

```bash
/tmp/car-gateway-build.XXXXXX/diagnostic_rule_engine_test
```

测试通过，说明规则引擎逻辑没坏，问题在测试资源定位。

正式修正可选：

```cmake
set_tests_properties(
  diagnostic_rule_engine_test
  PROPERTIES WORKING_DIRECTORY ${CMAKE_SOURCE_DIR}
)
```

或者把配置路径作为测试参数传入。文章后续命令使用源码下一级的 `build/`，与当前测试约定一致。

## 8. 运行配置

Ubuntu 完整配置的关键字段：

```json
{
  "can": {
    "rx_if": "vcan0",
    "tx_if": "vcan1",
    "bitrate": 500000
  },
  "storage": {
    "db_path": "./gateway_ubuntu_full.db"
  },
  "video": {
    "enable": false,
    "source_type": "camera",
    "camera_device": 0,
    "width": 640,
    "height": 480,
    "fps": 30
  },
  "status_server": {
    "enable": true,
    "port": 9001,
    "push_interval_ms": 200
  }
}
```

先以无视频模式跑通 CAN 主链路：

```bash
bash scripts/setup_vcan.sh

./build/vehicle_gateway \
  -c config/gateway_ubuntu_full.json
```

另一个终端：

```bash
python3 simulator/run_all.py \
  --interface vcan0 \
  --duration 10 \
  --dtc-code 0x1234
```

应该观察到：

```text
[SIGNAL] ...
[VEHICLE_STATE] ...
[VEHICLE_MODE] ...
[ALARM][CRITICAL][active] dtc_detected ...
```

同时生成数据库和故障快照。

## 9. 如何判断第一阶段真正完成

| 层级 | 验收 |
|---|---|
| 构建 | `vehicle_gateway` 和测试目标生成 |
| 单元测试 | 非硬件模块 CTest 通过 |
| CAN 环境 | `vcan0`、`vcan1` 为 UP |
| 数据源 | Python 四 ECU 按周期发帧 |
| 主链路 | 日志出现 Signal 和 VehicleState |
| 持久化 | SQLite 表中有 CAN 原始帧 |
| 故障 | DTC 触发 active 告警和快照目录 |
| 退出 | Ctrl+C 后接收、解析和服务线程正常回收 |

下一篇从最底层开始，实现 SocketCAN 接收、有界线程安全队列和四 ECU 模拟器，并用 `candump` 做端到端验证。


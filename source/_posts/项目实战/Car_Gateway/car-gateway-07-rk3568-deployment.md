---
title: Car Gateway 实战（七）—— RK3568 交叉编译、部署与上板联调
date: 2026-06-30 10:00:00
categories:
  - 项目实战
  - Car_Gateway
tags:
  - RK3568
  - 交叉编译
  - EGLFS
  - V4L2
  - 上板调试
description: 记录一次真实的 RK3568 ARM64 上板过程，包括工具链、文件部署、can0 loopback、USB 摄像头、Qt EGLFS 横屏和联调问题复盘。
---

> **系列导航：** [架构与构建](/2026/06/24/项目实战/Car_Gateway/car-gateway-01-architecture-and-build/) → [SocketCAN 与 ECU 模拟](/2026/06/25/项目实战/Car_Gateway/car-gateway-02-socketcan-queue-simulator/) → [信号解析与状态诊断](/2026/06/26/项目实战/Car_Gateway/car-gateway-03-signal-state-diagnostics/) → [存储、路由、回放与快照](/2026/06/27/项目实战/Car_Gateway/car-gateway-04-storage-routing-replay-snapshot/) → [车道检测与状态融合](/2026/06/28/项目实战/Car_Gateway/car-gateway-05-lane-detection-fusion/) → [状态服务与 Qt Dashboard](/2026/06/29/项目实战/Car_Gateway/car-gateway-06-status-server-qt-dashboard/) → RK3568 上板联调（本文）

## 1. 本次真实验证环境

验证日期：2026-06-22。

```text
平台：RK3568 Linux / ARM64
部署目录：/opt/vehicle_gateway
显示：Qt 5.15.2 + EGLFS
OpenCV：4.5.5
摄像头：USB 2.0 Camera
摄像头节点：/dev/video9
CAN：can0 loopback
状态服务：127.0.0.1:9001
```

文章不公开真实长期网络凭据。示例中的板端 IP 应替换成自己的：

```text
<RK3568_IP>
```

## 2. 这次实际跑通的链路

```text
can0 loopback / Python ECU
        │
        ▼
vehicle_gateway
  ├─ 解析 / 状态 / 告警
  ├─ SQLite / FaultSnapshot
  └─ TCP JSON 127.0.0.1:9001
                      │
                      ▼
vehicle_dashboard
  ├─ QTcpSocket 状态
  ├─ USB Camera /dev/video9
  ├─ Qt 进程内 LaneDetector
  └─ EGLFS 全屏显示
```

本次为避免两个进程争用摄像头，Gateway 视频入口关闭，Dashboard 独占设备。

## 3. 先检查板端环境

```bash
uname -a
uname -m
cat /etc/os-release
ls /sys/class/net
ip addr

ldconfig -p | grep -E 'sqlite|opencv|Qt5'
ls -l /dev/video*
v4l2-ctl --list-devices
```

架构应为 `aarch64`/`arm64`。不要把 PC 的 x86_64 二进制直接复制过去。

## 4. 交叉编译

项目提供：

```text
toolchain-rk3568.cmake
```

实际工具链需要包含：

- aarch64 C/C++ 编译器；
- 与板端匹配的 sysroot；
- SQLite3；
- Qt5；
- OpenCV；
- EGLFS 插件相关库。

配置：

```bash
cmake -S . -B build-rk3568 \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_TOOLCHAIN_FILE=toolchain-rk3568.cmake \
  -DBUILD_QT_DASHBOARD=ON
```

构建：

```bash
cmake --build build-rk3568 \
  --target vehicle_gateway vehicle_dashboard \
  --parallel
```

检查：

```bash
file build-rk3568/vehicle_gateway
file build-rk3568/dashboard_qt/vehicle_dashboard

aarch64-linux-gnu-readelf -h \
  build-rk3568/vehicle_gateway | grep Machine
```

必须确认两个目标都是 ARM aarch64。

## 5. sysroot 不匹配的典型表现

编译期：

```text
Could NOT find SQLite3
Could not find Qt5Widgets
OpenCVConfig.cmake not found
```

运行期：

```text
No such file or directory
GLIBC_x.xx not found
libQt5Widgets.so.5 not found
libopencv_core.so not found
```

“文件明明存在但执行提示 No such file”可能是 ELF interpreter 不存在：

```bash
readelf -l vehicle_gateway | grep interpreter
```

修正原则是使用板端 SDK/sysroot 重新编译，不是从 PC `/usr/lib/x86_64-linux-gnu` 复制库。

## 6. 部署

PC：

```bash
ssh root@<RK3568_IP> \
  "mkdir -p /opt/vehicle_gateway"

scp \
  build-rk3568/vehicle_gateway \
  build-rk3568/dashboard_qt/vehicle_dashboard \
  root@<RK3568_IP>:/opt/vehicle_gateway/

scp -r config simulator \
  root@<RK3568_IP>:/opt/vehicle_gateway/
```

板端：

```bash
cd /opt/vehicle_gateway
chmod +x vehicle_gateway vehicle_dashboard

ldd ./vehicle_gateway | grep "not found"
ldd ./vehicle_dashboard | grep "not found"
```

同时准备可写目录：

```bash
mkdir -p /opt/vehicle_gateway/fault_snapshot
touch /opt/vehicle_gateway/write_test
rm /opt/vehicle_gateway/write_test
```

数据库和故障快照不能放在只读根文件系统。

## 7. 配置 can0 loopback

```bash
ip link set can0 down
ip link set can0 type can bitrate 500000 loopback on
ip link set can0 up
ip -details link show can0
```

单独验证：

```bash
candump can0
```

另一个终端：

```bash
cansend can0 100#40063C7800000000
```

如果没有 `can0`：

```bash
dmesg | grep -i can
ls /sys/class/net
zcat /proc/config.gz | grep -E 'CONFIG_CAN|CONFIG_CAN_RAW'
```

实际硬件总线还要检查波特率、CANH/CANL、120 Ω 终端和 bus-off；loopback 不能覆盖这些问题。

## 8. 启动 Gateway

板端配置 `gateway_rk3568_full.json` 应关闭 Gateway 视频入口，避免和 Dashboard 争用摄像头。

```bash
cd /opt/vehicle_gateway

./vehicle_gateway \
  -c config/gateway_rk3568_full.json
```

检查：

```bash
ss -lntp | grep :9001
ls -l *.db
```

发送模拟数据：

```bash
python3 simulator/run_all.py \
  --interface can0 \
  --dtc-code 0x1234
```

若板端没有 `python-can`，手工：

```bash
cansend can0 100#40063C7800000000
cansend can0 101#0003000000000000
cansend can0 102#7A00410000000000
cansend can0 200#3412000000000000
```

## 9. 找到真正的 USB 摄像头节点

最初使用 `--camera-device 0`，但 `/dev/video0` 属于板载 RKISP。

```bash
v4l2-ctl --list-devices
```

实际枚举：

```text
rkisp_mainpath:
    /dev/video0 ... /dev/video6

rkisp-statistics:
    /dev/video7
    /dev/video8

USB 2.0 Camera:
    /dev/video9
    /dev/video10
```

因此 Dashboard 使用：

```text
--camera-device 9
```

检查格式：

```bash
v4l2-ctl -d /dev/video9 --list-formats-ext
```

项目最终明确使用 V4L2、MJPG、640×480、30 FPS，解决 GStreamer 管线协商和内存分配失败。

## 10. 配置 EGLFS

```bash
mkdir -p /tmp/runtime-root
chmod 700 /tmp/runtime-root

export XDG_RUNTIME_DIR=/tmp/runtime-root
export QT_QPA_PLATFORM=eglfs
export QT_QPA_EGLFS_ALWAYS_SET_MODE=1
```

横屏：

```bash
export QT_QPA_EGLFS_ROTATION=90
```

若方向相反：

```bash
export QT_QPA_EGLFS_ROTATION=270
```

启动：

```bash
./vehicle_dashboard \
  --source-type camera \
  --camera-device 9 \
  --lane-config config/lane_detection.json \
  --status-host 127.0.0.1 \
  --status-port 9001 \
  --fullscreen
```

## 11. 实际解决的四个问题

### 摄像头打不开

原因：选到了 RKISP 节点 `/dev/video0`，不是 USB 摄像头。

修正：用 `v4l2-ctl --list-devices` 定位 `/dev/video9`。

### GStreamer 无法分配内存

原因：OpenCV 自动后端的管线协商不适合当前摄像头/系统。

修正：显式 `cv::CAP_V4L2` 并请求 MJPG。

### Qt 默认竖屏

修正：

```bash
export QT_QPA_EGLFS_ROTATION=90
```

### 9001 端口占用

```bash
ss -lntp | grep :9001
```

确认是旧 Gateway 进程后结束，再启动新版本。不要看到端口占用就随意换端口，否则 Qt 和配置会不一致。

## 12. 本次上板验证结果

已验证：

- ARM64 Gateway 启动；
- SQLite 打开；
- can0 loopback 收发；
- 四 ECU 报文解析；
- DTC `0x1234` 触发告警和 FAULT；
- 故障快照生成；
- 状态服务监听 9001；
- Qt 本地连接 Gateway；
- `/dev/video9` 采集；
- EGLFS 全屏和横屏；
- Qt 本地车道检测；
- 车辆、ECU、告警和视觉结果同时显示。

未验证：

- Gateway 自身视频采集到 FusionState 的上板闭环；
- lane_status_log 的板端完整链路；
- RK3568 到 PC Qt 的远程状态；
- JPEG 编码和视频传输；
- 外部真实 CAN 总线；
- 双物理 CAN 接口转发；
- 长时间稳定性、拔插和 bus-off 恢复。

## 13. 复现后的最终检查

```bash
file vehicle_gateway vehicle_dashboard
ldd vehicle_gateway | grep "not found"
ldd vehicle_dashboard | grep "not found"
ip -details link show can0
ss -lntp | grep :9001
v4l2-ctl --list-devices
sqlite3 gateway.db "PRAGMA integrity_check;"
find fault_snapshot -maxdepth 2 -type f
```

作品演示时建议同时展示：

1. `candump can0`；
2. Gateway 状态和告警日志；
3. Qt 实时界面；
4. SQLite 查询；
5. `fault_snapshot` 中 DTC `0x1234`；
6. 本篇未完成项列表。

## 14. 系列总结

完整链路：

```text
SocketCAN
→ 有界队列
→ 协议解析
→ 信号质量
→ 车辆状态和状态机
→ 告警
→ SQLite / 路由 / 回放 / 黑匣子
→ OpenCV 车道检测
→ CAN-Video 融合
→ TCP JSON
→ Qt Dashboard
→ RK3568
```

这套项目的价值不只在模块数量，而在于每层都能说明：

- 输入和输出是什么；
- 线程和资源由谁管理；
- 失败路径怎么处理；
- 如何自动测试；
- PC 验证与硬件验证的边界在哪里。


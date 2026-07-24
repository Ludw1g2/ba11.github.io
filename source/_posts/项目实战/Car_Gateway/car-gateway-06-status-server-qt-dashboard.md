---
title: Car Gateway 实战（六）—— TCP JSON 状态服务与 Qt Dashboard
date: 2026-06-29 10:00:00
categories:
  - 项目实战
  - Car_Gateway
tags:
  - Qt
  - QTcpSocket
  - TCP
  - JSON
  - Dashboard
description: 将 Gateway 聚合状态通过换行分隔 JSON 发布给 Qt，处理客户端接入、粘包拆包、断线重连、线程隔离和本地视频显示。
---

> **系列导航：** [架构与构建](/2026/06/24/项目实战/Car_Gateway/car-gateway-01-architecture-and-build/) → [SocketCAN 与 ECU 模拟](/2026/06/25/项目实战/Car_Gateway/car-gateway-02-socketcan-queue-simulator/) → [信号解析与状态诊断](/2026/06/26/项目实战/Car_Gateway/car-gateway-03-signal-state-diagnostics/) → [存储、路由、回放与快照](/2026/06/27/项目实战/Car_Gateway/car-gateway-04-storage-routing-replay-snapshot/) → [车道检测与状态融合](/2026/06/28/项目实战/Car_Gateway/car-gateway-05-lane-detection-fusion/) → 状态服务与 Qt Dashboard（本文） → [RK3568 上板联调](/2026/06/30/项目实战/Car_Gateway/car-gateway-07-rk3568-deployment/)

## 1. 为什么 Gateway 和 UI 分进程

把 Qt 直接链接进后端主程序会产生：

- UI 崩溃导致 CAN 网关退出；
- GUI 事件循环和后端线程生命周期耦合；
- 无显示环境无法运行后端；
- PC 上位机和板端本地屏幕无法复用协议；
- 摄像头、CAN 和 Qt 依赖全部塞进一个构建目标。

项目拆成：

```text
vehicle_gateway
  ├─ CAN / SQLite / 告警
  └─ StatusServer 127.0.0.1:9001
                │ TCP NDJSON
                ▼
vehicle_dashboard
  ├─ QTcpSocket 状态客户端
  ├─ QThread VideoWorker
  └─ Qt Widgets
```

## 2. 为什么使用换行分隔 JSON

TCP 是字节流，不保留消息边界。一次 `recv()` 可能得到：

- 半条 JSON；
- 一条 JSON；
- 多条 JSON。

服务端把每条快照序列化成单行：

```text
{"sequence":1,...}\n
{"sequence":2,...}\n
```

这就是 NDJSON 风格协议。Qt 累积字节，遇到 `\n` 再解析。

## 3. StatusServer 生命周期

启动：

```cpp
socket(AF_INET, SOCK_STREAM, 0);
setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, ...);
bind(fd, 127.0.0.1:port);
listen(fd, 8);
accept_thread = std::thread(&StatusServer::acceptLoop, this);
```

当前实现明确绑定 `127.0.0.1`，这是本地 Dashboard 的安全默认值，不允许局域网 PC 直接连接。

accept 在独立线程，`publish()` 由 Gateway 主循环调用。客户端集合由 mutex 保护。

停止：

1. running=false；
2. shutdown/close listen fd，让 accept 退出；
3. join accept 线程；
4. 关闭全部客户端；
5. 清空 fd 集合。

## 4. 发布时如何处理慢客户端

`publish()` 遍历客户端并发送同一条快照：

```cpp
while (remaining > 0) {
    const ssize_t sent = send(
        fd, data, remaining, MSG_NOSIGNAL);
    ...
}
```

`MSG_NOSIGNAL` 防止客户端断开时产生 SIGPIPE 导致 Gateway 进程退出。

发送失败的 fd 从集合删除并关闭。实际生产还应设置：

- 非阻塞 socket；
- 单客户端发送队列；
- 最大积压；
- 写超时；
- 慢客户端丢弃策略。

第一版用于一个本地 Qt 客户端，保持实现简单。

## 5. 状态 JSON 里有什么

每次 publish 增加 `sequence`，携带：

```json
{
  "message_type": "dashboard_state",
  "protocol_version": 1,
  "sequence": 42,
  "timestamp_ms": 1782122111876,
  "vehicle_speed": 0,
  "engine_rpm": 800,
  "coolant_temp": 80,
  "battery_voltage": 12.2,
  "gear": "D",
  "door_status": {
    "left_front": false,
    "right_front": false,
    "valid": true
  },
  "left_turn_signal": false,
  "right_turn_signal": false,
  "ecu_online": {
    "engine": true,
    "body": true,
    "bms": true,
    "diagnosis": true
  },
  "active_alarms": [],
  "system_stats": {
    "gateway_uptime_s": 7,
    "status_clients": 1,
    "status_push_hz": 5,
    "can_rx_count": 4,
    "can_dropped_count": 0,
    "can_forwarded_count": 3,
    "lane_fps": 0,
    "alarm_active_count": 0
  }
}
```

具体字段以 `StatusServer::buildJson()` 为准。JSON 字符串需要转义引号、反斜杠、换行和制表符。

## 6. 不启动 Qt 也能验证协议

启动 Gateway：

```bash
./build/vehicle_gateway \
  -c config/gateway_ubuntu_full.json
```

使用 netcat：

```bash
nc 127.0.0.1 9001
```

或：

```bash
timeout 3 nc 127.0.0.1 9001 | head -n 5
```

校验每行 JSON：

```bash
timeout 3 nc 127.0.0.1 9001 |
python3 -c '
import json, sys
for line in sys.stdin:
    value = json.loads(line)
    print(value["sequence"], value["message_type"])
'
```

如果端口占用：

```bash
ss -lntp | grep :9001
```

先确认旧进程，再结束明确 PID，不要用模糊进程名误杀其他程序。

## 7. Qt 工程构建

```bash
cmake -S . -B build-qt \
  -DBUILD_QT_DASHBOARD=ON \
  -DCMAKE_BUILD_TYPE=Release
cmake --build build-qt \
  --target vehicle_gateway vehicle_dashboard \
  --parallel
```

Dashboard 主程序参数：

```text
--source-type camera|file
--camera-device N
--file-path PATH
--lane-config PATH
--status-host HOST
--status-port PORT
--fullscreen
```

PC 视频文件运行：

```bash
./build-qt/dashboard_qt/vehicle_dashboard \
  --source-type file \
  --file-path test_videos/solidWhiteRight.mp4 \
  --lane-config config/lane_detection.json \
  --status-host 127.0.0.1 \
  --status-port 9001
```

摄像头：

```bash
./build-qt/dashboard_qt/vehicle_dashboard \
  --source-type camera \
  --camera-device 0 \
  --lane-config config/lane_detection.json \
  --status-host 127.0.0.1 \
  --status-port 9001
```

## 8. QTcpSocket 处理粘包和半包

`readyRead()` 不代表一条完整消息。实现：

```cpp
status_buffer_.append(status_socket_->readAll());

while (true) {
    const int newline = status_buffer_.indexOf('\n');
    if (newline < 0) {
        break;
    }

    const QByteArray line =
        status_buffer_.left(newline).trimmed();
    status_buffer_.remove(0, newline + 1);

    if (!line.isEmpty()) {
        parseStatusLine(line);
    }
}
```

再用：

```cpp
QJsonParseError error;
QJsonDocument document =
    QJsonDocument::fromJson(line, &error);
```

必须检查：

- parse error；
- root 是否 object；
- 字段是否存在；
- 数值类型；
- 数组元素类型。

单条坏消息只记录错误，不清空后续完整消息。

## 9. 断线重连

QTcpSocket 信号：

```text
connected
disconnected
readyRead
errorOccurred
```

断线后：

- UI 标记 disconnected；
- 不清空最后一帧状态；
- 定时器延迟重连；
- 重连前检查 socket 状态；
- buffer 在新连接前清空，防止把旧半包拼到新连接。

不要在 `disconnected` 回调中无延迟递归连接，否则 Gateway 未启动时会形成高频重试。

## 10. 视频为什么放在 QThread

OpenCV 采集和车道检测不能在 GUI 线程执行，否则窗口拖动、重绘和网络事件都会卡顿。

```text
GUI Thread
  ├─ QTcpSocket
  ├─ widgets
  └─ receive frameReady signal

VideoWorker QThread
  ├─ VideoCapture
  ├─ LaneDetector
  └─ emit QImage + LaneStatus
```

跨线程传递图像时要确保数据拥有独立生命周期。将 `cv::Mat` 转 `QImage` 后做必要 copy，不能让 QImage 引用下一帧就被复用的 OpenCV buffer。

窗口关闭顺序：

1. 请求 VideoWorker 停止；
2. 等待线程退出；
3. 断开状态 socket；
4. 再销毁 widgets。

## 11. UI 展示内容

项目 Dashboard 同时显示：

- 实时视频和检测线；
- 速度、RPM、水温、电压；
- 档位、车门、转向灯；
- 四 ECU online；
- 车辆模式；
- active alarms；
- Gateway uptime；
- CAN RX、drop、forward；
- TCP 连接状态；
- 本地车道检测状态。

UI 不自行判断高温和 DTC；它展示 Gateway 的业务结果，避免后端和前端规则漂移。

## 12. 当前架构限制

状态服务只监听 loopback：

```text
127.0.0.1:9001
```

因此已验证：

```text
RK3568 Gateway → RK3568 本地 Qt
```

尚未验证：

```text
RK3568 Gateway → LAN → PC Qt
```

要扩展远程连接，至少需要：

- bind 地址配置化；
- 鉴权或受控网络；
- 心跳与协议版本；
- TLS 或安全隧道；
- 带宽与断线恢复测试；
- 视频独立协议。

不能简单把地址改成 `0.0.0.0` 就称为远程监控完成。

## 13. 验收清单

- netcat 能持续收到一行一个 JSON；
- sequence 单调增加；
- 200 ms 发布约 5 Hz；
- 多条消息和半条消息能正确解析；
- Gateway 退出后 Qt 显示 disconnected；
- Gateway 重启后 Qt 自动恢复；
- 视频线程停止不阻塞 UI；
- DTC active/recovered 在 UI 同步变化；
- CAN drop/forward 与 Gateway 日志一致；
- Qt 不重复实现告警规则。

下一篇把完整系统部署到 RK3568：交叉编译、动态库检查、can0 loopback、USB 摄像头枚举、EGLFS 全屏和真实问题排查。

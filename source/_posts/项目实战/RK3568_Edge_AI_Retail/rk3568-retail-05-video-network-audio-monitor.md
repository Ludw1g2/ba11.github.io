---
title: RK3568 边缘 AI 无人零售系统（五）—— 视频编码、设备通信、音频提示与运行监控设计
date: 2026-08-08 10:00:00
categories:
  - 项目实战
  - RK3568_Edge_AI_Retail
tags:
  - RK3568
  - H264
  - TCP
  - ALSA
  - 运行监控
description: 基于当前工程的 video/network/audio/monitor 接口占位，整理无人零售终端远程预览、设备心跳、命令下发、语音提示和运行状态统计的工程设计。
cover: /img/covers/articles/rk3568-retail-05-video-network-audio-monitor.png
top_img: /img/covers/articles/rk3568-retail-05-video-network-audio-monitor.png
---

> **系列导航：** [架构与构建](/2026/08/04/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-01-architecture-build/) → [V4L2 摄像头与 Qt 终端预览](/2026/08/05/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-02-camera-qt-preview/) → [YOLO 到 RKNN 的模型部署](/2026/08/06/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-03-yolo-rknn-npu/) → [交易、配置与本地数据边界](/2026/08/07/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-04-trade-config-database/) → 视频、网络、音频与运行监控（本文） → [RK3568 交叉编译、部署与板端排障](/2026/08/09/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-06-rk3568-deploy-debug/)

## 1. 当前边界

当前仓库中这些模块仍主要是接口或类型占位：

- `src/video/video_encoder.hpp/.cpp`
- `src/network/device_client.hpp/.cpp`
- `src/audio/audio_player.hpp/.cpp`
- `src/monitor/runtime_monitor.hpp/.cpp`

但它们已经出现在 CMake 模块目标和配置文件中，说明工程边界已经预留好。本文按“后续应如何实现”整理设计，不把占位代码说成已完成。

## 2. 为什么这些模块必须解耦

无人零售终端有三类实时性：

| 类型 | 示例 | 策略 |
|---|---|---|
| 强实时显示 | 摄像头预览、触摸反馈 | 保最新，允许丢旧帧 |
| 业务可靠 | 交易、支付、数据库 | 不丢，失败可重试 |
| 后台通信 | 心跳、日志、视频流 | 断网可重连，视频可降级 |

如果把视频编码、网络发送、音频播放都写在摄像头线程或 UI 线程里，任何一个阻塞都会拖垮整个终端。合理的数据流应是：

```text
CameraCapture
    ├─ UI subscription: latest frame only
    ├─ AI subscription: latest frame with skip count
    └─ Video subscription: bounded queue for encoder

TradeEngine
    ├─ DatabaseStore: durable records
    ├─ AudioPlayer: async prompts
    └─ DeviceClient: event upload

RuntimeMonitor
    └─ collect module status and counters
```

## 3. 视频编码接口

当前接口：

```cpp
class VideoEncoder {
public:
    bool initialize(const VideoEncoderConfig& config);
    void shutdown();
    bool encode(const camera::VideoFrame& frame, EncodedPacket& packet);
};
```

配置类型应该对应 `config/device.json` 中的 video 节点：

```json
{
  "video": {
    "width": 1280,
    "height": 720,
    "fps": 25,
    "bitrate_bps": 2500000,
    "gop": 50,
    "queue_capacity": 3
  }
}
```

建议 H.264 编码器输出：

```text
EncodedPacket
    codec = H264
    is_key_frame
    pts_ms
    dts_ms
    sequence
    data
```

## 4. RK3568 上的编码选择

RK3568 应优先用硬件编码：

| 方案 | 优点 | 注意点 |
|---|---|---|
| Rockchip MPP | 板端硬件能力直接，性能好 | API 接入复杂 |
| GStreamer | 管线清晰，调试方便 | 依赖镜像插件 |
| OpenCV VideoWriter | PC 测试方便 | 不适合最终低功耗板端 |

项目已经有 `ENABLE_MPP` 开关，说明后续目标是 MPP 或板端硬件编码。合理策略是：

```text
PC:
  fake encoder or software encoder for protocol测试

RK3568:
  ENABLE_MPP=ON
  MPP H.264 encoder
  bitrate / gop / fps 从配置读取
```

## 5. 视频帧队列策略

视频流和本地 UI 一样，不能无限排队。网络慢的时候，远程预览宁愿降低帧率，也不要延迟越来越大。

建议策略：

```text
VideoEncoder queue_capacity = 3
队列满:
  如果新帧不是关键业务帧，丢旧帧
  编码器尽量拿最新帧
关键帧:
  按 GOP 产生
  网络重连后优先发关键帧
```

视频包发送可以允许丢弃，但控制命令和交易事件不可以。

## 6. 设备通信接口

当前接口：

```cpp
class DeviceClient {
public:
    bool configure(const ServerConfig& config);
    bool start();
    void stop();
    bool sendFrame(const ProtocolFrame& frame);
};
```

配置：

```json
{
  "network": {
    "host": "127.0.0.1",
    "port": 9000,
    "heartbeat_interval_ms": 3000,
    "reconnect_interval_ms": 5000,
    "auth_token": ""
  }
}
```

这里的 `sendFrame` 不是摄像头 frame，而是协议帧。建议协议分层：

```text
DeviceClient
    │
    ├─ Control channel: heartbeat/event/command
    └─ Video channel: H.264 packet stream
```

初版也可以先都走 TCP，但类型要区分。

## 7. 粘包拆包

TCP 是字节流，不是消息队列。协议帧必须带长度：

```text
magic     4 bytes
version   1 byte
type      1 byte
flags     2 bytes
seq       8 bytes
length    4 bytes
payload   N bytes
crc       optional
```

接收端状态机：

```text
read header
    │
validate magic/version/length
    │
read payload until length bytes
    │
dispatch by type
```

不能假设一次 `recv()` 就拿到完整 JSON，也不能假设一个 `recv()` 里只有一条消息。

## 8. 心跳和重连

设备长连接至少要有：

| 机制 | 用途 |
|---|---|
| 心跳 | 告诉后台设备在线 |
| ack | 确认关键事件已接收 |
| 重连 | 网络断开后自动恢复 |
| 本地队列 | 离线期间缓存交易事件 |
| 限速 | 防止日志/视频挤爆控制通道 |

心跳 payload 可以包含：

```json
{
  "device_id": "rk3568-retail-demo",
  "uptime_ms": 123456,
  "camera_state": "running",
  "ai_fps": 18.6,
  "ai_p95_ms": 62.4,
  "unsynced_transactions": 3,
  "temperature_c": 55.0
}
```

控制命令可以包含：

- 更新配置；
- 拉取日志；
- 重启模块；
- 切换模型版本；
- 查询交易；
- 修改商品目录。

## 9. 音频提示接口

当前接口：

```cpp
class AudioPlayer {
public:
    bool configure(const AudioConfig& config);
    bool start();
    void stop();
    bool playPrompt(const std::string& prompt_id);
};
```

配置：

```json
{
  "audio": {
    "device_name": "default",
    "volume_percent": 80
  }
}
```

音频提示不应该阻塞交易线程。建议实现：

```text
TradeEngine emits prompt_id
    │
AudioPlayer queue
    │
audio worker thread
    │
ALSA playback
```

常见 prompt：

| prompt_id | 场景 |
|---|---|
| `welcome` | 终端空闲检测到用户 |
| `item_added` | 商品加入购物车 |
| `please_confirm` | 等待确认 |
| `payment_success` | 支付成功 |
| `payment_failed` | 支付失败 |
| `network_offline` | 网络离线 |

队列策略和交易不同：音频可以合并或丢弃过期提示。比如 `item_added` 连续触发时，不应该排队播放十次。

## 10. 运行监控

`monitor` 模块的价值是把“程序还活着”变成可观察指标。建议监控：

```text
camera.frame_count
camera.drop_count
camera.timeout_count
camera.reconnect_count

ai.processed_frame_count
ai.skipped_frame_count
ai.error_count
ai.fps
ai.p95_latency_ms

video.encoded_frame_count
video.drop_count
video.bitrate

network.connected
network.reconnect_count
network.tx_bytes
network.rx_bytes

trade.transaction_count
trade.failed_count
trade.unsynced_count

database.write_error_count
audio.prompt_count
```

输出位置可以有三种：

- 本地日志；
- Qt 状态页；
- TCP 心跳 payload。

## 11. 日志和隐私边界

无人零售终端会处理商品、交易和摄像头数据。日志应避免：

- 打印完整 auth token；
- 打印用户敏感支付信息；
- 长期保存原始视频；
- 把交易失败原因写得过于含糊。

当前配置测试已经检查诊断不泄漏 `auth_token`。后续网络模块也应该延续这个习惯：

```text
log: auth_token configured=true
不要 log: auth_token=xxxx
```

## 12. 后台系统边界

计划书中后台推荐：

- FastAPI；
- SQLite/MySQL；
- Vue 3 + Element Plus；
- H.264 转 WebSocket/MSE/HLS/RTSP；
- 设备管理、视频预览、交易查询、配置下发、日志告警。

当前仓库未包含后台代码，因此项目文章中应写为“规划中的后台”或“后续扩展”，不能写成已经实现。

一版可演示后台可以先只做：

```text
设备在线列表
最近心跳
交易记录查询
最近检测事件
视频预览占位或低频 JPEG
```

等终端稳定后，再做完整 H.264 低延迟预览。

## 13. 推荐实现顺序

这些模块不要同时开工，建议顺序：

1. `RuntimeMonitor`：先把现有 camera/AI/UI 指标统一起来；
2. `DatabaseStore`：先保证交易本地可保存；
3. `TradeEngine`：用 fake AI result 跑通交易；
4. `AudioPlayer`：异步播放提示音；
5. `DeviceClient`：心跳和交易事件上报；
6. `VideoEncoder`：本地 H.264 编码；
7. 视频流发送和后台预览。

原因很简单：先做可靠数据，再做可视化远程预览。否则视频流看起来很酷，但交易结果不可追溯，项目会显得虚。

## 14. 当前阶段总结

当前 video/network/audio/monitor 模块还没有完成业务实现，但工程已经把它们作为独立库目标纳入 CMake，并在配置文件中预留了参数。

后续接入时要坚持：

```text
视频帧可以丢旧；
交易事件不能丢；
音频提示异步播放；
网络断开不影响本地交易；
运行状态必须可见。
```

这样无人零售终端才不是“摄像头 + 模型”的拼接，而是一个能长期运行、能排障、能恢复、能解释自己状态的边缘设备。

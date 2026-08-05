---
title: RK3568 边缘 AI 无人零售系统（二）—— V4L2 摄像头采集与 Qt 终端预览
date: 2026-08-05 10:00:00
categories:
  - 项目实战
  - RK3568_Edge_AI_Retail
tags:
  - RK3568
  - V4L2
  - Qt
  - OpenCV
  - 摄像头
description: 记录 RK3568 无人零售终端中 V4L2 摄像头打开、格式协商、MMAP buffer、poll 停止唤醒、有界订阅队列，以及 Qt Widgets 预览界面的实现边界。
cover: /img/covers/articles/rk3568-retail-02-camera-qt-preview.png
top_img: /img/covers/articles/rk3568-retail-02-camera-qt-preview.png
---

> **系列导航：** [架构与构建](/2026/08/04/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-01-architecture-build/) → V4L2 摄像头与 Qt 终端预览（本文） → [YOLO 到 RKNN 的模型部署](/2026/08/06/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-03-yolo-rknn-npu/) → [交易、配置与本地数据边界](/2026/08/07/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-04-trade-config-database/) → [视频、网络、音频与运行监控](/2026/08/08/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-05-video-network-audio-monitor/) → [RK3568 交叉编译、部署与板端排障](/2026/08/09/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-06-rk3568-deploy-debug/)

## 1. 本篇范围

无人零售终端最先要可靠跑起来的是摄像头和界面。当前工程里，这条链路已经不是占位，而是实现了：

- V4L2 摄像头打开；
- `device_node=auto` 自动扫描 `/sys/class/video4linux`；
- capture + streaming 能力检查；
- MJPG/YUYV 格式协商；
- MMAP buffer 申请、映射、入队、出队；
- `poll()` 等帧和 stop 唤醒；
- 采集线程；
- 多消费者订阅；
- 队列满时丢旧帧；
- Qt Widgets 界面；
- MJPEG/YUYV 到 `QImage` 的转换；
- AI 检测框叠加绘制。

还要说明边界：

- 当前 UI 中的商品页和订单页是静态展示/占位；
- 摄像头预览可以没有 RKNN 模型独立运行；
- AI 检测结果显示依赖 `LatestAIResultCache`，不是交易状态机；
- 当前重点是“实时预览链路”和“模块退出可靠性”。

## 2. 为什么不用 cv::VideoCapture 一把梭

PC 原型用 `cv::VideoCapture` 很快，但 RK3568 上做长期运行终端时，直接面对 V4L2 更稳：

| 维度 | `cv::VideoCapture` | 当前 V4L2 实现 |
|---|---|---|
| 设备能力检查 | OpenCV 内部处理，错误不够具体 | 明确检查 capture + streaming |
| buffer 管理 | 不透明 | MMAP buffer 可控 |
| 停止唤醒 | 依赖 OpenCV 行为 | 自己用 pipe 唤醒 `poll()` |
| 自动选摄像头 | 需要额外逻辑 | 已扫描 `/sys/class/video4linux` |
| 格式协商 | 容易被驱动默认值影响 | `S_FMT` 后再 `G_FMT` 复核 |
| 板端排障 | 日志粒度有限 | 每个 ioctl 失败都有 errno |

项目里仍然使用 OpenCV，但主要用于 UI 解码和颜色转换：

- MJPEG：`cv::imdecode()`；
- YUYV：`cv::cvtColor(..., cv::COLOR_YUV2BGR_YUYV)`。

采集底层则由 V4L2 控制。

## 3. 摄像头配置

配置来自 `config/device.json`：

```json
{
  "camera": {
    "source_type": "v4l2",
    "device_node": "auto",
    "width": 1280,
    "height": 720,
    "fps": 25,
    "pixel_format": "MJPG",
    "buffer_count": 4,
    "queue_capacity": 1,
    "poll_timeout_ms": 2000,
    "max_consecutive_timeouts": 5,
    "reconnect_count": 10,
    "reconnect_interval_ms": 2000
  }
}
```

几个参数的含义：

| 参数 | 作用 |
|---|---|
| `device_node=auto` | 自动选第一个合适的视频采集节点 |
| `pixel_format=MJPG` | USB 摄像头常见格式，带宽压力小 |
| `buffer_count=4` | V4L2 MMAP 缓冲区数量 |
| `queue_capacity=1` | UI 只保留最新帧 |
| `poll_timeout_ms=2000` | 等帧超时时间 |
| `reconnect_count=10` | 采集错误后的重试次数 |

这里把 UI 队列设为 1 是有意的。实时预览宁可丢旧帧，也不能把旧画面排队慢慢显示。

## 4. 自动摄像头选择

自动选择流程：

```text
/sys/class/video4linux
    │
    ├─ 遍历 video*
    │
    ├─ 拼出 /dev/videoX
    │
    ├─ 读取 name
    │
    ├─ VIDIOC_QUERYCAP
    │
    ├─ 必须支持 VIDEO_CAPTURE + STREAMING
    │
    └─ USB / camera / uvc 名称优先，video 编号小的优先
```

判断一个节点是否是可用采集设备，不只是看 `/dev/video0` 存不存在，而是打开后检查：

```cpp
return ok &&
       (caps & V4L2_CAP_VIDEO_CAPTURE) != 0 &&
       (caps & V4L2_CAP_STREAMING) != 0;
```

这一步能过滤掉一些 metadata 节点或非采集节点。RK3568 板端接多个 camera/media 节点时，这个细节很有用。

## 5. V4L2 打开流程

`V4l2FrameSource::open()` 的步骤很清楚：

```text
resolve auto device
    │
open(device, O_RDWR | O_NONBLOCK | O_CLOEXEC)
    │
validateCapabilities()
    │
setFormatAndFrameRate()
    │
requestAndMapBuffers()
    │
queueAllBuffers()
    │
streamOn()
```

格式协商时先设置期望值：

```cpp
fmt.fmt.pix.width = config_.width;
fmt.fmt.pix.height = config_.height;
fmt.fmt.pix.pixelformat = fourccFromString(config_.pixel_format);
fmt.fmt.pix.field = V4L2_FIELD_ANY;
VIDIOC_S_FMT
```

然后再读取实际值：

```cpp
VIDIOC_G_FMT
width_ = pix.width;
height_ = pix.height;
pixel_format_ = fourccToString(pix.pixelformat);
```

这是因为摄像头驱动不一定接受请求的分辨率或格式，`S_FMT` 后必须以 `G_FMT` 为准。

当前只允许两种格式：

- `V4L2_PIX_FMT_YUYV`
- `V4L2_PIX_FMT_MJPEG`

如果协商出其它格式，直接报错，避免 UI 层拿到无法转换的数据。

## 6. MMAP buffer 管理

V4L2 streaming 模式下，工程使用 MMAP：

```text
VIDIOC_REQBUFS
    │
VIDIOC_QUERYBUF per index
    │
mmap()
    │
VIDIOC_QBUF all buffers
    │
VIDIOC_STREAMON
```

采集一帧：

```text
poll(fd)
    │
VIDIOC_DQBUF
    │
copy bytes_used into shared frame buffer
    │
publish to subscribers
    │
VIDIOC_QBUF
```

`DQBUF` 拿到的是驱动内部 buffer，不能直接长期交给 UI 或 AI 线程持有。因此发布到订阅者时要复制出当前帧数据，并用 `shared_ptr<uint8_t[]>` 管理生命周期。这样多个消费者可以共享同一帧，不需要每个消费者再深拷贝一份。

单元测试里专门检查了这一点：

```cpp
expect(first.data.get() == first_copy.data.get(),
       "frame buffer was deep-copied per consumer")
```

这说明两个消费者看到的是同一个已脱离 V4L2 buffer 的帧对象。

## 7. poll 停止唤醒

摄像头线程最常见的问题是：主线程请求退出，但采集线程阻塞在 `poll()` 或读帧里，导致程序关不干净。

当前实现创建了一个 wake pipe：

```text
wake_pipe_read_
wake_pipe_write_
```

`poll()` 同时等待两个 fd：

```text
fds[0] = camera fd
fds[1] = wake pipe read fd
```

停止时写 pipe，采集线程从 `poll()` 醒来，返回 `kStopped`。这样即使摄像头长时间没有帧，`stop()` 也不会等到 `poll_timeout_ms` 才结束。

单元测试覆盖了这个行为：

```cpp
capture.stop();
capture.join();
expect(stop_elapsed < 500ms, "stop did not wake blocking capture promptly");
```

这个测试很实用，因为嵌入式设备上频繁启动/退出 UI 时，如果线程不能及时退出，会造成摄像头设备占用、下次打开失败。

## 8. 有界订阅队列

`CameraCapture` 支持多个消费者：

```cpp
std::shared_ptr<FrameSubscription> subscribe(std::size_t queue_capacity = 0);
```

当前使用场景：

```text
TerminalView subscription capacity = 1
AI worker subscription capacity = ai.queue_capacity
```

每个订阅者内部是一个 `deque<VideoFrame>`，容量满时不无限增长。实时系统里，帧队列的策略通常是：

| 数据类型 | 策略 |
|---|---|
| 摄像头预览帧 | 可丢旧帧，只保留最新 |
| AI 推理帧 | 可跳帧，统计 skipped_frame_count |
| 交易事件 | 不可丢，需要持久化或重试 |
| 支付结果 | 不可丢，需要状态机确认 |

当前摄像头模块处理的是前两类，所以它的目标是“不积压、不拖慢、不爆内存”。

## 9. 假摄像头源

为了在没有摄像头的 PC 上跑测试，项目提供了 `FakeFrameSource`。

假源特点：

- 输出 YUYV 格式；
- 按配置的 width/height/fps 生成帧；
- 可设置 `fake_frame_limit`；
- 支持 stop wake-up；
- 用于单元测试而不是最终业务。

测试覆盖：

1. 两个消费者能收到同一帧；
2. `frame_id` 和 timestamp 单调递增；
3. 无消费者时不积压；
4. 缺失 V4L2 设备时进入 error 状态；
5. stop 能及时唤醒。

这让摄像头模块在没有真实 USB 摄像头、没有 RK3568 板子的 PC 上也能验证基本并发行为。

## 10. Qt 终端预览模块

Qt 终端由 `TerminalPreviewModule` 装配：

```text
TerminalPreviewModule.start()
    │
    ├─ create LatestAIResultCache
    ├─ capture.open(camera_config)
    ├─ subscription_ = capture.subscribe(1)
    ├─ ai_subscription_ = capture.subscribe(ai.queue_capacity)
    ├─ view.initialize(...)
    ├─ startAiWorker(...)
    └─ capture.start()
```

停止顺序：

```text
view.shutdown()
stopAiWorker()
capture.stop()
capture.join()
release subscriptions
```

这个顺序是有讲究的：UI 先停止转换帧，AI 线程关闭订阅队列，再停止底层摄像头，最后释放共享对象。

## 11. 图像转换

Qt 显示前要把 `VideoFrame` 转成 `QImage`：

```text
YUYV/YUY2
    │
cv::Mat CV_8UC2
    │
cv::cvtColor(..., COLOR_YUV2BGR_YUYV)
    │
QImage::Format_BGR888
    │
copy()

MJPG/MJPEG
    │
cv::imdecode()
    │
QImage::Format_BGR888
    │
copy()
```

这里有一个小细节：`QImage view(bgr.data, ...)` 只是引用 `cv::Mat` 的内存，函数返回后 `cv::Mat` 会释放，所以必须 `copy()`：

```cpp
QImage view(bgr.data, bgr.cols, bgr.rows,
            static_cast<int>(bgr.step),
            QImage::Format_BGR888);
return view.copy();
```

这个 copy 是必要的，不是多余开销。否则 UI 后续绘制时可能访问已经失效的图像内存。

## 12. 检测框绘制

预览控件不是简单铺满图片，而是保持比例：

```text
frame_.size().scaled(widget.size(), Qt::KeepAspectRatio)
```

检测框坐标来自原始图像尺寸，需要按实际绘制区域缩放：

```cpp
scale_x = target.width() / frame_.width();
scale_y = target.height() / frame_.height();
```

然后将检测框和标签限制在图像区域内：

```cpp
box = box.intersected(target);
label_rect = label_rect.intersected(target);
```

这避免了窗口尺寸变化、全屏旋转或宽高比不一致时，框和标签跑到图像外面。

## 13. UI 页面

当前 Qt Widgets 界面包含：

- 摄像头预览页；
- 商品静态卡片页；
- 订单/购物车占位页；
- 设备状态页。

状态指标包括：

- 摄像头状态；
- 分辨率；
- 采集 FPS；
- 显示 FPS；
- AI FPS；
- AI 推理 P95；
- 丢帧数；
- 错误信息；
- 当前时间。

摄像头不可用时，不让程序直接崩溃，而是在预览区显示故障占位：

```text
Camera unavailable
Waiting for a valid frame / error detail
```

这对现场演示很重要。摄像头没插、节点不对、格式不支持，都应该变成可见状态，而不是黑屏退出。

## 14. PC Qt 冒烟

PC 安装 Qt 5 Widgets 和 OpenCV 后可构建：

```bash
ENABLE_QT=ON scripts/build_pc.sh
```

运行：

```bash
APP_ARGS="--config config/device.json" \
scripts/run_terminal.sh pc --platform wayland --fullscreen
```

没有摄像头时，期望不是“程序成功预览”，而是：

- 窗口能启动；
- 页面能切换；
- 摄像头状态进入故障；
- 错误信息可见；
- 程序能正常退出并释放线程。

这就是冒烟测试和功能验收的区别。

## 15. 板端运行要点

RK3568 上 Qt 显示通常有三种模式：

| 模式 | 场景 |
|---|---|
| `eglfs` | 独占显示，适合 DSI/HDMI 直连屏 |
| `wayland` | 保留系统 compositor |
| `linuxfb` | 兜底 framebuffer 显示 |

推荐启动：

```bash
scripts/run_terminal.sh rk3568 \
  --platform eglfs \
  --output dsi \
  --fullscreen \
  --stop-system-ui
```

如果触屏需要指定：

```bash
scripts/run_terminal.sh rk3568 \
  --platform eglfs \
  --output dsi \
  --fullscreen \
  --stop-system-ui \
  --touch /dev/input/event2 \
  --screen-rotate 90 \
  --touch-rotate 90 \
  --touch-plugin evdevtouch \
  --touch-debug
```

曾经遇到过 eglfs 程序闪现后被原 launcher 覆盖的问题，所以脚本提供了 `--stop-system-ui`，会尝试停止 weston、launcher、surfaceflinger 等常见 UI 进程。

## 16. 当前链路总结

这条摄像头和 UI 链路已经具备一个边缘终端应有的基本形态：

```text
V4L2 camera
    │
MMAP + poll
    │
CameraCapture thread
    │
bounded subscriptions
    ├─ Qt frame converter
    └─ AI worker
        │
LatestAIResultCache
    │
Qt preview paintEvent
```

后续真正接入商品识别、购物车和后台通信时，这条链路不需要推倒重写，只需要让 AI result 和 trade transaction 从“显示数据”变成“业务事件”。

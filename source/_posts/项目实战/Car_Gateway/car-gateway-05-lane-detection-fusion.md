---
title: Car Gateway 实战（五）—— OpenCV 车道线检测与 CAN-Video 状态融合
date: 2026-06-28 10:00:00
categories:
  - 项目实战
  - Car_Gateway
tags:
  - OpenCV
  - V4L2
  - 车道线检测
  - 多源融合
  - LDW
description: 实现摄像头与视频文件输入、传统 OpenCV 车道线检测、偏移和丢线判断，并结合车速与转向灯形成可解释的融合告警。
---

> **系列导航：** [架构与构建](/2026/06/24/项目实战/Car_Gateway/car-gateway-01-architecture-and-build/) → [SocketCAN 与 ECU 模拟](/2026/06/25/项目实战/Car_Gateway/car-gateway-02-socketcan-queue-simulator/) → [信号解析与状态诊断](/2026/06/26/项目实战/Car_Gateway/car-gateway-03-signal-state-diagnostics/) → [存储、路由、回放与快照](/2026/06/27/项目实战/Car_Gateway/car-gateway-04-storage-routing-replay-snapshot/) → 车道检测与状态融合（本文） → [状态服务与 Qt Dashboard](/2026/06/29/项目实战/Car_Gateway/car-gateway-06-status-server-qt-dashboard/) → [RK3568 上板联调](/2026/06/30/项目实战/Car_Gateway/car-gateway-07-rk3568-deployment/)

## 1. 为什么选择传统视觉算法

项目目标是 RK3568 上可解释、低依赖的轻量演示，不追求复杂道路的量产级感知。因此第一版选择：

```text
resize
→ gray
→ GaussianBlur
→ Canny
→ ROI mask
→ HoughLinesP
→ 斜率筛选
→ 左右线拟合
→ 中心偏移
```

优势：

- CPU 可运行；
- 每个阈值可解释；
- 不需要模型文件；
- 适合验证视频采集、状态融合和 Qt 展示链路。

限制：

- 弯道、阴影、磨损车道线和夜间效果有限；
- 像素偏移不等于真实世界距离；
- ROI 与摄像头安装角度强相关。

## 2. 条件构建

```bash
sudo apt install -y libopencv-dev v4l-utils

cmake -S . -B build-video \
  -DBUILD_LANE_DETECTOR_TEST=ON \
  -DBUILD_VIDEO_CAPTURE_TEST=ON
cmake --build build-video --parallel
```

如果 CMake 输出：

```text
OpenCV core/imgproc/videoio was not found
```

CAN 后端仍会构建，但不会有 `video_capture`、`lane_detector` 和视频测试。不要把“整体编译成功”误认为视觉模块已参与构建。

## 3. 视频输入模块

配置：

```cpp
struct VideoCaptureConfig {
    VideoSourceType source_type;
    int camera_device;
    std::string file_path;
    int width;
    int height;
    double fps;
};
```

输出：

```cpp
struct VideoFrame {
    cv::Mat frame;
    std::uint64_t timestamp_ms;
    std::uint64_t frame_index;
};
```

采集线程只读帧，不做车道检测。回调获得完整 `VideoFrame`。

## 4. 摄像头必须明确使用 V4L2

项目在 RK3568 联调时遇到 OpenCV 自动选择 GStreamer 后：

```text
Failed to allocate required memory
unable to start pipeline
```

改为：

```cpp
capture.open(camera_device, cv::CAP_V4L2);
capture.set(
    cv::CAP_PROP_FOURCC,
    cv::VideoWriter::fourcc('M', 'J', 'P', 'G'));
capture.set(cv::CAP_PROP_FRAME_WIDTH, 640);
capture.set(cv::CAP_PROP_FRAME_HEIGHT, 480);
capture.set(cv::CAP_PROP_FPS, 30);
```

启动后打印实际 FOURCC、分辨率和 FPS。摄像头不一定接受请求值，必须读取实际值验证。

查看设备：

```bash
v4l2-ctl --list-devices
v4l2-ctl -d /dev/video9 --list-formats-ext
```

## 5. 文件输入要按 FPS 节流

视频文件解码可能远快于实时速度。如果直接 while-read：

- CPU 被打满；
- UI 几秒播放完整段视频；
- CAN 与视频时间无法观察。

项目使用 `wait_until(next_frame_time)` 按 FPS 节流，并用 condition variable 让 stop 提前唤醒。

测试视频：

```text
test_videos/solidWhiteRight.mp4
test_videos/solidYellowLeft.mp4
```

## 6. 车道配置

```json
{
  "resize_width": 640,
  "resize_height": 480,
  "canny_low": 50,
  "canny_high": 150,
  "hough_threshold": 40,
  "min_line_length": 40,
  "max_line_gap": 80,
  "min_slope_abs": 0.5,
  "max_slope_abs": 2.5,
  "offset_warning_px": 80,
  "lane_lost_frame_threshold": 10,
  "roi": {
    "left_bottom": [80, 480],
    "right_bottom": [560, 480],
    "left_top": [260, 280],
    "right_top": [380, 280]
  }
}
```

配置加载后必须校验：

- width/height > 0；
- Canny low < high；
- ROI 点在图像范围；
- slope 范围合理；
- lost threshold > 0。

## 7. 逐帧算法

预处理：

```cpp
cv::resize(input, resized, cv::Size(640, 480));
cv::cvtColor(resized, gray, cv::COLOR_BGR2GRAY);
cv::GaussianBlur(gray, blurred, cv::Size(5, 5), 0);
cv::Canny(blurred, edges, 50, 150);
```

ROI：

```cpp
cv::Mat mask = cv::Mat::zeros(edges.size(), edges.type());
cv::fillPoly(mask, polygons, cv::Scalar(255));
cv::bitwise_and(edges, mask, roi_edges);
```

线段：

```cpp
cv::HoughLinesP(
    roi_edges, lines,
    1.0, CV_PI / 180.0,
    40, 40, 80);
```

分类：

```text
slope < 0 且 midpoint_x < image_center → left
slope > 0 且 midpoint_x > image_center → right
```

过滤接近水平或过陡线段：

```text
0.5 <= abs(slope) <= 2.5
```

左右线都有效且底部宽度在图像宽度的 25%～95% 时，才认为完整车道有效。

## 8. 偏移方向和丢线去抖

```cpp
lane_center_x = (left_bottom_x + right_bottom_x) / 2.0;
vehicle_center_x = (width - 1) / 2.0;
center_offset_px = vehicle_center_x - lane_center_x;
```

偏移绝对值大于 80 像素：

```cpp
departure_warning = std::abs(center_offset_px) > 80;
```

单帧未检测到不能立即宣布丢线。项目连续 10 帧失败后：

```cpp
lane_lost = consecutive_lost_frames >= 10;
```

重新检测成功后计数清零。

## 9. 输出 LaneStatus

```cpp
struct LaneStatus {
    bool lane_detected;
    bool left_lane_detected;
    bool right_lane_detected;
    double lane_center_x;
    double vehicle_center_x;
    double center_offset_px;
    bool lane_lost;
    bool departure_warning;
    std::uint64_t timestamp_ms;
};
```

状态和绘制后的 `cv::Mat` 分开输出。业务层使用结构化状态，Qt 使用叠加线后的画面。

## 10. CAN-Video 融合

仅凭视觉偏移不能判断驾驶行为：

- 低速停车时不应告警；
- 正常变道打了转向灯应抑制；
- CAN 数据源离线时融合不可信。

融合输入：

```text
VehicleState + LaneStatus
```

第一版策略：

```text
车道偏移
AND 车速达到阈值
AND 左右转向灯均未开启
→ lane_departure_active
```

丢线：

```text
lane_lost
AND 车辆处于有效行驶状态
→ lane_lost_active
```

输出 `FusionState` 携带：

- 车辆快照；
- 车道状态；
- 融合有效性；
- departure/lost 状态；
- alarm flags；
- 时间戳。

## 11. 验证

自测：

```bash
./build-video/lane_detector_test \
  --self-test \
  --config config/lane_detection.json
```

视频：

```bash
./build-video/lane_detector_test \
  --input test_videos/solidWhiteRight.mp4 \
  --config config/lane_detection.json
```

摄像头：

```bash
./build-video/video_capture_test \
  --source camera \
  --device 0
```

融合单测：

```bash
ctest --test-dir build-video \
  -R "lane_detector_test|fusion_state_manager_test" \
  --output-on-failure
```

重点验证：

- 空帧和错误格式拒绝；
- 配置非法拒绝；
- 左右线分类；
- offset 正负方向；
- 连续 10 帧丢线；
- 转向灯抑制；
- 快照拷贝不暴露内部状态。

## 12. 当前真实边界

2026-06-22 上板时，摄像头由 Qt Dashboard 独占并在 Qt 进程内运行车道检测。Gateway 配置的：

```json
"video": {"enable": false},
"lane_detection": {"enable": false}
```

因此已验证的是：

```text
Gateway CAN 状态链路
+
Qt 本地摄像头和车道检测
同时运行
```

尚不能声称 Gateway 内部的“摄像头 → LaneDetector → FusionStateManager → SQLite”已上板闭环。这一限制会在最终上板篇继续说明。

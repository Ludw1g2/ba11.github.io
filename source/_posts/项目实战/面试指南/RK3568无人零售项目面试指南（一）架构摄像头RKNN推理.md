---
title: RK3568 无人零售项目面试指南（一）—— 架构、摄像头与 RKNN 推理
date: 2026-01-06 09:00:00
categories:
  - 项目实战
  - 面试指南
tags:
  - RK3568
  - 边缘AI
  - RKNN
  - V4L2
  - Qt
  - 面试
description: 基于 RK3568 边缘 AI 无人零售项目整理面试问答，重点覆盖项目介绍、模块分层、InferenceEngine、AI 独立线程、V4L2 摄像头采集、RKNN 模型加载、letterbox 预处理和 YOLO 后处理。
hide: true
index: false
sitemap: false
robots: noindex
cover: false
top_img: false
---

> 这篇文章用于 RK3568 边缘 AI 无人零售项目的面试复习。重点不是把项目吹大，而是让回答听起来像真正接过摄像头、调过 RKNN、上过板、排过错。

## 1. 项目一句话怎么介绍

面试开头可以这样说：

```text
我做的是一个基于 RK3568 的边缘 AI 无人零售终端，使用 C++17、CMake、Qt5、OpenCV、V4L2 和 RKNN Runtime，实现摄像头实时采集、NPU 商品检测、检测稳定、购物车状态机、本地配置和板端部署。
```

如果面试官让你展开：

```text
我不是只调了一个 RKNN demo，而是把模型推理接进了完整嵌入式终端应用里。摄像头线程负责采集最新画面，AI 线程异步取最新帧做 RKNN 推理，Qt 界面显示画面和检测框，检测稳定器过滤抖动和误检，确认后的商品事件再进入购物车状态机。
```

这段回答有三个关键词：

- **端侧 AI**：不是云端识别，推理在 RK3568 NPU 上跑。
- **实时链路**：摄像头、AI、UI 节奏不同，需要线程和队列隔离。
- **业务闭环**：检测结果不是终点，要进入商品目录、购物车和交易状态。

## 2. 项目运行环境怎么讲

推荐回答：

```text
目标硬件是 RK3568，系统是 Buildroot/Linux 环境，程序是 C++17/CMake 工程。摄像头走 V4L2，图像处理用 OpenCV，界面用 Qt5，AI 推理用 RKNN Runtime，电脑端交叉编译成 aarch64 程序，再通过 ADB 部署到板子。
```

可以补充这些检查命令：

```bash
scripts/build_rk3568.sh
file build-rk3568/edge_retail_terminal
readelf -d build-rk3568/edge_retail_terminal
```

预期重点：

```text
file 应该显示 ARM aarch64；
readelf 能看到 librknnrt.so、Qt5、OpenCV 等动态库依赖。
```

## 3. 你负责哪部分

推荐回答：

```text
我主要做端侧应用工程化：搭 C++ 模块结构，接入 V4L2 摄像头采集，封装 RKNN 推理后端，把 AI 结果接入检测稳定器和购物车状态机，同时做 Qt 终端界面和 ADB 部署脚本。后面还补了 rknn_test 工具，用来单独验证模型和板端 runtime 是否匹配。
```

如果面试官追问是不是自己做的，可以讲具体调用链：

```text
RknnDetector 初始化时读取 labels 和 rknn 模型，调用 rknn_init，再 query 输入输出 tensor；推理时做 BGR/RGB 转换、letterbox、rknn_inputs_set、rknn_run、rknn_outputs_get、反量化、YOLO 后处理和 NMS，最后输出统一的 AIResult 给上层。
```

## 4. 整体架构怎么分层

推荐回答：

```text
我按模块分层：common 负责配置和日志，camera 负责采集，ai 负责推理和检测稳定，trade 负责商品目录和购物车状态，ui 负责 Qt 显示，app 负责把这些模块组装起来。
```

可以按表讲：

| 模块 | 职责 | 面试重点 |
|---|---|---|
| `common` | 配置解析、错误码、日志 | 启动时把路径、阈值、开关都校验清楚 |
| `camera` | V4L2/fake 摄像头、帧队列、状态统计 | 采集和消费解耦 |
| `ai` | InferenceEngine、RKNN、检测稳定 | AI 后端可替换 |
| `trade` | 商品目录、购物车、交易状态机 | 检测结果变成业务事件 |
| `ui` | Qt 界面、摄像头预览、检测框 | UI 不直接操作 RKNN |
| `app` | 模块启动顺序、线程协调、依赖注入 | 长期运行进程的生命周期 |
| `tools` | `rknn_test` 等独立工具 | 板端问题最小复现 |

加分说法：

```text
我没有让 UI 直接调用 RKNN，也没有让 RKNN 直接改购物车，而是用 AIResult 和 ProductEvent 做边界。这样摄像头、AI、UI、交易都能独立替换和测试。
```

## 5. 为什么要做 InferenceEngine

面试官常问：

```text
为什么不直接在业务里调用 RknnDetector？
```

推荐回答：

```text
因为上层只应该关心“给一帧图像，返回检测结果”，不应该关心底层是真 RKNN、fake detector 还是 disabled。InferenceEngine 相当于 AI 后端适配层，可以让 PC 开发和板端部署共用同一套业务代码。
```

具体点：

- 支持 `auto`、`rknn`、`fake`、`disabled`。
- PC 没有 RKNN Runtime 时可以用 fake detector 测 UI、队列和购物车。
- 板端打开 `ENABLE_RKNN` 后走真实 NPU。
- `TerminalPreviewModule` 只依赖统一接口，不直接依赖 RKNN C API。

可以补一句：

```text
这种设计降低了平台耦合。后续如果换 ONNXRuntime、OpenVINO 或别的推理后端，上层链路不需要大改。
```

## 6. AI 推理为什么要单独线程

推荐回答：

```text
摄像头采集、AI 推理和 Qt UI 刷新节奏不一样。AI 推理如果阻塞 UI，界面会卡；如果阻塞摄像头，采集会积压。所以我把 AI 放在独立线程里，通过订阅队列拿最新帧。
```

关键逻辑可以这样描述：

```text
AI 线程每次取帧时会 drain 掉队列里的旧帧，只保留最新帧推理。这样即使 NPU 推理比摄像头帧率慢，也不会处理几秒前的历史画面。
```

这句话很关键：

```text
无人零售终端更关心当前画面，宁可跳帧，也不能让检测框严重滞后。
```

## 7. UI 和 AI 线程怎么通信

推荐回答：

```text
AI 线程不直接操作 Qt 控件，而是把 AIResult 和 AIStatus 写入 LatestAIResultCache。UI 线程读取最新结果，并在 Qt 主线程里绘制检测框和状态信息。
```

为什么不直接改 UI：

```text
Qt UI 对象应该在主线程操作。AI 线程直接改控件容易出现线程安全问题，所以我用缓存和 queued invocation 做线程间隔离。
```

可以补充：

```text
AIStatus 里会记录 AI FPS、跳帧数量、推理耗时、错误信息。这样不是黑盒跑模型，现场调试时 UI 和日志都能看到 AI 状态。
```

## 8. 摄像头采集怎么做

推荐回答：

```text
摄像头模块基于 V4L2，支持真实 V4L2 摄像头和 fake camera。配置里可以设置 device_node、分辨率、fps、pixel_format、buffer_count 和队列容量。
```

配置可以这样说：

```json
"camera": {
  "source_type": "v4l2",
  "device_node": "auto",
  "width": 1280,
  "height": 720,
  "fps": 25,
  "pixel_format": "MJPG"
}
```

关键实现点：

- `device_node=auto` 可以扫描可用摄像头，避免写死 `/dev/video0`。
- 打开设备后检查 capture 和 streaming 能力。
- 支持 MJPG/YUYV 格式协商。
- 使用 MMAP buffer，循环 QBUF/DQBUF。
- 用 `poll()` 等帧，并支持 stop 唤醒。
- 采集线程把帧发布给 UI、AI、视频编码等消费者。

## 9. 为什么支持 MJPG 和 YUYV

推荐回答：

```text
不同 USB/MIPI 摄像头支持的格式不一样。MJPG 是压缩格式，带宽小，但需要解码；YUYV 是原始格式，占带宽高，但转换后可直接处理。为了兼容不同摄像头，项目里同时支持这两种格式。
```

在 AI 链路里可以这样讲：

```text
MJPG/MJPEG 先用 cv::imdecode 解码成 BGR；
YUYV/YUY2 用 cv::cvtColor 转成 BGR；
后续再统一做 RGB 转换和 letterbox。
```

## 10. RKNN 检测器怎么实现

推荐回答：

```text
RknnDetector 负责模型加载、标签加载、输入预处理、调用 RKNN Runtime、输出反量化、YOLO 后处理、NMS 和诊断信息输出。
```

初始化流程：

```text
load labels
read .rknn model
rknn_init
rknn_query sdk version
rknn_query input/output tensor
```

推理流程：

```text
preprocess
rknn_inputs_set
rknn_run
rknn_outputs_get
dequantize
postprocess
rknn_outputs_release
```

面试重点：

```text
初始化成功不代表推理一定正常，所以我会 query tensor 属性，记录输入输出 shape、量化参数、scale、zero_point。后处理时根据这些信息把 int8/uint8 输出还原成 float。
```

## 11. 为什么用 letterbox

推荐回答：

```text
模型输入一般是 640x640，而摄像头画面可能是 1280x720。如果直接 resize 成正方形，会改变商品宽高比例，影响检测框。letterbox 是等比例缩放再补边，保持原始比例。
```

流程：

```text
原始 BGR 图像
  -> BGR 转 RGB
  -> 等比例缩放
  -> 灰色填充到 640x640
  -> 输出 uint8 NHWC
```

追问：检测框怎么还原？

```text
预处理时要保存 scale、pad_x、pad_y。后处理把模型输出坐标从 640x640 空间还原到原图时，要先减去 padding，再除以 scale，否则框会偏。
```

## 12. YOLO 后处理做了什么

推荐回答：

```text
后处理把 RKNN 输出 tensor 解码成商品框。它先反量化输出，再解析 box 和 class score，过滤低置信度框，把 640x640 坐标还原回原图，最后按类别做 NMS。
```

可以展开：

- `confidence_threshold` 控制最低置信度。
- `nms_threshold` 控制重叠框去重。
- `labels.txt` 决定 `class_id` 对应商品类别名。
- 支持单输出 YOLO，也支持 box/class split 双输出模型。

为什么兼容 split 输出？

```text
RKNN 转换后的输出形态可能和原始 ONNX 不完全一致。有的模型是一个大 tensor，有的为了量化效果会拆成 boxes 和 classes 两个输出，所以后处理要兼容。
```

## 13. rknn_init failed ret=-1 怎么排查

推荐回答：

```text
我实际遇到过这个问题。第一步不是改代码，而是确认模型文件、RKNN Runtime 版本和板端 NPU driver 是否匹配。
```

排查命令：

```bash
adb shell "ls -lh /opt/rk3568_retail/assets/models"
adb shell "strings /usr/lib/librknnrt.so | grep -Ei 'librknnrt version|RKNN Runtime'"
adb shell "cd /opt/rk3568_retail && grep -n 'model_path|label_path' config/device.json"
```

实际问题可以这样说：

```text
我遇到过模型是 RKNN model version 6，但板端 librknnrt.so 是 1.3.0，所以 rknn_init 返回 -1，并提示 Invalid RKNN model version 6。解决方式是升级板端 RKNN Runtime 到 2.3.2，并保留旧库备份。
```

总结：

```text
RKNN 不是只有模型文件，Toolkit、Runtime 和 Driver 是一组版本组合，不能只看路径是否存在。
```

## 14. 为什么要加 rknn_test

推荐回答：

```text
为了把 NPU 推理问题和完整 Qt 应用问题分开。rknn_test 不依赖摄像头、UI、购物车，只验证单张图片能不能被 RKNN 模型正确推理。
```

典型命令：

```bash
./bin/rknn_test \
  --image test.jpg \
  --model assets/models/product_detector_split.rknn \
  --labels assets/labels/products.txt \
  --output-dir /tmp/rknn_test_output \
  --debug
```

面试表达：

```text
如果完整程序报错，我会先用 rknn_test 做最小复现。rknn_test 都失败，就查模型/runtime/driver；rknn_test 成功而 Qt 程序失败，再查摄像头格式、线程队列、UI 坐标映射或业务链路。
```

## 15. 一分钟总结

```text
这个项目的核心不是简单跑 RKNN，而是把摄像头、NPU、Qt UI 和业务事件串起来。工程上我用 InferenceEngine 隔离 AI 后端，用独立 AI 线程处理最新帧保证实时性，用 RknnDetector 封装模型加载、预处理、推理和后处理，用 rknn_test 缩小板端问题范围。这样回答能体现我不只是会调 demo，而是能把端侧 AI 放进真实嵌入式应用。
```

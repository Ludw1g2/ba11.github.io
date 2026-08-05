---
title: RK3568 边缘 AI 无人零售系统（一）—— 从项目计划到可构建终端骨架
date: 2026-08-04 10:00:00
categories:
  - 项目实战
  - RK3568_Edge_AI_Retail
tags:
  - RK3568
  - 边缘AI
  - 无人零售
  - CMake
  - C++17
description: 基于真实 RK3568-Edge-AI-Retail-System 工程，梳理无人零售终端的需求边界、模块拆分、CMake 构建开关、AppContext 生命周期、配置与日志，以及 PC/RK3568 双环境验证方式。
cover: /img/covers/articles/rk3568-retail-01-architecture-build.png
top_img: /img/covers/articles/rk3568-retail-01-architecture-build.png
---

> **系列导航：** 架构与构建（本文） → [V4L2 摄像头与 Qt 终端预览](/2026/08/05/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-02-camera-qt-preview/) → [YOLO 到 RKNN 的模型部署](/2026/08/06/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-03-yolo-rknn-npu/) → [交易、配置与本地数据边界](/2026/08/07/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-04-trade-config-database/) → [视频、网络、音频与运行监控](/2026/08/08/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-05-video-network-audio-monitor/) → [RK3568 交叉编译、部署与板端排障](/2026/08/09/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-06-rk3568-deploy-debug/)

## 1. 项目真实性和当前边界

这个系列整理自本地 `RK3568-Edge-AI-Retail-System` 工程，不是只根据产品想法写出来的概念稿。工程中已经存在：

- C++17/CMake 终端程序；
- `app/common/camera/ai/video/network/trade/database/audio/ui/monitor` 模块目录；
- PC 与 RK3568 两套构建脚本；
- V4L2 摄像头采集；
- Qt Widgets 摄像头预览和设备状态界面；
- RKNN Runtime 推理封装与 YOLO 后处理代码；
- ONNX 到 RKNN 的转换脚本和转换报告；
- 配置加载、日志、生命周期和部分单元测试；
- 部署脚本、显示启动脚本和板端排障文档。

也必须先把未完成项写清楚：

- 购物车交易闭环当前主要是类型和接口边界，业务状态机尚未完整实现；
- SQLite 交易保存、ALSA 播放、MPP H.264 编码和 TCP 通信仍是接口或占位；
- 后台管理系统在计划书中有设计，但当前仓库未包含 FastAPI/Vue 后台代码；
- 商品页、订单页目前是 UI 占位，不等于已经完成自动结算；
- 性能指标不能编造，必须以后续板端实测为准。

作品集项目最重要的是可信。当前可准确描述为：**RK3568 边缘 AI 无人零售终端工程，已完成可构建骨架、配置与生命周期、摄像头预览 UI、RKNN 模型转换与板端推理验证的一部分，正在向完整零售业务闭环扩展。**

## 2. 要解决的问题

无人零售终端不是单独跑一个 YOLO 模型。真正的系统要把摄像头、NPU、UI、交易、数据库、音频、视频编码、网络和运行状态放在一个长期运行的 Linux 进程里。

项目计划中的目标链路是：

```text
USB/MIPI Camera
    │
    ▼
V4L2 Capture ── Frame Queue ── RKNN NPU Inference
    │                              │
    │                              ▼
    │                         Detection Result
    │                              │
    ├──────────────► Qt Terminal UI │
    │                              ▼
    │                         Trade Engine
    │                              │
    │                              ├─ SQLite transaction records
    │                              └─ ALSA audio prompt
    │
    └─ H.264 Encoder ── TCP Video Stream ── Backend Preview

Device Client ── heartbeat / event / command ── Backend Service
Runtime Monitor ── module status / counters / latency
```

这里有几个工程上的矛盾：

1. 摄像头采集不能被 UI 绘制阻塞；
2. AI 推理速度低于摄像头帧率时，要丢旧帧而不是堆内存；
3. 商品识别结果可以丢过期帧，交易事件和数据库记录不能丢；
4. RK3568 上的 Qt、OpenCV、RKNN、MPP 都是可选依赖，PC 开发时不能强绑定板端库；
5. 板端显示可能是 `eglfs`、`wayland` 或 `linuxfb`，不能把 UI 启动写死；
6. 程序退出时必须释放摄像头、Qt 窗口、线程和日志，否则板端反复调试会很痛苦。

所以这个项目第一阶段没有急着把所有功能写进 `main.cpp`，而是先把工程边界搭出来。

## 3. 目录结构

当前工程主要目录如下：

```text
RK3568-Edge-AI-Retail-System/
├── CMakeLists.txt
├── cmake/
│   └── toolchain-rk3568.cmake
├── config/
│   └── device.json
├── assets/
│   ├── labels/products.txt
│   └── models/best.onnx
├── src/
│   ├── main.cpp
│   ├── app/
│   ├── common/
│   ├── camera/
│   ├── ai/
│   ├── video/
│   ├── network/
│   ├── trade/
│   ├── database/
│   ├── audio/
│   ├── ui/
│   └── monitor/
├── scripts/
│   ├── build_pc.sh
│   ├── build_rk3568.sh
│   ├── deploy_rk3568.sh
│   └── run_terminal.sh
├── tools/
│   ├── camera_test.cpp
│   └── rknn_test.cpp
├── training/
│   ├── train_yolo.py
│   └── convert_to_rknn.py
├── tests/
│   ├── smoke/
│   ├── unit/
│   └── integration/
└── docs/
```

模块拆分的思路是：**让每个模块先有清楚的输入、输出和生命周期，再逐步替换内部实现。**

| 模块 | 当前职责 | 当前状态 |
|---|---|---|
| `app` | 程序生命周期、模块启动/停止、命令行参数 | 已实现 |
| `common` | 配置、日志、错误码、构建信息 | 已实现 |
| `camera` | V4L2/假摄像头采集、有界订阅队列 | 已实现 |
| `ui` | Qt Widgets 终端界面、摄像头预览、状态页 | 已实现主要链路 |
| `ai` | 推理接口、假检测器、RKNN detector 封装 | 已实现核心封装，依赖开关控制 |
| `trade` | 商品、购物车、交易类型 | 类型已定义，实现待补 |
| `database` | 本地交易存储接口 | 占位 |
| `video` | H.264 编码接口 | 占位 |
| `network` | 设备长连接和协议帧接口 | 占位 |
| `audio` | 提示音播放接口 | 占位 |
| `monitor` | 运行状态和计数器 | 占位 |

## 4. main.cpp 只做生命周期入口

项目入口很克制：

```cpp
int main(int argc, char** argv)
{
#ifdef EDGE_RETAIL_ENABLE_QT
    QApplication::setAttribute(Qt::AA_SynthesizeMouseForUnhandledTouchEvents, true);
    QApplication::setAttribute(Qt::AA_CompressHighFrequencyEvents, true);
    QApplication qt_app(argc, argv);
    qt_app.setApplicationName("edge_retail_terminal");
#endif

    edge_retail::app::AppContext context(argc, argv);
#ifdef EDGE_RETAIL_ENABLE_QT
    context.addModule(edge_retail::app::createTerminalPreviewModule(context));
#endif
    return context.run();
}
```

这个入口只负责三件事：

1. Qt 构建时创建 `QApplication`；
2. 创建 `AppContext`；
3. 根据编译开关装配终端预览模块。

业务逻辑不进 `main.cpp`。这样后续增加交易、网络、数据库时，只需要扩展模块装配，而不是把入口函数写成几百行。

## 5. AppContext 生命周期

`AppContext` 的核心逻辑是：

```text
parseArguments()
    │
    ▼
loadConfig()
    │
    ▼
initializeLogger()
    │
    ▼
start modules in dependency order
    │
    ▼
run Qt event loop or waitUntilStopRequested()
    │
    ▼
stop modules in reverse order
```

命令行当前支持：

| 参数 | 用途 |
|---|---|
| `--config <path>` | 指定配置文件，默认 `config/device.json` |
| `--run-once` | 启动后立即请求停止，适合冒烟测试 |
| `--fullscreen` | Qt 终端全屏启动 |

停止处理也做了两套：

- 非 Qt 模式下，`waitUntilStopRequested()` 每 100ms 检查 `SIGINT/SIGTERM`；
- Qt 模式下，用 `QTimer` 把系统信号转成 `QCoreApplication::quit()`。

停止顺序采用反向释放：

```text
start: camera
start: ai
start: ui

stop: ui
stop: ai
stop: camera
```

这对摄像头类模块很重要。UI 和 AI 线程先停止读取，再让底层采集线程停掉，可以避免消费者还在等待已经释放的 buffer。

## 6. CMake 构建开关

顶层构建选项：

| 选项 | 默认值 | 作用 |
|---|---:|---|
| `BUILD_TERMINAL` | `ON` | 构建正式程序 `edge_retail_terminal` |
| `BUILD_TESTS` | `ON` | 构建 CTest 测试 |
| `BUILD_TOOLS` | `OFF` | 构建维护工具，如摄像头测试、RKNN 测试 |
| `ENABLE_QT` | `OFF` | 启用 Qt Widgets 和 OpenCV 预览 |
| `ENABLE_RKNN` | `OFF` | 链接 RKNN Runtime |
| `ENABLE_MPP` | `OFF` | 链接 Rockchip MPP |

这种开关设计的原因是，PC 开发机通常没有板端 NPU 库，RK3568 sysroot 里又不一定带完整测试依赖。把 Qt/RKNN/MPP 都做成条件能力，可以形成多个构建 profile：

```text
PC minimal:
  terminal + tests
  no Qt, no RKNN, no MPP

PC Qt smoke:
  terminal + tests + Qt + OpenCV
  no RKNN, no MPP

RK3568 Qt terminal:
  terminal + Qt + OpenCV
  no tests by default

RK3568 RKNN tool:
  tools + RKNN + OpenCV
  no Qt terminal if只测模型
```

## 7. 配置文件

默认配置 `config/device.json` 把运行参数集中起来：

```json
{
  "device": {
    "id": "rk3568-retail-demo"
  },
  "camera": {
    "source_type": "v4l2",
    "device_node": "auto",
    "width": 1280,
    "height": 720,
    "fps": 25,
    "pixel_format": "MJPG",
    "queue_capacity": 1
  },
  "ai": {
    "detector_type": "auto",
    "model_path": "assets/models/product_detector_split.rknn",
    "label_path": "assets/labels/products.txt",
    "input_width": 640,
    "input_height": 640,
    "confidence_threshold": 0.4,
    "nms_threshold": 0.45
  }
}
```

这里最值得注意的是两个容量：

- `camera.queue_capacity=1`：UI 只要最新帧，旧帧可以丢；
- `ai.queue_capacity=2`：AI 线程可以短暂缓冲，但仍以实时性优先。

配置加载没有直接引入第三方 JSON 库，而是在 `common/config.cpp` 里实现了一个小型 JSON parser。这不是通用最佳实践，但在这个阶段有一个实际好处：PC 最小构建不需要额外依赖，交叉编译时也不会因为 JSON 库找不到而卡住。

配置错误会返回结构化诊断：

```text
file=<config-path>
field=ai.model_path
reason=missing required field
code=ConfigMissingRequiredField
```

单元测试覆盖了：

- 正常配置加载；
- 缺失必填字段；
- 字段类型错误；
- 数值范围错误；
- JSON 解析错误；
- 配置文件不存在；
- 诊断信息不泄漏 `auth_token`。

## 8. PC 最小构建与测试

PC 最小构建：

```bash
scripts/build_pc.sh
```

手动 CMake 等价命令：

```bash
cmake -S . -B build-pc \
  -DBUILD_TERMINAL=ON \
  -DBUILD_TESTS=ON \
  -DBUILD_TOOLS=OFF \
  -DENABLE_QT=OFF \
  -DENABLE_RKNN=OFF \
  -DENABLE_MPP=OFF

cmake --build build-pc --parallel
```

运行测试：

```bash
ctest --test-dir build-pc --output-on-failure
```

当前文档记录的期望结果是：

```text
Test #1: smoke_startup .............. Passed
Test #2: unit_config ................ Passed
Test #3: unit_camera_capture ........ Passed
100% tests passed, 0 tests failed out of 3
```

最小启动：

```bash
build-pc/edge_retail_terminal --config config/device.json --run-once
```

这个命令不打开 Qt、不访问摄像头、不加载 RKNN，只验证：

- 配置文件能读；
- 日志能初始化；
- AppContext 能启动和停止；
- 程序返回码正常。

## 9. RK3568 交叉构建

交叉工具链通过环境变量指定：

```bash
export RK3568_TOOLCHAIN_ROOT=/opt/rk3568/buildroot/output/host
scripts/build_rk3568.sh
```

工具链文件使用的编译器前缀是：

```text
aarch64-buildroot-linux-gnu-
```

脚本会检查产物：

```bash
file build-rk3568/edge_retail_terminal
readelf -d build-rk3568/edge_retail_terminal
```

RK3568 Qt 终端构建的产物应该是 AArch64 ELF，并且动态依赖里应能看到 Qt5Widgets、Qt5Gui、Qt5Core 和 OpenCV 运行库。

## 10. 这一阶段的工程价值

第一阶段看起来像“搭骨架”，但它解决的是后面所有功能的地基问题：

1. 程序入口不会被业务代码污染；
2. PC 和 RK3568 可以用同一套 CMake 工程；
3. 可选依赖被明确隔离；
4. 模块按依赖顺序启动、反向停止；
5. 配置、日志、错误码有统一出口；
6. 单元测试可以在没有板子的情况下跑；
7. 后续加入 RKNN、MPP、TCP、SQLite 时，有地方放，也有生命周期可以接。

我认为嵌入式 Linux 项目最容易失控的地方不是某个 API 不会调，而是刚开始没有把“长期运行的进程”当成一个系统来设计。这个工程的第一步，就是先把系统的骨架立起来。

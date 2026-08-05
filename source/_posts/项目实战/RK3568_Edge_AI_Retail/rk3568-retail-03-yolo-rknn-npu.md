---
title: RK3568 边缘 AI 无人零售系统（三）—— YOLO 商品检测到 RKNN NPU 部署
date: 2026-08-06 10:00:00
categories:
  - 项目实战
  - RK3568_Edge_AI_Retail
tags:
  - RK3568
  - RKNN
  - YOLO
  - NPU
  - INT8量化
description: 记录无人零售商品检测模型从 ONNX 到 RKNN 的转换、INT8 校准集、split 输出模型、RKNN Runtime 版本问题、C++ 推理封装和 Qt 预览中的 AI 工作线程。
cover: /img/covers/articles/rk3568-retail-03-yolo-rknn-npu.png
top_img: /img/covers/articles/rk3568-retail-03-yolo-rknn-npu.png
---

> **系列导航：** [架构与构建](/2026/08/04/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-01-architecture-build/) → [V4L2 摄像头与 Qt 终端预览](/2026/08/05/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-02-camera-qt-preview/) → YOLO 到 RKNN 的模型部署（本文） → [交易、配置与本地数据边界](/2026/08/07/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-04-trade-config-database/) → [视频、网络、音频与运行监控](/2026/08/08/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-05-video-network-audio-monitor/) → [RK3568 交叉编译、部署与板端排障](/2026/08/09/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-06-rk3568-deploy-debug/)

## 1. 本篇范围

当前工程里的 AI 部分包含两类内容：

1. 终端 C++ 侧推理抽象：`src/ai/inference_engine.cpp`、`src/ai/rknn_detector.cpp`；
2. 训练/转换工具：`training/train_yolo.py`、`training/convert_to_rknn.py`、`docs/reports/rknn_conversion_report.md`。

从项目报告看，板端已经验证过一个关键结论：

- 原始单输出 RKNN 模型可加载，但 INT8 后类别分数量化为 0，检测结果不可用；
- split 双输出 RKNN 模型在 RK3568 NPU 上可加载、推理和释放；
- 1000 次连续推理通过；
- 板端 RKNN Runtime 从 1.3.0 升级到 2.3.2 后，模型加载问题解决。

这篇重点写模型部署链路和代码边界，不把 AI 识别直接说成已经完成交易闭环。

## 2. 数据和类别

类别文件在：

```text
assets/labels/products.txt
```

转换脚本中记录的 10 类商品：

```python
CLASS_NAMES = [
    "water_nongfu",
    "shrimp_chips",
    "instant_noodles",
    "coca_cola",
    "sprite",
    "wangzai_milk",
    "yili_milk",
    "luncheon_meat",
    "snickers",
    "gum",
]
```

这是一个适合无人零售 demo 的类别集合：饮料、零食、泡面、牛奶、罐头、口香糖都有，场景可以布置成小型货架或桌面售卖终端。

当前 ONNX 模型路径：

```text
assets/models/best.onnx
```

计划和报告中使用的 RKNN 输出：

```text
assets/models/product_detector.rknn
assets/models/product_detector_split.rknn
assets/models/product_detector_split.manifest.json
```

默认配置已经指向 split 模型：

```json
{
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

## 3. 为什么校准集必须来自真实终端场景

RKNN INT8 量化需要校准图片。校准不是重新训练模型，它的作用是估计激活值范围，把 FP32 中间值压到 INT8 表达。

因此校准集最重要的是“部署分布一致”：

- 使用 RK3568 终端实际摄像头；
- 使用最终货架距离；
- 使用最终摄像头角度；
- 使用最终光照；
- 覆盖空货架、单商品、多商品；
- 覆盖商品边缘位置、遮挡、反光、不同亮度；
- 删除黑屏、模糊、过曝、欠曝、重复帧。

报告建议数量：

```text
最低不少于 50 张
建议 100 到 200 张
当前记录使用 120 张
```

当前报告中的校准集：

```text
model/quant_datasets/terminal_cam_20260803_v1/dataset.txt
```

这一步很容易被忽略。拿训练集图片、网络图片、或者训练过程可视化图片去校准，可能转换过程没有报错，但板端输出分布会偏。

## 4. ONNX 到 RKNN 的基本转换

工程里的 `training/convert_to_rknn.py` 支持：

```bash
python3 training/convert_to_rknn.py \
  --onnx assets/models/best.onnx \
  --output assets/models/product_detector.rknn \
  --quant-images training/datasets/rpc_10class/images/val
```

核心配置：

```python
rknn.config(
    mean_values=[[0, 0, 0]],
    std_values=[[255, 255, 255]],
    target_platform="rk3568",
    quantized_dtype="w8a8",
    quantized_algorithm="normal",
    optimization_level=3,
)
```

这表示：

| 项 | 值 |
|---|---|
| 目标平台 | `rk3568` |
| 量化类型 | `w8a8` |
| 均值 | `[0,0,0]` |
| 标准差 | `[255,255,255]` |
| 归一化 | 等价于 `/255` |
| 输入尺寸 | `640x640` |

脚本支持无量化测试：

```bash
python3 training/convert_to_rknn.py --no-quantization
```

但最终部署还是应走 INT8，因为 RK3568 NPU 的性能收益主要来自量化模型。

## 5. 单输出模型的问题

报告里记录了一个真实问题：

```text
原始 ONNX 最终输出为 YOLOv8 decoded 单 tensor: 1x14x8400
该 tensor 同时包含 0-640 范围的框坐标和 0-1 范围的类别分数
直接 INT8 量化后 output0 scale=2.49875
类别分数被量化为 0
```

也就是说，一个 tensor 里同时放：

- 边界框坐标：数值范围接近 0 到 640；
- 分类分数：数值范围接近 0 到 1。

INT8 量化使用同一个 scale 时，小范围的类别分数会被坐标范围“压扁”。结果就是模型可以加载、可以推理，但后处理拿到的类别分数几乎全是 0。

这类问题比“模型加载失败”更隐蔽，因为程序看起来是正常跑的，只是没有检测框。

## 6. split 输出模型

解决方案是使用 split 输出：

```text
boxes tensor
classes tensor
```

报告中的关键结果：

```text
boxes scale=2.49875
classes scale=0.00367185
```

把 boxes 和 classes 分开后，分类分数有自己的量化尺度，不再被坐标范围拖累。

转换命令示例：

```bash
python3 model/scripts/convert_rknn.py \
  --onnx assets/models/best.onnx \
  --dataset model/quant_datasets/terminal_cam_20260803_v1/dataset.txt \
  --output assets/models/product_detector_split.rknn \
  --manifest assets/models/product_detector_split.manifest.json \
  --log model/reports/convert_rknn_split.log \
  --model-version product_detector_20260803_split_v1 \
  --class-version rpc_10class_v1 \
  --target-platform rk3568 \
  --mean-values 0,0,0 \
  --std-values 255,255,255 \
  --color-order RGB \
  --letterbox true \
  --split-yolov8-output
```

当前仓库里主要能看到 `training/convert_to_rknn.py`，报告中还记录了后续 `model/scripts/convert_rknn.py` 的更完整流程。整理项目时，应把这个差异写成“转换链路演进”，不要把未入仓的脚本当作当前源码的一部分。

## 7. RKNN Runtime 版本问题

报告中的板端验证记录：

| 项 | 结果 |
|---|---|
| 板端 IP | `192.168.0.103` |
| RKNN Runtime 旧版本 | 1.3.0 |
| 问题 | `Invalid RKNN model version 6` |
| 处理 | 升级 `/usr/lib/librknnrt.so` 到 2.3.2 |
| 符号链接 | `/usr/lib/librknn_api.so -> librknnrt.so` |
| 当前最小加载 | `rknn_init_ret=0`，`rknn_destroy_ret=0` |

这说明 RKNN 模型不是只看芯片型号，还要看 Toolkit 与 Runtime 版本是否匹配。一个很实用的验证顺序是：

```text
1. 板端确认 NPU 驱动存在
2. 板端确认 librknnrt.so 存在
3. 最小程序只 rknn_init/rknn_destroy
4. 单张图片推理
5. 目录图片连续推理
6. 再接入 Qt 实时预览
```

不要一上来就把摄像头、Qt、NPU、交易全连上，否则问题定位会非常困难。

## 8. C++ 推理抽象

终端侧统一通过 `InferenceEngine` 使用 AI：

```cpp
ai::InferenceEngine engine;
std::string error_message;

if (!engine.initialize(config, error_message)) {
    // 进入 no AI preview mode
}

ai::AIResult result;
if (!engine.infer(frame, result, error_message)) {
    // 记录错误，继续下一帧
}
```

AI 后端类型：

```cpp
enum class AIBackendType {
    kAuto,
    kDisabled,
    kFake,
    kRknn,
};
```

这个设计有三个好处：

1. PC 没有 RKNN 时可以用 fake detector；
2. 摄像头和 UI 不依赖 RKNN Runtime；
3. RKNN 初始化失败时，终端仍可进入无 AI 预览模式。

## 9. Fake detector 的作用

当后端为 `fake`，或某些非 RKNN 构建路径下需要预览 AI UI 时，工程会生成一个模拟检测框：

```cpp
Detection detection;
detection.class_id = 0;
detection.class_name = "fake_product";
detection.confidence = 0.88F;
detection.x1 = width * (0.28F + drift * 0.04F);
detection.y1 = height * 0.24F;
detection.x2 = std::min(width, detection.x1 + width * 0.26F);
detection.y2 = std::min(height, detection.y1 + height * 0.34F);
```

`fake_latency_ms` 可以模拟推理耗时：

```json
{
  "ai": {
    "fake_latency_ms": 8
  }
}
```

这个假检测器不是为了冒充模型结果，而是为了：

- 在 PC 上测试 UI 绘制检测框；
- 测试 AI FPS 和 P95 延迟显示；
- 测试 AI worker 的跳帧逻辑；
- 没有 NPU 时保持开发效率。

文章或简历中要写成“fake detector 用于开发和冒烟”，不能写成真实商品识别效果。

## 10. 帧格式转换

RKNN 推理前需要把摄像头帧转成 OpenCV BGR：

```text
YUYV/YUY2 -> cv::cvtColor -> BGR
MJPG/MJPEG -> cv::imdecode -> BGR
```

代码中的检查很具体：

- 空帧直接报错；
- YUYV 长度必须不少于 `width * height * 2`；
- MJPEG 解码后 `bgr.empty()` 要判定；
- 不支持的像素格式返回错误。

这些错误会进入 `AIStatus.last_error_message`，Qt 状态页可以显示出来。

## 11. RKNN detector 初始化

`RknnDetector::initialize()` 的主要步骤：

```text
loadLabels()
    │
readBinaryFile(model_path)
    │
rknn_init()
    │
rknn_query(RKNN_QUERY_SDK_VERSION)
    │
queryTensors()
```

标签文件逐行读取，模型以二进制方式读入内存：

```cpp
std::vector<std::uint8_t> model_data_;
rknn_init(&ctx, model_data_.data(), model_data_.size(), 0, nullptr);
```

初始化成功后记录：

- SDK version；
- driver version；
- input tensor 描述；
- output tensor 描述；
- tensor dims、format、type、quantization、zero point、scale。

这对排查模型和 runtime 不匹配很关键。

## 12. 后处理：反量化、置信度和 NMS

RKNN 输出可能是 INT8、UINT8 或 FP32，工程提供了统一反量化：

```cpp
if (attr.type == "INT8") {
    return (int8_value - zero_point) * scale;
}
if (attr.type == "UINT8") {
    return (uint8_value - zero_point) * scale;
}
if (attr.type == "FP32") {
    return fp32_value;
}
```

分类分数处理了两种情况：

```cpp
float maybeSigmoid(float value)
{
    return looksLikeLogit(value) ? sigmoid(value) : value;
}
```

如果模型输出已经是 0 到 1，就直接使用；如果看起来像 logit，再做 sigmoid。

NMS 是 class-aware：

```text
先按 confidence 降序
同 class_id 才计算 IoU 抑制
不同类别不互相抑制
```

这适合商品检测，因为两个不同商品即使框重叠，也不应该互相删除。

## 13. AI worker 与跳帧

实时预览中，AI worker 不逐帧处理，而是取最新帧：

```cpp
camera::VideoFrame latest;
if (!ai_subscription_->waitFrame(latest, 100ms)) {
    continue;
}

camera::VideoFrame candidate;
while (ai_subscription_->tryReadFrame(candidate)) {
    latest = std::move(candidate);
    ++status.skipped_frame_count;
}
```

这个逻辑非常重要。假设摄像头 25 FPS，NPU 某次推理耗时 80ms，如果逐帧排队，显示和检测结果会越来越滞后。当前策略是：

```text
AI 忙的时候允许跳过旧帧
下一次推理永远尽量使用最新帧
skipped_frame_count 记录跳帧数量
```

这符合零售终端的预览逻辑。用户关心的是当前画面，不是 2 秒前的每一帧都必须检测。

## 14. AI 状态指标

`AIStatus` 记录：

```cpp
bool enabled;
bool model_loaded;
bool using_fake_detector;
bool no_ai_preview_mode;
double ai_fps;
double p95_inference_latency_ms;
uint64_t processed_frame_count;
uint64_t skipped_frame_count;
uint64_t error_count;
uint64_t latest_frame_id;
int last_error_code;
std::string last_error_message;
```

UI 中可以显示：

- AI 是否启用；
- 是否加载真实模型；
- 是否处于 fake detector；
- AI FPS；
- P95 推理延迟；
- 跳帧数量；
- 错误信息。

这些状态比单纯打印日志更适合现场演示。调试时不用 SSH 看日志，界面上就能知道模型是否加载、推理是否在跑。

## 15. 独立 NPU 测试工具

工程提供了 `tools/rknn_test.cpp`，用途是不接 Qt、不接交易、不接摄像头，只测 RKNN 推理链路。

推荐验证顺序：

```bash
cmake -S . -B build-rk3568-rknn-test \
  -DCMAKE_TOOLCHAIN_FILE=cmake/toolchain-rk3568.cmake \
  -DBUILD_TERMINAL=OFF \
  -DBUILD_TESTS=OFF \
  -DBUILD_TOOLS=ON \
  -DENABLE_RKNN=ON

cmake --build build-rk3568-rknn-test --parallel
```

部署到板端后先跑单张图片，再跑目录连续推理。只有这个工具稳定，再接入 Qt 实时流。

## 16. 集成到 Qt 预览

最终在 `TerminalPreviewModule` 中，AI worker 把结果写入缓存：

```text
CameraCapture
    │
ai_subscription_
    │
InferenceEngine
    │
LatestAIResultCache
    │
TerminalView paintEvent
```

UI 绘制时会判断：

```cpp
const bool matched = result.frame_id == frame.frame_id;
preview_->setFrame(image, frame.frame_id,
                   matched ? result.detections : std::vector<ai::Detection>{});
```

只有检测结果和当前帧 ID 对得上，才绘制框。否则宁愿不画，也不把上一帧的检测框画到下一帧画面上。

## 17. 当前结论

这一阶段 AI 链路最有价值的经验不是“模型能跑”，而是两个工程事实：

1. RKNN INT8 量化需要认真处理输出 tensor 的数值范围，单输出 YOLO decoded tensor 可能因为坐标和类别分数共用 scale 导致分类分数归零；
2. 终端集成必须允许 AI 降级，摄像头和 UI 不能因为模型加载失败而不可用。

当前比较稳的说法是：

```text
已完成 YOLO 商品检测模型的 RKNN 转换流程记录，定位并解决单输出 INT8 类别分数量化为 0 的问题，改用 boxes/classes split 输出模型，并在 RK3568 NPU Runtime 2.3.2 上完成加载、推理和释放验证；终端侧已实现 InferenceEngine、RknnDetector、fake detector、AI worker 和 Qt 检测框叠加路径。
```

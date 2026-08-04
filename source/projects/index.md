---
title: 项目
date: 2026-04-28 00:00:00
type: projects
top_img: /img/embedded-lab-hero.png
---

## 项目档案

这里不只放项目名字，也尽量记录每个项目的来源、当前状态、代码结构、已经验证的功能、遇到的问题和下一步。已经有真实代码和调试记录的项目会放在前面；还在构思阶段的项目会明确标成实验计划。

<section class="x-project-hero">
  <div class="x-project-hero__copy">
    <p class="x-project-hero__label">Embedded Portfolio</p>
    <h2>从 MCU 固件到 RK3568 Linux 边缘系统</h2>
    <p>每个项目都尽量保留真实代码结构、构建命令、上板记录、测试边界和排障过程。</p>
  </div>
  <div class="x-project-hero__metrics" aria-label="项目方向概览">
    <span><strong>3</strong> 条主线</span>
    <span><strong>STM32</strong> RTOS/UI/OTA</span>
    <span><strong>RK3568</strong> CAN/AI/Qt</span>
  </div>
</section>

<section class="x-featured-projects" aria-label="代表项目">
  <article class="x-featured-card x-featured-card--lead">
    <div class="x-featured-card__meta">STM32F411 · FreeRTOS · LVGL</div>
    <h3>RidePulse 自行车码表</h3>
    <p>低功耗骑行数据边缘终端，覆盖传感器采集、LVGL 交互、LittleFS 存储、Ymodem/BLE OTA 和异常恢复。</p>
    <div class="x-featured-card__tags">
      <span>FreeRTOS</span>
      <span>LVGL</span>
      <span>LittleFS</span>
      <span>OTA</span>
    </div>
    <a href="/2026/01/10/项目实战/RidePulse/ridepulse-project-overview/">查看项目系列</a>
  </article>

  <article class="x-featured-card">
    <div class="x-featured-card__meta">RK3568 · SocketCAN · SQLite</div>
    <h3>Car Gateway 车载边缘网关</h3>
    <p>CAN 接收、信号解析、告警诊断、SQLite 回放、OpenCV 车道检测和 Qt Dashboard 的边缘网关原型。</p>
    <div class="x-featured-card__tags">
      <span>SocketCAN</span>
      <span>SQLite</span>
      <span>OpenCV</span>
      <span>Qt</span>
    </div>
    <a href="/2026/06/24/项目实战/Car_Gateway/car-gateway-01-architecture-and-build/">查看项目系列</a>
  </article>

  <article class="x-featured-card">
    <div class="x-featured-card__meta">RK3568 · V4L2 · RKNN</div>
    <h3>Edge AI Retail 无人零售终端</h3>
    <p>从 V4L2 摄像头、Qt 预览、YOLO/RKNN 模型转换到交易、视频、网络和监控边界的端侧 AI 工程。</p>
    <div class="x-featured-card__tags">
      <span>V4L2</span>
      <span>RKNN</span>
      <span>Qt</span>
      <span>C++17</span>
    </div>
    <a href="/2026/08/04/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-01-architecture-build/">查看项目系列</a>
  </article>
</section>

<section class="x-project-stack">
  <div>
    <strong>MCU 侧</strong>
    <span>任务划分、驱动抽象、低功耗、Flash 文件系统、Bootloader/OTA</span>
  </div>
  <div>
    <strong>Linux 侧</strong>
    <span>SocketCAN、V4L2、SQLite、CMake、Qt、OpenCV、交叉编译</span>
  </div>
  <div>
    <strong>AI 边缘侧</strong>
    <span>YOLO、ONNX、RKNN Runtime、INT8 量化、板端推理验证</span>
  </div>
</section>

## RidePulse：STM32 自行车码表

### 项目背景

RidePulse 是一个基于 STM32F411、FreeRTOS 和 LVGL 的自行车码表项目。它不是从空白工程开始，而是由我之前做的一套智能手表固件改造而来。

原工程已经具备 LVGL 显示、触摸交互、传感器采集、外部 Flash、LittleFS、OTA、低功耗和看门狗能力。因此这个项目的重点，是在已有穿戴设备工程基础上，补齐自行车码表真正需要的骑行数据链路：轮速采集、速度计算、里程累计、骑行状态机、码表 UI 和骑行记录保存。

### 当前状态

- 已完成：STM32F411 基础工程、FreeRTOS 任务框架、LVGL 显示任务、传感器服务、外部 Flash、LittleFS、OTA、低功耗、软件/硬件看门狗。
- 改造中：轮速霍尔传感器输入、RideTask、速度/里程计算、码表主页面。
- 计划补充：骑行历史记录页面、轮径设置、自动暂停/恢复、断电恢复、更多骑行数据统计。

### 代码结构

```text
Bicycle_Watch/
  01_APP/                       应用层、用户初始化、LVGL UI、显示任务
  02_BSP_Platform/              板级驱动、传感器适配、显示/触摸/Flash 封装
  02_Middleware_Platform/       LittleFS 移植
  04_Common_Utils/              步数算法、心率算法等通用模块
  05_Service/                   传感器服务、OTA、外部 Flash、低功耗、看门狗
  Core/                         STM32 HAL 初始化代码
  Middlewares/                  FreeRTOS、LVGL、Ymodem、公共组件
  MDK-ARM/                      Keil 工程
```

### 技术栈

| 模块 | 内容 |
|------|------|
| MCU | STM32F411 |
| RTOS | FreeRTOS |
| GUI | LVGL |
| 存储 | 外部 Flash + LittleFS |
| 升级 | USART + Ymodem OTA |
| 传感器 | 轮速霍尔、心率、气压、温湿度、MPU6050 |
| 可靠性 | 低功耗状态机、软件看门狗、硬件 IWDG |

### 已验证/已有证据

- `user_task_reso_config.c` 中已有显示、传感器、Flash、OTA、低功耗、看门狗等任务配置。
- `service_sensor.c` 中已有按 UI 页面切换采样策略的传感器服务。
- `lvgl_port.c` 中已有 UI 与业务层之间的数据同步接口。
- `service_externflash_manage.c` 中已有外部 Flash 与 LittleFS 挂载、读写测试。
- `service_ota_manager.c` 中已有 Ymodem OTA 状态机和 Flash 写入逻辑。
- `service_watchdog_monitor.c` 中已有任务注册、喂狗、超时复位和安全模式逻辑。

### 遇到的问题

- 原工程是智能手表方向，码表特有的轮速采集、速度/里程计算、骑行记录还需要补齐。
- 部分旧注释存在乱码，后续整理文章和代码时需要重写关键注释。
- 低功耗和看门狗需要继续梳理，骑行中不能误进入深度休眠。
- 外部 Flash 保存骑行记录时要避免频繁写入，也要考虑掉电恢复。

### 下一步

1. 新增 `bsp_wheel_speed`，用霍尔传感器或按键模拟轮速脉冲。
2. 新增 `RideTask`，完成速度、里程、骑行时间和自动暂停。
3. 新增 LVGL 码表主页面，显示速度、里程、时间、心率和电量。
4. 基于 LittleFS 保存一条骑行摘要记录。
5. 整理关键代码注释和串口调试日志，补到文章里。

### 系列文章

- [项目总览：从智能手表固件到骑行终端](/2026/07/16/项目实战/RidePulse/ridepulse-project-overview/)
- [FreeRTOS 任务划分：显示、传感器、存储、OTA 与看门狗](/2026/07/16/项目实战/RidePulse/ridepulse-freertos-architecture/)
- [轮速采集：霍尔传感器、EXTI 中断与速度里程计算](/2026/07/16/项目实战/RidePulse/ridepulse-wheel-speed-distance/)
- [LVGL 码表主界面：速度大数字、骑行时间、里程和心率刷新](/2026/07/16/项目实战/RidePulse/ridepulse-lvgl-bike-ui/)
- [LittleFS 骑行记录：外部 Flash 文件系统在 STM32 码表中的应用](/2026/07/16/项目实战/RidePulse/ridepulse-littlefs-ride-record/)

## Car Gateway：RK3568 CAN-Video 车载边缘网关

### 项目背景

Car Gateway 是一个基于 RK3568 Linux 的车载边缘网关原型，目标不是只做 `candump` 包装，而是把 CAN 接收、协议解析、车辆状态管理、告警诊断、SQLite 存储、故障回放、OpenCV 车道检测和 Qt Dashboard 组合成一个可测试的工程闭环。

这个项目最看重“验证边界”：PC 侧通过 vcan、Python ECU 模拟器和 CTest 验证大部分后端逻辑，RK3568 侧完成 `can0 loopback` 级别联调，并明确记录视频融合链路和实际外部 CAN 总线尚未完整上板的部分。

### 当前状态

- 已完成：C++11/CMake 工程、SocketCAN 接收、阻塞队列、信号解析、状态快照、告警生命周期、SQLite 存储、CAN 回放、故障快照、状态服务、Qt Dashboard、OpenCV 车道检测。
- 已验证：13 个后端自动化测试通过，覆盖队列、解析、状态管理、诊断、告警、SQLite、路由、回放和快照等模块。
- 上板记录：RK3568 上完成交叉编译、部署、`can0 loopback`、Qt 显示和摄像头资源冲突排查。
- 未完成边界：真实整车外部 CAN 总线、Gateway 侧完整视频融合上板、RK3568 到 PC 的 JPEG 视频传输仍需继续补齐。

### 核心链路

```text
SocketCAN / ECU Simulator
  -> BlockingQueue
  -> SignalParser
  -> VehicleStateManager
  -> AlarmManager / DiagnosticRuleEngine
  -> SQLiteStorage / FaultSnapshotRecorder
  -> StatusServer / Qt Dashboard

USB Camera
  -> OpenCV Lane Detection
  -> FusionStateManager
```

### 技术栈

| 模块 | 内容 |
|------|------|
| 平台 | RK3568 Linux、Ubuntu PC |
| 构建 | CMake、C++11、CTest |
| CAN | SocketCAN、vcan、can-utils、Python ECU 模拟器 |
| 存储 | SQLite 原始帧、解析信号、告警、快照 |
| 视觉 | OpenCV 车道线检测 |
| UI | Qt Dashboard、状态服务 |
| 验证 | 单元测试、集成测试、loopback 上板记录 |

### 系列文章

- [架构与构建：从需求到可运行的 CAN-Video 边缘网关](/2026/06/24/项目实战/Car_Gateway/car-gateway-01-architecture-and-build/)
- [SocketCAN 与 ECU 模拟](/2026/06/25/项目实战/Car_Gateway/car-gateway-02-socketcan-queue-simulator/)
- [信号解析与状态诊断](/2026/06/26/项目实战/Car_Gateway/car-gateway-03-signal-state-diagnostics/)
- [存储、路由、回放与快照](/2026/06/27/项目实战/Car_Gateway/car-gateway-04-storage-routing-replay-snapshot/)
- [车道检测与状态融合](/2026/06/28/项目实战/Car_Gateway/car-gateway-05-lane-detection-fusion/)
- [状态服务与 Qt Dashboard](/2026/06/29/项目实战/Car_Gateway/car-gateway-06-status-server-qt-dashboard/)
- [RK3568 上板联调](/2026/06/30/项目实战/Car_Gateway/car-gateway-07-rk3568-deployment/)

## Edge AI Retail：RK3568 边缘 AI 无人零售终端

### 项目背景

Edge AI Retail 是一个面向无人零售终端的 RK3568 Linux 边缘 AI 工程，目标是把摄像头采集、NPU 推理、Qt 终端显示、交易状态、本地存储、视频编码、后台通信、音频提示和运行监控整理到一个长期运行的端侧系统里。

当前项目已经完成可构建骨架、配置/日志/生命周期、V4L2 摄像头采集、Qt 预览界面、AI 推理抽象、RKNN detector 封装和模型转换问题记录。交易、数据库、H.264、TCP、ALSA 和后台系统仍按模块边界预留，未把规划内容伪装成已完成。

### 当前状态

- 已完成：C++17/CMake 终端工程、`AppContext` 生命周期、配置校验、日志、V4L2 采集、假摄像头测试、Qt 终端预览、AI worker、fake detector、RKNN detector 封装。
- 模型链路：完成 YOLO/ONNX 到 RKNN 的转换流程整理，定位单输出 INT8 量化导致类别分数归零的问题，改用 boxes/classes split 输出模型。
- 板端记录：RK3568 上记录 RKNN Runtime 1.3.0 与模型版本不匹配问题，升级到 2.3.2 后完成最小加载、推理和释放验证。
- 未完成边界：完整购物车交易、SQLite 交易存储、MPP H.264 编码、TCP 后台通信、ALSA 语音提示和后台管理系统仍需继续接入。

### 核心链路

```text
V4L2 Camera
  -> MMAP buffer / poll
  -> bounded subscriptions
  -> Qt Preview
  -> AI Worker
  -> RKNN Detector / Fake Detector
  -> Detection Overlay

Future modules
  -> TradeEngine
  -> SQLite
  -> H.264 / TCP
  -> ALSA / RuntimeMonitor
```

### 技术栈

| 模块 | 内容 |
|------|------|
| 平台 | RK3568 Linux、Ubuntu PC |
| 构建 | CMake、C++17、交叉编译 |
| 摄像头 | V4L2、MJPG/YUYV、MMAP、poll stop wake-up |
| UI | Qt Widgets、OpenCV 图像转换、eglfs/wayland/linuxfb |
| AI | YOLO、ONNX、RKNN Runtime、INT8 量化、NMS |
| 预留 | SQLite、MPP H.264、TCP、ALSA、Runtime Monitor |

### 系列文章

- [架构与构建：从项目计划到可构建终端骨架](/2026/08/04/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-01-architecture-build/)
- [V4L2 摄像头采集与 Qt 终端预览](/2026/08/05/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-02-camera-qt-preview/)
- [YOLO 商品检测到 RKNN NPU 部署](/2026/08/06/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-03-yolo-rknn-npu/)
- [交易状态、配置校验与本地数据边界](/2026/08/07/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-04-trade-config-database/)
- [视频编码、设备通信、音频提示与运行监控设计](/2026/08/08/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-05-video-network-audio-monitor/)
- [交叉编译、部署、Qt 显示与板端排障](/2026/08/09/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-06-rk3568-deploy-debug/)

## 后续实验计划

下面这些项目会作为后续专题实验推进。目前它们更偏学习路线和实验计划，等有源码、日志和复盘后再升级成完整项目档案。

## myTCP：轻量级 TCP 学习协议栈

### 项目定位

用 C 语言实现一个用于学习的轻量级 TCP 协议栈，重点理解 TCP 状态机、滑动窗口、重传、拥塞控制和定时器机制。

### 核心模块

| 模块 | 内容 |
|------|------|
| packet | IP/TCP 头部解析、校验和、序列号处理 |
| socket | 连接对象、状态机、收发缓冲区 |
| timer | 超时重传、TIME_WAIT、心跳检测 |
| congestion | 慢启动、拥塞避免、快速重传 |
| tools | pcap 回放、日志追踪、单元测试 |

### 下一步

- TCP 三次握手状态机实现
- 滑动窗口与 RingBuffer 设计
- 超时重传定时器设计
- 用 Wireshark 验证自定义协议栈行为

## led-driver：Linux GPIO 字符设备驱动

### 项目定位

实现一个基础但完整的 Linux GPIO LED 字符设备驱动，覆盖设备树、platform driver、字符设备注册、用户态控制和驱动调试。

### 核心能力

- 通过设备树描述 LED GPIO
- platform driver 匹配设备
- `open/read/write/ioctl` 控制 LED 状态
- 提供 sysfs 或 debugfs 状态观察入口
- 支持交叉编译和目标板部署

### 下一步

- 字符设备驱动最小闭环
- 设备树 GPIO 获取与错误处理
- ioctl 接口设计
- 驱动日志与崩溃定位

## rtos-demo：FreeRTOS 工程模板

### 项目定位

整理一个可复用的 FreeRTOS 工程模板，用于传感器采集、串口通信、按键事件、电机控制等小型 MCU 项目。

### 任务划分

| 任务 | 职责 |
|------|------|
| sensor_task | 周期采样、滤波、异常检测 |
| comm_task | 串口收发、协议解析、命令响应 |
| control_task | 状态机、电机/PWM 控制 |
| log_task | 异步日志输出，降低实时任务阻塞 |
| watchdog_task | 喂狗、任务心跳检查、故障恢复 |

### 下一步

- FreeRTOS 任务优先级设计
- 队列、事件组和任务通知怎么选
- 串口 DMA + 空闲中断接收框架
- 看门狗与任务心跳机制

## network-lab：Linux 网络调试实验

### 项目定位

搭建一组网络编程实验，用来验证 TCP 粘包、半包、Nagle、Keepalive、epoll、连接池和抓包分析。

### 实验清单

- echo server/client
- epoll 多连接服务端
- 长连接心跳与断线重连
- 自定义 TLV 协议解析
- tcpdump/Wireshark 抓包复盘

后续每个项目会逐步补上源码结构和文章链接。

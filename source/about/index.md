---
title: 关于我
date: 2026-04-27 00:00:00
type: about
---

## 关于我

<section class="x-about-brief">
  <div class="x-about-brief__main">
    <p class="x-about-brief__label">Embedded Software Candidate</p>
    <h2>把硬件、系统和日志都接进同一个可验证闭环</h2>
    <p>我更关注真实工程里的模块边界、异常路径、上板记录和长期维护成本。项目会标明已验证内容，也会把未完成边界写清楚。</p>
  </div>
  <div class="x-about-brief__side">
    <span>福州大学 · 物联网工程</span>
    <strong>嵌入式软件开发</strong>
    <span>STM32 / FreeRTOS / RK3568 Linux / C/C++</span>
  </div>
</section>

我是刘伟杰，福州大学（211）物联网工程专业 2023 级本科生（2023.9 - 2027.6），绩点 3.3，专业排名 15/59（前 20%）。求职方向为嵌入式软件开发工程师。

目前主要在整理和实践嵌入式方向的工程：STM32 固件、FreeRTOS 任务设计、LVGL 显示、传感器驱动、外部 Flash、OTA、低功耗以及 Linux/C/C++ 网络编程。最近的项目主线分为两类：一类是基于 STM32F4 的低功耗骑行数据边缘终端（RidePulse），覆盖 RTOS、传感器、UI、存储和 OTA；另一类是基于 RK3568 Linux 的边缘系统，包括 CAN-Video 车载边缘网关（Car Gateway）和边缘 AI 无人零售终端（RK3568 Edge AI Retail），重点放在 SocketCAN、SQLite、OpenCV、Qt、V4L2、RKNN、交叉编译和板端部署。

我写博客不是为了把概念堆满，而是想把一个问题拆成可以验证的小模块：先让硬件和最小代码跑起来，再补日志、状态机、异常处理和边界条件。相比只追求"能跑"，我更在意一个系统是否容易调试、容易复现问题、容易长期维护。

## 教育背景

| 时间 | 学校 | 专业 | 学位 | GPA / 排名 |
|------|------|------|------|-------------|
| 2023.9 - 2027.6 | 福州大学（211） | 物联网工程 | 本科 | 3.3 / 15/59（前 20%） |

**核心课程**：数字电路、模拟电路、计算机网络、操作系统原理、数据库原理、机器学习

**语言能力**：CET-6（500 分），能够独立阅读英文数据手册及技术文档

**竞赛经历**：
- 全国大学生电子设计竞赛 省二等奖
- 全国大学生数学建模竞赛 省二等奖

## 实习经历

**星网锐捷通讯有限公司** — 嵌入式通信软件开发实习生（2026.05 - 2026.08）

参与 SVMG8700 企业级 IP PBX 媒体网关项目（H.248 协议 / C / Rust）：
- AI 驱动自动化测试：基于 Dify 构建 Agent 工作流，完成 500+ 条自动化测试用例开发，使测试效率较传统手工方式提升 200%+，测试用例代码已合并进项目主分支并通过华为评审与验收
- 协议栈与日志系统开发：参与 H.248 协议栈及 MGW 异步日志模块开发，基于 eventfd + epoll 实现事件唤醒机制，通过优化批量写入与锁粒度使 CPU 效率提升 40%

## 专业技能

| 方向 | 具体能力 |
|------|----------|
| AI + 嵌入式 | 掌握 Dify 工作流与 RAG 技术，构建 AI 辅助平台优化知识库检索与任务编排 |
| MCU 与架构 | 熟悉 Bootloader 开发与 Cortex-M 系列芯片架构，掌握启动流程、向量表重定向及 Flash 分区管理 |
| C 语言 | 深入理解指针、内存管理与编译过程，熟悉队列、栈、链表等数据结构的编程应用 |
| 硬件设计 | 能够使用 Altium Designer、嘉立创等 EDA 软件，掌握电路原理图设计与 PCB 布局布线，可独立完成 2-6 层 PCB 设计 |
| 调试工具 | 熟练使用示波器、逻辑分析仪、低功耗测试仪、频谱分析仪等调试工具 |
| RTOS | FreeRTOS 任务划分、队列/事件组、中断协作、Tickless 低功耗 |
| 图形界面 | LVGL 页面组织、显示刷新、触摸输入、UI 与业务解耦 |
| 存储升级 | 外部 Flash、LittleFS、Ymodem OTA、双区备份、断点续传 |
| Linux / RK3568 | Ubuntu、GCC、CMake、GDB、交叉编译、SocketCAN、V4L2、Qt eglfs/wayland、RKNN Runtime、字符设备驱动、设备树 |
| 网络编程 | TCP/UDP、epoll、eventfd、协议解析、粘包拆包、tcpdump、Wireshark 抓包分析 |
| 版本控制 | Git、Markdown、Hexo |

## 项目经历

**基于 STM32F4 的低功耗骑行数据边缘终端**（2025.06 - 2026.02）

面向户外骑行场景，设计并实现一套低功耗、多传感器、带图形交互的嵌入式边缘终端：
- 设计高复用、低耦合的嵌入式分层架构，结合 FreeRTOS 特性优化执行效率（核心代码复用率提升 60%+）
- 主导 AHT21、MPU6050、按键等模块开发，参与 BMP280、EM7028 等 BSP 驱动编写（IIC/SPI），采用异步 IO、中断快进快出、AB Buffer 技术优化驱动加载速度与 CPU 利用率（CPU 占用率降低约 20%）
- 基于 FreeRTOS 规划多任务优先级，使用 LVGL + 按键实现流畅人机交互（响应延迟 ≤ 100ms）
- 通过栈回溯、Cmbacktrace 定位 HardFault 等异常，结合 RTT 日志与 Ozone 在线调试将异常定位时间缩短至 30 分钟内
- 推进低功耗设计：MCU 睡眠/停机模式 + FreeRTOS Tickless，通过 Systemview 分析线程关系实现局部启停（待机功耗降低 35%，续航提升至 7 天）
- 基于 LittleFS + W25Q64 实现数据持久化，设计双区备份 + Boot Manager 固件升级方案，支持 Ymodem + BLE 无线 OTA 及断电保护、断点续传

**RK3568 CAN-Video 车载边缘网关（Car Gateway）**（2026.06 - 2026.07）

面向 RK3568 Linux 平台，设计并实现一个轻量级车载边缘网关原型，用于接收、解析、存储和展示 CAN 车辆状态，并融合摄像头车道检测结果：
- 构建 C++11/CMake 模块化工程，按 `CanReceiver`、`BlockingQueue`、`SignalParser`、`VehicleStateManager`、`AlarmManager`、`SQLiteStorage`、`StatusServer`、`Qt Dashboard` 等模块拆分职责
- 基于 SocketCAN 和 Python ECU 模拟器搭建可复现测试环境，实现 CAN 帧接收、线程安全队列解耦、协议信号解析、车辆状态快照和 ECU 超时判断
- 设计告警生命周期和诊断规则，区分 active/recovered 状态，避免同一故障重复刷屏；结合 SQLite 保存原始帧、解析信号、告警记录和状态快照
- 接入 OpenCV 车道线检测与状态融合，将视觉侧 lane status 与 CAN 侧车辆状态合并，供本地 Qt Dashboard 和状态服务展示
- 完成 13 个后端自动化测试，覆盖队列、解析、状态管理、诊断、告警、SQLite、路由、回放和快照等关键模块
- 在 RK3568 上完成 `can0 loopback` 级别联调，记录交叉编译、部署、Qt 显示、SocketCAN、SQLite 和摄像头资源冲突等排障过程

项目文章：  
[Car Gateway 实战（一）—— 从需求到可运行的 CAN-Video 边缘网关](/2026/06/24/项目实战/Car_Gateway/car-gateway-01-architecture-and-build/)

**RK3568 边缘 AI 无人零售终端（Edge AI Retail）**（2026.08 - 至今）

面向无人零售终端场景，设计一套运行在 RK3568 Linux 上的边缘 AI 终端工程，目标是完成“采集—推理—显示—交易—存储—传输—监控”的端侧闭环：
- 使用 C++17/CMake 搭建 `edge_retail_terminal` 工程，按 `app/common/camera/ai/video/network/trade/database/audio/ui/monitor` 拆分模块，并通过 `ENABLE_QT`、`ENABLE_RKNN`、`ENABLE_MPP` 隔离 PC 和板端依赖
- 实现 `AppContext` 生命周期管理，支持配置加载、日志初始化、SIGINT/SIGTERM 停止、Qt 事件循环接入、模块按依赖顺序启动和反向释放
- 实现 V4L2 摄像头采集链路：自动扫描 `/sys/class/video4linux`、校验 capture+streaming 能力、MJPG/YUYV 格式协商、MMAP buffer 管理、`poll()` 等帧和 pipe 停止唤醒
- 设计有界订阅队列，UI 预览和 AI 推理分别消费同一摄像头源；实时链路保最新帧并统计丢帧，避免摄像头帧在低推理帧率下无限堆积
- 基于 Qt Widgets + OpenCV 实现终端预览界面，支持 MJPEG/YUYV 到 `QImage` 的转换、检测框绘制、摄像头状态、AI FPS、P95 推理延迟、错误信息和全屏显示
- 完成 YOLO 商品检测模型的 RKNN 转换流程整理，定位单输出 `1x14x8400` INT8 量化导致类别分数归零的问题，改用 boxes/classes split 输出模型，并记录 RKNN Runtime 1.3.0 到 2.3.2 的板端兼容性排障
- 预留交易状态机、SQLite 本地数据、H.264 视频编码、TCP 设备通信、ALSA 语音提示和运行监控模块边界，当前已明确区分已实现链路和业务占位部分

项目文章：  
[RK3568 边缘 AI 无人零售系统（一）—— 从项目计划到可构建终端骨架](/2026/08/04/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-01-architecture-build/)

## 我现在常用的环境

| 类型 | 工具/平台 |
|------|-----------|
| MCU | STM32F411、STM32CubeMX、STM32 HAL |
| RTOS/UI | FreeRTOS、LVGL、GuiGuider |
| IDE/调试 | Keil MDK、J-Link/ST-Link、Ozone、RTT、Systemview |
| 存储/升级 | W25Q 系列外部 Flash、LittleFS、Ymodem OTA |
| EDA | Altium Designer、嘉立创 EDA |
| Linux | Ubuntu、GCC、CMake、Makefile、GDB、SocketCAN、V4L2、Qt、OpenCV、RKNN Runtime、tcpdump、Wireshark |
| 代码管理 | Git、Markdown、Hexo |

## 这个博客会写什么

这里会沉淀几类内容：

- **项目实战**：从需求、硬件接口、软件架构到调试记录的全流程
- **技术笔记**：MCU、Linux、网络编程中的关键概念与工程实践
- **踩坑复盘**：记录那些"看起来很小，但会卡一天"的问题，比如任务没喂狗、Flash 挂载失败、UI 刷新卡顿、传感器采样频率不合理
- **工具方法**：调试器、抓包工具、日志系统、构建脚本的使用经验

## 我的工程偏好

- **接口清晰**：模块之间少耦合，状态和错误码可追踪
- **日志可用**：关键路径必须能定位输入、输出、耗时和失败原因
- **先验证再优化**：先做最小闭环，再逐步补性能和边界
- **尊重硬件**：时序、电平、供电、干扰和温度都可能是 bug 的一部分
- **不假装完成**：项目还在改造中的地方会标出来，已经验证的地方会写清楚验证方法

## 联系方式

- GitHub: [xthba11](https://github.com/xthba11)
- Email: 2751696022@qq.com
- 个人网站: [https://xthba11.github.io](https://xthba11.github.io)

欢迎交流 STM32、FreeRTOS、LVGL、传感器驱动、RK3568、Linux 驱动、网络协议、边缘 AI 部署和工程调试经验。

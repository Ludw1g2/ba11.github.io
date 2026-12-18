---
title: Bicycle Watch 项目面试指南（二）—— LVGL、传感器、Flash、OTA、低功耗与看门狗
date: 2026-01-05 10:00:00
categories:
  - 项目实战
  - 面试指南
tags:
  - Bicycle Watch
  - LVGL
  - LittleFS
  - OTA
  - 看门狗
  - 面试
description: 面向智能自行车码表项目的深入追问整理，覆盖 LVGL 线程安全、传感器动态采样、I2C/SPI 抽象、LittleFS、Ymodem OTA、STOP 低功耗、软件看门狗和骑行业务表达。
hide: true
index: false
sitemap: false
robots: noindex
cover: false
top_img: false
---

> 这篇承接 Bicycle Watch 项目面试指南第一篇，重点整理面试官深挖时最容易问到的模块：LVGL、传感器、外部 Flash、OTA、低功耗、看门狗和骑行业务。

## 1. LVGL 和业务数据怎么同步

面试官常问：

```text
LVGL 是线程安全的吗？传感器任务怎么把数据同步到 UI？
```

推荐回答：

```text
LVGL 对象操作一般要求集中在同一个 UI 线程里，所以我没有让传感器任务直接改 label、arc、meter 这些控件。项目里做了两层同步：页面切换时，LVGL port 层发送 ui_state_t 到队列；传感器任务根据页面状态调整采样频率，并把采样结果更新到系统状态和 UI 缓存；LVGL 任务只读缓存刷新界面。
```

可以按路径讲：

```text
LVGL 页面 enter 函数
  -> 发送 ui_state_t 到 g_ui_event_queue
  -> sensor_polling_task 接收页面状态
  -> 动态调整温湿度/气压/心率采样周期
  -> 更新 g_system_status 和 g_lvgl_data
  -> LVGLTask 刷新控件
```

为什么这样设计：

- LVGL 控件操作集中，避免多线程访问 UI 对象。
- 传感器任务只负责生产数据，不关心具体控件。
- UI 刷新不直接访问 I2C/SPI，界面不会被慢外设卡住。
- 页面进入后才提高对应传感器频率，可以省电。

诚实加分点：

```text
当前 g_system_status 有 mutex 保护，但 g_lvgl_data 如果以后扩展成较大的结构体，最好也加专用 mutex 或双缓冲，避免读写不一致。
```

## 2. 传感器采样频率怎么定

推荐回答：

```text
采样频率不是统一写死，而是跟传感器物理特性、页面需求、算法需求和功耗绑定。温湿度变化慢，可以低频；心率和气压在对应页面需要实时反馈，可以提高频率；轮速用外部脉冲事件驱动，不靠高频轮询 GPIO。
```

可以这样展开：

| 数据 | 采样策略 | 面试解释 |
|---|---|---|
| 温湿度 | 默认 10s，主表盘可更低频 | 变化慢，高频采样意义不大 |
| 气压/海拔 | 页面内提高频率 | 用户看海拔/气压时需要及时反馈 |
| 心率 | 心率页面提高采样频率 | PPG 波形需要一定采样密度 |
| 轮速 | 脉冲事件驱动，任务周期计算 | 比固定轮询更省电，也不容易漏脉冲 |

追问：心率为什么不是 1Hz？

```text
如果只是显示最终 BPM，1Hz 好像够；但心率算法要从 PPG 原始波形里找峰值，原始采样必须更密。项目里在心率页面提高采样频率，是为了让算法有足够时间分辨率。
```

追问：怎么避免采样任务空转？

```text
任务在不需要采样时可以阻塞等待 UI 事件；进入需要采样的页面后，再按 tick 差值判断是否到达各传感器采样周期。这样不会一直无意义轮询。
```

## 3. I2C/SPI 为什么要抽象

面试官常问：

```text
为什么不直接在传感器驱动里调用 HAL_I2C 或 HAL_SPI？
```

推荐回答：

```text
我在 MCU platform 层封装了 I2C/SPI port，上层驱动只调用统一接口，不直接依赖 hi2c1、hspi1 或具体 GPIO。这样换总线、换芯片、加 DMA、加互斥锁、做超时恢复，都集中在 port 层处理。
```

I2C 可以讲：

- 用 bus enum 区分不同 I2C 总线。
- port 结构体保存 HAL handle、软件 I2C 引脚、模式、mutex。
- `core_i2c_write/read/mem_write/mem_read` 统一封装。
- 传感器 I2C 和触摸 I2C 可以用宏映射到不同总线。

SPI 可以讲：

- 用 bus enum 区分 SPI 总线。
- port 结构体保存 SPI handle、CS GPIO、timeout、mutex。
- 片选拉低/拉高统一封装。
- Flash、LCD 等共享 SPI 时必须串行访问。

诚实加分点：

```text
我会说明正式版本应恢复 I2C port 中的 mutex lock/unlock，并补 bus recovery，比如 I2C 超时后重新初始化外设或释放被拉低的 SCL/SDA。
```

## 4. LittleFS 为什么适合 W25Q 外部 Flash

推荐回答：

```text
W25Q 这种 NOR Flash 按页编程、按 sector 擦除，擦写寿命有限，而且可能遇到断电。LittleFS 适合 MCU 上的小型 Flash 文件系统，它有掉电一致性、磨损均衡和较低 RAM 占用，适合保存配置、日志、骑行记录这类小文件。
```

项目里可以这样讲：

```text
LittleFS port 把 read/prog/erase/sync 映射到底层 W25Q wrapper，block size 设成 4096，对应 4KB sector。挂载时如果失败，会 format 后重新 mount，并通过 boot_count 这类小文件做读写验证。
```

为什么不用裸地址？

```text
裸地址适合 OTA 固件这种大块顺序写，但不适合配置和记录。否则要自己处理索引、搬移有效数据、掉电恢复、版本管理和磨损均衡。
```

为什么不用 FATFS？

```text
FATFS 更适合 SD 卡、U 盘这类块设备；LittleFS 更贴近裸 NOR Flash，掉电一致性和磨损均衡更适合 MCU 场景。
```

注意不要说过头：

```text
LittleFS 不是保证任何业务数据都不丢，而是保证文件系统结构更不容易损坏。正在写的最后一条记录仍可能回到上一个一致状态。
```

## 5. OTA 断电怎么保护

面试官问 OTA，重点不是“我能升级”，而是“升级失败还能不能活”。

推荐回答：

```text
我的 OTA 思路是先下载到外部 Flash，校验或标记成功后，再让 Bootloader 或升级流程更新内部 App 区。不能一边接收一边覆盖正在运行的 App，否则中途断电就可能变砖。
```

项目流程：

```text
WaitReqDownload
  -> OtaDownload
  -> WaitReqUpdate
  -> OtaEnd
  -> NVIC_SystemReset()
```

断电分阶段讲：

| 阶段 | 断电影响 | 恢复策略 |
|---|---|---|
| 下载中 | 外部 Flash 里数据不完整 | 内部旧 App 还在，重启后重新下载 |
| 下载完成但未写标志 | 有固件但没有升级请求 | 继续运行旧 App |
| 写 AppInfo 标志时 | 标志可能只写一半 | 用值和反码校验，失败就不升级 |
| 搬运内部 Flash 时 | 风险最高 | 完整方案应使用 A/B 区、CRC 和回滚 |

可以主动补完整产品方案：

```text
固件头包含 magic、version、size、crc32、target board；下载后校验外部 Flash 整包 CRC；Bootloader 搬运后再校验内部 App；新 App 首次启动后写运行成功标志；如果连续启动失败，回滚到旧版本或进入安全模式。
```

## 6. 低功耗怎么讲

推荐回答：

```text
项目里低功耗不是简单调用 HAL_PWR_EnterSTOPMode，而是有独立 LowPower_Thread。它等待休眠请求，进入 STOP 前暂停 HAL Tick、清 pending、暂停 SysTick，并暂停软件看门狗监控；唤醒后恢复 SysTick 和 HAL Tick，重新配置系统时钟，再恢复看门狗并通知其它任务。
```

关键点：

- 进入 STOP 前暂停 SysTick，否则 1ms tick 可能马上唤醒 CPU。
- STOP 唤醒后要重新配置系统时钟，否则串口、SPI、I2C 时序可能异常。
- 进入低功耗前要暂停软件看门狗，否则所有任务不调度会被误判卡死。
- 唤醒后立即 resume + feed，避免边界误判。

追问：低功耗和实时任务冲突怎么办？

```text
不能强行睡。应该先判断系统是否 idle：OTA 中、Flash 写入中、骑行记录同步中、关键传感器采样窗口内都不进入 STOP。后续可以做电源管理状态机，汇总每个模块的 busy/idle 状态再决定睡眠深度。
```

## 7. 看门狗怎么避免误复位

推荐回答：

```text
我没有让每个任务直接喂硬件狗，而是做了软件看门狗集中监控。各任务注册自己的 timeout，正常运行时 feed；看门狗任务检查所有 active 任务都健康，才刷新硬件 IWDG。这样可以避免一个任务卡死但另一个任务还在喂狗，把故障掩盖掉。
```

项目机制：

| 机制 | 用途 |
|---|---|
| `watchdog_register()` | 任务进入关键循环前注册 |
| `watchdog_feed()` | 正常运行时刷新自己的心跳 |
| `watchdog_unregister()` | 长时间阻塞等待前注销 |
| `watchdog_pause()/resume()` | 低功耗期间暂停/恢复监控 |
| RTC backup register | 记录 IWDG reset 次数，连续失败进入 safe mode |

追问：OTA 等待用户确认时会不会被狗咬？

```text
不应该。等待用户确认是正常阻塞，不是任务卡死。这种阶段应该 unregister 或放宽 timeout，等真正进入下载/写入关键流程时再注册监控。
```

## 8. 外部 Flash 管理怎么设计

推荐回答：

```text
外部 Flash 是共享资源，LVGL 资源、OTA 数据、LittleFS 都可能访问，所以我不让多个业务任务随意直接操作 W25Q，而是集中到 storage_manager_task 和 port 层。通过 mutex 保护 Flash 访问，通过事件组区分 OTA/LVGL 等请求类型，通过信号量通知请求方操作完成。
```

可以用这个流程讲：

```text
业务任务发起 Flash 请求
  -> 获取 extern_flash_mutex
  -> 设置地址、长度、buffer
  -> 设置 EVENT_OTA 或 EVENT_LVGL
  -> 等待 ExtFlashSema
  -> Flash 任务执行读写擦
  -> 释放信号量
  -> 请求方继续运行
```

诚实加分点：

```text
当前用全局变量传地址、长度、指针，适合单请求串行模型。后续可以改成 flash_request_t 结构体队列，让多个请求排队，并能返回错误码。
```

## 9. 自行车码表业务怎么体现

面试官可能会问：

```text
这个项目和普通智能手表有什么区别？
```

推荐回答：

```text
它不只是显示时间和传感器数据，还实现了自行车码表业务：轮速传感器脉冲计算速度，根据轮径累计距离，骑行状态机管理 ready/riding/paused/summary，低速持续一段时间自动暂停，并统计当前速度、总距离、最大速度、平均速度和运动时间。
```

速度计算可以这样说：

```text
轮速脉冲到来时记录当前 tick 和两次脉冲间隔，并做 80ms 消抖。速度任务每 50ms 计算速度，轮周长默认 2096mm。每个有效脉冲增加一个轮周长，速度公式是 wheel_m * 1000 / interval_ms，再乘 3.6 得到 km/h。如果 3s 没有新脉冲，就认为速度为 0。
```

平均速度怎么讲：

```text
平均速度用总距离除以移动时间，不是除以系统运行时间。自动暂停时 moving_ms 不继续累计，这样休息时间不会拉低平均速度。
```

## 10. 面试时建议避开的坑

- 不要说“LVGL 多线程随便调用”。应该说：LVGL 对象操作集中在 UI 任务，其他任务通过队列/缓存同步。
- 不要说“LittleFS 保证任何数据都不丢”。应该说：它保证文件系统一致性，最后一次未提交数据可能丢。
- 不要说“看门狗就是定时喂一下”。应该强调：只有所有注册任务健康，监控任务才喂硬件狗。
- 不要说“OTA 断电绝对没问题”。应该分阶段讲断电影响，并说明 CRC/回滚是完整方案。
- 不要说“采样越快越好”。应该强调功耗、总线压力、算法需求和用户感知的平衡。

## 11. 一分钟总结

```text
这个项目最能体现工程能力的地方，是多个异步模块的协调。UI 会切页面，传感器要动态采样，Flash 写入会阻塞，OTA 要考虑断电，低功耗会暂停 tick，看门狗又要区分真的卡死和正常等待。所以我重点做了任务拆分、资源统一配置、共享资源互斥、状态机和监控机制。
```

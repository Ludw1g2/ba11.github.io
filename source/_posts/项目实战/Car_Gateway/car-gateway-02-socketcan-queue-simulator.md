---
title: Car Gateway 实战（二）—— SocketCAN、线程安全队列与 Python ECU 模拟器
date: 2026-06-25 10:00:00
categories:
  - 项目实战
  - Car_Gateway
tags:
  - SocketCAN
  - vcan
  - 生产者消费者
  - Python
  - ECU模拟
description: 从 vcan 环境开始实现 CAN RAW Socket、可安全停止的接收线程、有界阻塞队列和四 ECU 模拟器，并完成真实总线式联调。
---

> **系列导航：** [架构与构建](/2026/06/24/项目实战/Car_Gateway/car-gateway-01-architecture-and-build/) → SocketCAN 与 ECU 模拟（本文） → [信号解析与状态诊断](/2026/06/26/项目实战/Car_Gateway/car-gateway-03-signal-state-diagnostics/) → [存储、路由、回放与快照](/2026/06/27/项目实战/Car_Gateway/car-gateway-04-storage-routing-replay-snapshot/) → [车道检测与状态融合](/2026/06/28/项目实战/Car_Gateway/car-gateway-05-lane-detection-fusion/) → [状态服务与 Qt Dashboard](/2026/06/29/项目实战/Car_Gateway/car-gateway-06-status-server-qt-dashboard/) → [RK3568 上板联调](/2026/06/30/项目实战/Car_Gateway/car-gateway-07-rk3568-deployment/)

## 1. 本篇链路

```text
Python Engine ECU  0x100 / 100 ms ─┐
Python Body ECU    0x101 / 200 ms ─┼─ vcan0
Python BMS ECU     0x102 / 500 ms ─┤    │
Diagnosis ECU      0x200 / event  ─┘    ▼
                                   CanReceiver
                                        │ callback
                                        ▼
                              BlockingQueue<CanFrame>
                                        │
                                        ▼
                                    解析线程
```

这一层不讨论业务告警，只保证报文完整、顺序可控、过载可观察、程序能退出。

## 2. 创建 vcan0 和 vcan1

```bash
sudo modprobe vcan

sudo ip link add dev vcan0 type vcan
sudo ip link add dev vcan1 type vcan
sudo ip link set up vcan0
sudo ip link set up vcan1

ip -details link show vcan0
ip -details link show vcan1
```

工程提供幂等脚本：

```bash
bash scripts/setup_vcan.sh
```

测试工具：

```bash
candump vcan0
cansend vcan0 100#40063C7800000000
```

`100#...` 中 `100` 是十六进制 CAN ID，后面是 8 字节数据。

## 3. 定义内部统一 CanFrame

Linux `struct can_frame` 缺少项目需要的接口名和毫秒时间戳，因此转成值对象：

```cpp
struct CanFrame {
    std::string ifname;
    std::uint32_t can_id{0};
    std::uint8_t dlc{0};
    std::uint8_t data[8]{};
    std::uint64_t timestamp_ms{0};
};
```

这个对象不持有文件描述符和外部内存，可以安全复制进队列、数据库和故障环形缓存。

## 4. 打开 CAN RAW Socket

核心步骤：

```cpp
socket_fd_ = ::socket(PF_CAN, SOCK_RAW, CAN_RAW);

ifreq request{};
std::strncpy(request.ifr_name, ifname.c_str(), IFNAMSIZ - 1);
::ioctl(socket_fd_, SIOCGIFINDEX, &request);

sockaddr_can address{};
address.can_family = AF_CAN;
address.can_ifindex = request.ifr_ifindex;

::bind(
    socket_fd_,
    reinterpret_cast<sockaddr*>(&address),
    sizeof(address));
```

失败路径必须关闭已创建的 fd，并恢复为 `-1`。否则反复打开不存在接口会泄露描述符。

## 5. 为什么接收线程用 poll，而不是阻塞 read

直接 `read()` 会永久等待下一帧。用户按 Ctrl+C 后，主线程把 `running=false`，接收线程仍卡在 `read()`，`join()` 无法返回。

项目采用 200 ms 的 `poll()`：

```cpp
pollfd descriptor{};
descriptor.fd = socket_fd_;
descriptor.events = POLLIN;

while (running_) {
    const int result = ::poll(&descriptor, 1, 200);
    if (result < 0) {
        std::perror("poll");
        break;
    }
    if (result == 0) {
        continue;
    }

    can_frame raw{};
    const ssize_t size = ::read(socket_fd_, &raw, sizeof(raw));
    if (size != static_cast<ssize_t>(sizeof(raw))) {
        continue;
    }

    CanFrame frame;
    frame.can_id = raw.can_id & CAN_EFF_MASK;
    frame.dlc = std::min<std::uint8_t>(raw.can_dlc, 8);
    std::copy_n(raw.data, frame.dlc, frame.data);
    frame_callback_(frame);
}
```

`CAN_EFF_MASK` 去掉 Linux 在 `can_id` 高位携带的帧类型标志。当前项目使用经典 CAN，DLC 最大 8。

停止顺序：

```cpp
running_ = false;
receive_thread_.join();
::close(socket_fd_);
```

先 join 再 close，避免接收线程仍使用已释放 fd。

## 6. 用有界队列解耦接收和解析

接收线程不应该：

- 打印大量日志；
- 解析协议；
- 写 SQLite；
- 判断告警；
- 更新 Qt。

它只把帧放进：

```cpp
BlockingQueue<CanFrame> queue(
    4096,
    QueueOverflowPolicy::DropOldest);
```

队列支持三种满载策略：

```cpp
enum class QueueOverflowPolicy {
    BlockProducer,
    DropNewest,
    DropOldest
};
```

CAN 实时状态更关心最新值，因此主链路选择 `DropOldest`。审计日志若要求每帧不丢，则不能沿用该策略，应提高处理能力或使用专门持久化通道。

关键语义：

- `push()` 与 `pop()` 用 mutex 保护；
- 空队列消费者用 condition variable 休眠；
- `stop()` 唤醒全部等待线程；
- stop 后拒绝新数据，但允许消费剩余数据；
- 记录 `dropped_count` 和 `high_watermark`。

消费者：

```cpp
CanFrame frame;
while (queue.pop(frame)) {
    // parse / store / state update
}
```

退出：

```cpp
receiver.stop();
queue.stop();
parser_thread.join();
```

先停止生产者，再停止队列，避免生产者继续向已停止队列写入。

## 7. 设计四类 CAN 协议

| ECU | CAN ID | 周期 | 载荷 |
|---|---:|---:|---|
| Engine | `0x100` | 100 ms | RPM、车速、水温 |
| Body | `0x101` | 200 ms | 车门、转向灯、档位 |
| BMS | `0x102` | 500 ms | 电压、电池温度 |
| Diagnosis | `0x200` | 事件 | DTC |

Engine 载荷：

```text
Byte0..1: engine_rpm_raw, little endian, rpm = raw × 0.25
Byte2: vehicle_speed, km/h
Byte3: coolant_temp_raw, ℃ = raw - 40
```

编码：

```python
def encode_engine_data(engine_rpm, vehicle_speed, coolant_temp):
    engine_rpm_raw = int(engine_rpm * 4)
    return bytes([
        engine_rpm_raw & 0xFF,
        (engine_rpm_raw >> 8) & 0xFF,
        int(vehicle_speed),
        int(coolant_temp + 40),
        0, 0, 0, 0,
    ])
```

Body 的 Byte0 使用位域：

```text
bit0 left_front_door
bit1 right_front_door
bit2 left_turn_signal
bit3 right_turn_signal
Byte1 gear: 0/P, 1/R, 2/N, 3/D
```

BMS：

```text
Byte0..1 battery_voltage_raw, V = raw × 0.1
Byte2 battery_temp_raw, ℃ = raw - 40
```

Diagnosis：

```text
Byte0..1 dtc_code, little endian
```

## 8. Python 模拟器的线程协作

`run_all.py` 创建共享 `threading.Event`：

```python
stop_event = threading.Event()

threads = [
    Thread(target=run_engine, args=(stop_event, interface)),
    Thread(target=run_body, args=(stop_event, interface)),
    Thread(target=run_bms, args=(stop_event, interface)),
]

for thread in threads:
    thread.start()
```

每个 ECU 使用 `python-can`：

```python
bus = can.Bus(interface="socketcan", channel=interface_name)
message = can.Message(
    arbitration_id=0x100,
    data=encode_engine_data(...),
    is_extended_id=False,
)
bus.send(message)
```

模拟器必须同时支持：

- `--interface vcan0`；
- `--duration 10` 到时退出；
- Ctrl+C；
- 事件触发 DTC；
- `finally` 中 shutdown Bus；
- 不依赖 vcan 的 Fake Bus 自动测试。

## 9. 联调步骤

终端 A：

```bash
candump -tz vcan0
```

终端 B：

```bash
./build/vehicle_gateway -i vcan0
```

终端 C：

```bash
python3 simulator/run_all.py \
  --interface vcan0 \
  --duration 10 \
  --dtc-code 0x1234
```

手工帧：

```bash
cansend vcan0 100#40063C7800000000
cansend vcan0 101#0803000000000000
cansend vcan0 102#7A00410000000000
cansend vcan0 200#3412000000000000
```

验收：

- `candump` 能看到四种 ID；
- Gateway 日志 ID、DLC、Data 正确；
- 终止模拟器后所有 Python 线程退出；
- Ctrl+C 后 C++ 接收线程在 poll 超时内退出；
- 队列 dropped 为 0；
- 不存在接口时程序输出错误并返回非零。

## 10. 自动化测试

```bash
ctest --test-dir build -R \
  "blocking_queue_test|simulator_test" \
  --output-on-failure
```

需要真实 vcan：

```bash
bash 自动化测试用例/SocketCAN接收模块/run_tests.sh --require-vcan
bash "自动化测试用例/Python ECU模拟器模块/run_tests.sh" --require-vcan
```

这里的 `SKIP` 不是通过。CI 没有 `CAP_NET_ADMIN` 时可以跳过 vcan 用例；本机验收必须使用 `--require-vcan`。

下一篇把这些原始帧转换成统一信号，并解决同帧原子更新、ECU 超时、信号跳变与冲突诊断。


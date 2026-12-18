---
title: RK3568 边缘 AI 无人零售系统（六）—— 交叉编译、部署、Qt 显示与板端排障
date: 2026-08-09 10:00:00
categories:
  - 项目实战
  - RK3568_Edge_AI_Retail
tags:
  - RK3568
  - 交叉编译
  - Qt
  - eglfs
  - RKNN
description: 整理 RK3568 无人零售终端从 PC 构建到板端部署的完整命令，包括工具链、部署目录、Qt eglfs/wayland/linuxfb、触屏、原系统 UI 处理、摄像头和 RKNN Runtime 排障。
cover: /img/covers/articles/rk3568-retail-06-rk3568-deploy-debug.png
top_img: /img/covers/articles/rk3568-retail-06-rk3568-deploy-debug.png
---

> **系列导航：** [架构与构建](/2026/08/04/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-01-architecture-build/) → [V4L2 摄像头与 Qt 终端预览](/2026/08/05/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-02-camera-qt-preview/) → [YOLO 到 RKNN 的模型部署](/2026/08/06/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-03-yolo-rknn-npu/) → [交易、配置与本地数据边界](/2026/08/07/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-04-trade-config-database/) → [视频、网络、音频与运行监控](/2026/08/08/项目实战/RK3568_Edge_AI_Retail/rk3568-retail-05-video-network-audio-monitor/) → RK3568 交叉编译、部署与板端排障（本文）

## 1. 本篇目标

这篇整理板端落地相关内容：

- PC 最小构建；
- RK3568 交叉编译；
- 部署到 `/opt/rk3568_retail`；
- Qt 显示平台选择；
- DSI/HDMI、触屏、系统 UI 冲突处理；
- 摄像头节点排查；
- RKNN Runtime 版本排查；
- 回滚和验证边界。

这部分来自工程中的：

```text
docs/rk3568_build_and_deploy.md
docs/qt_display_rk3568.md
docs/reports/rknn_conversion_report.md
scripts/build_pc.sh
scripts/build_rk3568.sh
scripts/deploy_rk3568.sh
scripts/run_terminal.sh
```

## 2. PC 最小构建

PC 最小构建用于验证代码结构，不依赖板端 Qt/RKNN/MPP：

```bash
scripts/build_pc.sh
```

等价 CMake：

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

测试：

```bash
ctest --test-dir build-pc --output-on-failure
```

当前文档记录的期望：

```text
smoke_startup passed
unit_config passed
unit_camera_capture passed
100% tests passed
```

最小启动：

```bash
build-pc/edge_retail_terminal --config config/device.json --run-once
```

这一步验证的是配置、日志和生命周期，不验证 Qt 摄像头。

## 3. PC Qt 冒烟

PC 安装 Qt 5 Widgets 和 OpenCV 后，可以验证 UI：

```bash
ENABLE_QT=ON scripts/build_pc.sh
APP_ARGS="--config config/device.json" \
scripts/run_terminal.sh pc --platform wayland --fullscreen
```

PC 上没有摄像头时也有价值：

- 窗口能启动；
- 摄像头错误能显示；
- 页面能切换；
- 退出能释放线程。

如果 PC 有 USB 摄像头，可以把配置中的 `device_node` 改为具体节点：

```json
"device_node": "/dev/video0"
```

或保持：

```json
"device_node": "auto"
```

让程序自动扫描。

## 4. RK3568 交叉工具链

工具链根目录：

```bash
export RK3568_TOOLCHAIN_ROOT=/opt/rk3568/buildroot/output/host
```

编译器前缀：

```text
aarch64-buildroot-linux-gnu-
```

工具链文件会使用：

```text
$RK3568_TOOLCHAIN_ROOT/bin/aarch64-buildroot-linux-gnu-gcc
$RK3568_TOOLCHAIN_ROOT/bin/aarch64-buildroot-linux-gnu-g++
```

sysroot 不手动写死，而是由编译器查询：

```bash
$RK3568_TOOLCHAIN_ROOT/bin/aarch64-buildroot-linux-gnu-gcc -print-sysroot
```

如果 `RK3568_TOOLCHAIN_ROOT` 没设置，脚本应直接报错：

```text
error: RK3568_TOOLCHAIN_ROOT is not set.
```

这种早失败比 CMake 走到一半才出现一堆找不到头文件的错误更好排查。

## 5. RK3568 构建

执行：

```bash
scripts/build_rk3568.sh
```

当前 RK3568 终端构建默认：

```text
BUILD_TERMINAL=ON
BUILD_TESTS=OFF
BUILD_TOOLS=OFF
ENABLE_QT=ON
ENABLE_RKNN=OFF
ENABLE_MPP=OFF
```

也就是说，默认板端终端先构建 Qt 摄像头预览，不强制启用 RKNN 和 MPP。这样可以先验证显示和摄像头，再逐步打开 NPU。

构建后检查：

```bash
file build-rk3568/edge_retail_terminal
readelf -d build-rk3568/edge_retail_terminal
```

期望：

```text
ELF 64-bit LSB executable, ARM aarch64
NEEDED 包含 Qt5Widgets、Qt5Gui、Qt5Core、OpenCV
```

如果产物是 x86-64，说明没有走交叉工具链。

## 6. 部署

环境变量：

```bash
export RK3568_HOST=192.168.1.50
export RK3568_USER=root
export RK3568_DEPLOY_DIR=/opt/rk3568_retail
```

执行：

```bash
scripts/deploy_rk3568.sh
```

部署内容：

```text
build-rk3568/edge_retail_terminal -> /opt/rk3568_retail/bin/
config/                              -> /opt/rk3568_retail/config/
assets/models/                       -> /opt/rk3568_retail/assets/models/
assets/labels/                       -> /opt/rk3568_retail/assets/labels/
assets/audio/                        -> /opt/rk3568_retail/assets/audio/
```

部署脚本有一个很重要的保护：不会复制 `data/`，并排除 SQLite 数据库文件：

```text
*.db
*.db-*
*.sqlite
*.sqlite-*
*.sqlite3
*.sqlite3-*
```

这能避免每次部署把板端已经产生的交易数据覆盖掉。

## 7. 板端直接运行

部署后：

```bash
ssh root@$RK3568_HOST
cd /opt/rk3568_retail
./bin/edge_retail_terminal --config config/device.json --fullscreen
```

也可以通过脚本远程运行：

```bash
scripts/run_terminal.sh rk3568 \
  --platform eglfs \
  --output dsi \
  --fullscreen \
  --stop-system-ui
```

脚本会打印显示参数，例如：

```text
qt_display: QT_QPA_PLATFORM=eglfs output=dsi fullscreen=1 stop_system_ui=1
```

这行应该保存到板端测试记录，因为它说明本次到底用的什么显示后端、什么输出和什么旋转。

## 8. Qt 显示模式

常用模式：

| 模式 | 用途 |
|---|---|
| `eglfs` | 独占 DRM/KMS 显示，适合嵌入式终端 |
| `wayland` | 系统已有 compositor，应用作为普通窗口 |
| `linuxfb` | EGL 不通时的 framebuffer 兜底 |

DSI 常用：

```bash
scripts/run_terminal.sh rk3568 \
  --platform eglfs \
  --output dsi \
  --fullscreen \
  --stop-system-ui
```

HDMI 常用：

```bash
scripts/run_terminal.sh rk3568 \
  --platform eglfs \
  --output hdmi \
  --fullscreen \
  --stop-system-ui
```

Wayland：

```bash
scripts/run_terminal.sh rk3568 \
  --platform wayland \
  --output hdmi \
  --fullscreen
```

linuxfb：

```bash
scripts/run_terminal.sh rk3568 \
  --platform linuxfb \
  --output dsi \
  --fullscreen \
  --stop-system-ui
```

## 9. 触屏参数

显式指定触屏：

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

对应环境变量：

```bash
export QT_QPA_GENERIC_PLUGINS=evdevtouch
export QT_QPA_EVDEV_TOUCHSCREEN_PARAMETERS=/dev/input/event2:rotate=90
```

如果触屏在系统里表现为鼠标，可以改：

```bash
export QT_QPA_GENERIC_PLUGINS=evdevmouse
export QT_QPA_EVDEV_MOUSE_PARAMETERS=/dev/input/event2
```

如果镜像只带 tslib：

```bash
export QT_QPA_GENERIC_PLUGINS=tslib
export TSLIB_TSDEVICE=/dev/input/event2
```

查触屏节点：

```bash
grep -n -E 'Name=|Handlers=|EV=|ABS=' /proc/bus/input/devices
ls -l /dev/input/event*
```

找名称包含 `touch`、`gt9xx`、`goodix`、`ft5x06`、`ili`、`ts` 的设备。

## 10. 原系统 UI 冲突

板端常见问题：Qt eglfs 程序启动了一瞬间，然后被原 launcher 或 Android UI 覆盖。

脚本提供：

```bash
--stop-system-ui
```

会尝试停止：

```text
weston
launcher
display-manager
bootanim / bootanimation
surfaceflinger
systemui
```

默认不停止 `zygote`，避免 Android 用户空间连带影响网络或 SSH。只有确认必须停 Android 框架时，才设置：

```bash
export EDGE_RETAIL_STOP_ANDROID_ZYGOTE=1
```

确认谁占用显示或输入：

```bash
for p in /proc/[0-9]*; do
  pid=${p#/proc/}
  cmd=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null)
  [ -z "$cmd" ] && continue
  for fd in "$p"/fd/*; do
    target=$(readlink "$fd" 2>/dev/null)
    case "$target" in
      /dev/dri/*|/dev/fb*|/dev/graphics/fb*|/dev/input/event*)
        echo "pid=$pid target=$target cmd=$cmd"
        ;;
    esac
  done
done
```

恢复原系统 UI：

```bash
scripts/run_terminal.sh rk3568 --restore-system-ui
```

## 11. 摄像头排障

先列设备：

```bash
ls -l /dev/video*
ls /sys/class/video4linux
```

看名称：

```bash
for v in /sys/class/video4linux/video*; do
  echo "$v: $(cat "$v/name")"
done
```

检查能力：

```bash
v4l2-ctl --all -d /dev/video0
v4l2-ctl --list-formats-ext -d /dev/video0
```

配置中可以先固定节点：

```json
"device_node": "/dev/video9"
```

如果使用 `auto`，程序会优先选择名称包含 USB、camera、uvc 的 capture+streaming 节点。

常见错误：

| 错误 | 可能原因 |
|---|---|
| `open V4L2 device failed` | 节点不存在、权限不足、设备被占用 |
| `does not report VIDEO_CAPTURE` | 选到了 metadata 或非采集节点 |
| `VIDIOC_S_FMT failed` | 摄像头不支持请求格式 |
| `unsupported pixel format` | 协商结果不是 MJPEG/YUYV |
| `poll timeout` | 摄像头无帧、线松、驱动异常 |

## 12. RKNN Runtime 排障

确认库：

```bash
ls -l /usr/lib/librknnrt.so /usr/lib/librknn_api.so
```

确认 NPU 驱动：

```bash
dmesg | grep -i rknpu
```

报告中记录：

```text
dmesg 显示 RKNPU fde40000.npu 初始化
旧 Runtime 1.3.0 加载模型失败
升级到 Runtime 2.3.2 后 rknn_init_ret=0
```

最小加载测试：

```bash
python3 /opt/rk3568_retail/model/scripts/rknn_min_load.py \
  --model /opt/rk3568_retail/assets/models/product_detector_split.rknn
```

期望：

```text
rknn_init_ret=0
rknn_context=<非 0 值>
rknn_destroy_ret=0
```

如果 Python RKNNLite 不存在：

```text
No module named 'rknnlite'
```

不要直接判断 NPU 不可用。可以改用 C++ `tools/rknn_test` 链接板端 `librknnrt.so` 验证。

## 13. 推荐板端验证顺序

不要把所有功能一次性打开。推荐顺序：

1. PC 最小构建和 CTest；
2. PC Qt 冒烟；
3. RK3568 交叉编译产物架构检查；
4. 部署到 `/opt/rk3568_retail`；
5. 板端 Qt 空界面启动；
6. 板端摄像头预览；
7. 停止/恢复系统 UI；
8. 触屏旋转和点击；
9. RKNN 最小加载；
10. `tools/rknn_test` 单图推理；
11. 终端程序集成 RKNN；
12. 再考虑交易、数据库、网络和视频流。

每一步只验证一个变量，问题定位会快很多。

## 14. 回滚

本地构建目录可以删除：

```bash
rm -rf build-pc build-rk3568 build-rk3568-rknn-test
```

板端删除程序：

```bash
ssh $RK3568_USER@$RK3568_HOST \
  "rm -f $RK3568_DEPLOY_DIR/bin/edge_retail_terminal"
```

如果要恢复 RKNN Runtime，报告中记录旧库备份：

```text
/usr/lib/librknnrt.so.bak-1.3.0
```

恢复前要确认当前系统没有其它应用依赖新版 Runtime。

## 15. 当前结论

这个项目的板端部分已经形成了一套比较完整的工程打法：

```text
PC 最小构建确认代码
PC Qt 冒烟确认界面
交叉编译确认 aarch64 产物
部署脚本保护配置和数据库
run 脚本统一 Qt 显示参数
摄像头按 V4L2 能力排查
RKNN 先最小加载再集成
```

嵌入式 Linux 项目真正花时间的，经常不是写业务逻辑，而是把显示、输入、摄像头、运行库、系统 UI 和部署路径一项项理顺。把这些命令和边界整理成文档，后面每次上板都会省很多时间。

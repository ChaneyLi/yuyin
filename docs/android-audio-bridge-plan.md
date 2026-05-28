# 安卓外呼音频硬件桥方案

日期：2026-05-27

目标：继续使用安卓手机负责蜂窝电话外呼，把原来的“手机免提 + 空气传播”改成“手机通话音频通过硬件桥进出电脑”，让 StepFun Realtime 音频模型和被叫方直接通过手机通话链路对话。

## 结论

短期采用安卓手机外呼。电脑不接运营商线路、不接 SIP trunk，只负责实时音频输入输出：

```text
AutoGLM/ADB 控制安卓手机拨号
  -> Android CALL_STATE_OFFHOOK
  -> 手机通话音频硬件桥
  -> 电脑输入设备
  -> StepFun Realtime
  -> 电脑输出设备
  -> 手机麦克风通道
  -> 被叫方
```

这条路线适合单路验证、演示和音质优化；不解决批量外呼、号码池、并发、线路资质和正式生产合规。

## 硬件角色解释

这些硬件不是用来拨电话的。拨电话仍然由安卓手机通过普通蜂窝网络完成。硬件桥只解决一件事：让手机通话里的“听筒声音”和“麦克风声音”变成电脑可控制的音频输入和输出。

### USB 声卡或音频接口

USB 声卡接在电脑上，让电脑多出一组独立的音频输入和输出：

- 输入端接手机通话下行音频，也就是被叫方说话的声音。前端选择这个输入后，StepFun 就能听到对方。
- 输出端接手机麦克风通道，也就是电脑把 StepFun 的声音送回手机，让被叫方听到 AI。

它的作用类似“电脑和手机之间的音频转换器”。好处是稳定、延迟低、在前端里能被识别成独立设备；缺点是需要线缆、分线器和音量调试。

### 蓝牙 HFP 音频网关

HFP 是手机通话常用的蓝牙免提协议。蓝牙 HFP 网关会让安卓手机以为自己连了一个蓝牙耳机/车载免提，然后把通话的上行和下行音频转给电脑或音频接口。

它的作用是“无线版的通话音频桥”。好处是少接线、手机通常愿意把电话音频路由过去；缺点是通话音质通常比有线差，延迟更高，稳定性和具体设备关系很大。

### 为什么需要它们

没有这些硬件时，当前 demo 只能这样传声：

```text
手机扬声器 -> 空气 -> 电脑麦克风
电脑扬声器 -> 空气 -> 手机麦克风
```

这会带来环境噪声、回声、音量不稳定和卡顿感。硬件桥把空气链路改成有线或蓝牙音频链路：

```text
手机通话音频 -> 硬件桥 -> 电脑输入 -> StepFun
StepFun -> 电脑输出 -> 硬件桥 -> 手机通话上行
```

### 虚拟声卡的边界

虚拟声卡可以使用，但它不是手机通话音频的入口。虚拟声卡只在电脑内部工作，用来把一个电脑应用的输出路由到另一个电脑应用的输入，例如：

- 把浏览器里的 StepFun 播放音频送到录音/监听软件。
- 把某个本地音频处理程序的输出作为浏览器输入。
- 做监听、混音、录制、降噪或回声调试。

它不能单独做到：

- 直接读取安卓手机蜂窝电话里的对方声音。
- 直接把电脑声音注入安卓手机的蜂窝电话麦克风通道。
- 替代 USB 声卡、音频接口、手机耳麦线、蓝牙 HFP 网关或录音盒。

正确用法是把虚拟声卡放在电脑内部音频链路里，而不是放在手机和电脑之间：

```text
手机通话音频
  -> USB 声卡/蓝牙 HFP/录音盒
  -> 电脑真实输入设备
  -> 可选：虚拟声卡/降噪/混音
  -> StepFun
  -> 可选：虚拟声卡/监听/录制
  -> 电脑真实输出设备
  -> USB 声卡/蓝牙 HFP/录音盒
  -> 手机麦克风通道
```

因此，虚拟声卡能帮助调试和路由，但不能把“空气传播”直接变成“电话线路直连”。要去掉空气传播，仍然至少需要一个真实的手机通话音频入口/出口。

### 为什么不能全用虚拟声卡

全虚拟声卡方案成立的前提是：电话本身也在电脑里。例如 SIP 软电话、网页电话、VoIP 客户端都运行在电脑上，这时通话输入输出本来就是电脑音频，虚拟声卡可以完整接管路由。

本项目当前不是这种情况。电话发生在安卓手机的蜂窝通话栈里，通话音频由手机基带、系统电话应用和 Android 音频策略控制。电脑上的虚拟声卡只存在于电脑操作系统里，不能直接跨到手机系统里读取“对方声音”，也不能直接写入手机的“电话麦克风上行”。

Android 官方文档也体现了这个边界：

- 语音通话与普通应用同时采集音频时，通话总是优先收到音频；普通应用要采集通话需要系统级能力，例如无障碍服务或带有 `CAPTURE_AUDIO_OUTPUT` 的预装特权应用。
- `VOICE_CALL`、`VOICE_UPLINK`、`VOICE_DOWNLINK` 等电话通话音频源需要 `CAPTURE_AUDIO_OUTPUT` 权限，而该权限保留给系统组件，第三方应用不可用。
- Android 的播放捕获机制主要针对允许被捕获的应用播放音频，不等于可以任意捕获蜂窝电话通话。

所以不是“必须 USB 声卡”，而是“必须有一个真实的手机通话音频桥”。USB 声卡只是最容易被电脑识别、延迟最低、可调试性最好的方案之一。也可以换成蓝牙 HFP 网关、电话录音盒、专用手机耳麦接口盒，或者其他能把手机通话上行/下行变成电脑音频设备的硬件。

## 推荐硬件路径

优先走有线方案：

1. 安卓手机 USB-C 转 3.5mm 耳机麦克风适配器。
2. CTIA 标准 3.5mm 耳麦分线器，把手机耳机输出和麦克风输入拆开。
3. USB 声卡或小型音频接口，接电脑输入和输出。
4. 必要时加地环路隔离器、衰减线或带增益旋钮的小调音设备，避免啸叫、削波和底噪。

备选方案：

- 蓝牙 HFP 音频网关：接线少，但延迟、采样率和稳定性可能更差。
- 电话录音/耳麦接口盒：适合长期固定演示，但选型要确认能同时提供手机通话的上行和下行音频。

不建议把 SIM/GoIP 当正式外呼线路。它可以验证媒体链路，但生产合规和风控风险高。

## iPhone + Mac Continuity 备选路线

如果换成 iPhone，并且电脑是 Mac，可以优先验证 Apple Continuity 的“通过 iPhone 在 Mac 上拨打和接听蜂窝电话”。这条路线和 iPhone Mirroring 不是一回事。

Apple 官方文档显示：

- iPhone Mirroring 可以在 Mac 上操作 iPhone，并且普通 iPhone 音频会通过 Mac 播放。
- 但 iPhone Mirroring 不能访问 iPhone 摄像头和麦克风，包括电话。电话场景应改用 Mac 上的电话能力。
- Apple 支持在 Mac、iPad、Apple Vision Pro 上通过 iPhone 拨打和接听 iPhone 蜂窝电话；Mac 和 iPhone 需要登录同一 Apple Account、在同一网络、打开对应设置。

这意味着：

```text
iPhone 蜂窝网络
  -> Apple Continuity / iPhone Cellular Calls
  -> Mac Phone/FaceTime app
  -> Mac 虚拟声卡/音频路由
  -> StepFun
  -> Mac 虚拟声卡/音频路由
  -> Mac Phone/FaceTime app 麦克风输入
  -> iPhone 蜂窝电话
```

如果这条链路验证成功，就可以不走 USB 声卡/蓝牙 HFP 网关。因为电话音频已经进入 Mac，虚拟声卡就能完整参与电脑内部路由。

需要验证的点：

1. Mac 能否通过 iPhone 成功拨打中国大陆手机号。
2. Mac 电话/FaceTime app 能否把扬声器输出和麦克风输入切到虚拟声卡或聚合音频设备。
3. 前端能否选择对应虚拟输入/输出设备。
4. StepFun 输出是否能作为 Mac 电话/FaceTime app 的麦克风输入。
5. 对方语音是否能进入 StepFun，且不会把 AI 自己的声音回采造成回声。

判断：

- 如果 Mac 电话 app 的音频设备可被虚拟声卡接管，这是当前最干净的无硬件桥方案。
- 如果 Mac 电话 app 不允许可靠选择虚拟输入/输出，仍回到安卓/手机硬件音频桥方案。
- iPhone Mirroring 只能辅助操作手机界面，不应作为电话音频桥主路径。

## 软件改动

前端需要支持选择音频输入和输出设备：

- 输入设备：选择 USB 声卡/音频接口的输入端，让被叫方语音进入 StepFun。
- 输出设备：选择 USB 声卡/音频接口的输出端，让 StepFun 回复回到手机麦克风通道。
- 设备刷新：触发浏览器麦克风权限后重新读取设备标签。

浏览器约束：

- `navigator.mediaDevices.enumerateDevices()` 能列出当前可用媒体设备，但非默认设备和设备标签依赖权限。
- `AudioContext.setSinkId()` 可以为 Web Audio 指定输出设备，但它不是所有浏览器都稳定支持。Chrome 可优先验证；不支持时退回系统默认输出设备。

## 阶段 1 验收

1. 前端能看到并选择 USB 输入/输出设备。
2. AutoGLM/ADB 能拨号并等到 `CALL_STATE_OFFHOOK`。
3. 通话接通后，AI 首句能被对方听到。
4. 对方说话能稳定进入 StepFun。
5. AI 回复能稳定回到电话里。
6. 至少连续 3 轮对话没有明显卡顿、啸叫、回声或削波。
7. 对方挂断后，自动编排流程能结束。

## 调试顺序

1. 不接手机，先在电脑上选择 USB 输入/输出，确认前端能收音和播放。
2. 手机接硬件桥，拨打另一个自有测试号码。
3. 先关闭电脑扬声器和手机免提，只使用硬件桥音频路径。
4. 调小电脑输出音量，再逐步增加，避免把 StepFun 输出打爆手机麦克风输入。
5. 如果对方听到回声，优先降低手机下行进入电脑输入的串音，再考虑软件回声消除。
6. 如果 StepFun 听不清对方，检查 USB 声卡输入是否选对、是否被系统静音、是否需要麦克风权限刷新。

## 参考

- MDN MediaDevices enumerateDevices：https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/enumerateDevices
- MDN AudioContext setSinkId：https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/setSinkId
- MDN HTMLMediaElement setSinkId：https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/setSinkId
- Android 音频输入共享：https://developer.android.com/media/platform/sharing-audio-input
- Android MediaRecorder.AudioSource：https://developer.android.com/reference/android/media/MediaRecorder.AudioSource
- Android 音视频播放捕获：https://developer.android.com/media/platform/av-capture
- Apple iPhone Mirroring：https://support.apple.com/120421
- Apple 在 Mac、iPad、Apple Vision Pro 上拨打和接听电话：https://support.apple.com/102405
- Apple Mac Phone app 拨打和接听电话：https://support.apple.com/guide/phoneapp/phn28c9d643a/mac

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

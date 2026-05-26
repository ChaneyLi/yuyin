# 直接电话音频接入探索

当前电话 Demo 的媒体路径是物理声学回环：

```text
对方电话声音
  -> 手机免提
  -> 空气
  -> 电脑麦克风
  -> 浏览器前端
  -> StepFun Realtime

StepFun/AI 声音
  -> 浏览器前端
  -> 电脑扬声器
  -> 空气
  -> 手机麦克风/免提
  -> 对方电话
```

这个路径已经能做可见 Demo，但它不是电话线路级媒体接入。新探索目标是：电话一接通，对方直接听到 AI 声音，且对方语音直接进入 AI，不再依赖空气传播。

## 初步结论

可以做到，但推荐路线不是继续让普通 Android 手机和浏览器前端承担媒体桥。更可靠的方式是新增电话媒体桥：

```text
真实电话网络/云通信/SIP
  -> 公网电话媒体桥后端
  -> StepFun Realtime API
  -> 公网电话媒体桥后端
  -> 真实电话网络/云通信/SIP
```

如果必须继续使用一台普通 Android 手机的 SIM 卡拨号，正常权限下很难稳定实现“直接把 AI 音频注入蜂窝电话上行、同时直接拿到对方下行音频”。Android 官方文档里，通话上下行音频源需要 `CAPTURE_AUDIO_OUTPUT` 等系统/特权权限，普通第三方应用不能依赖。

## 候选路线

### 路线 A：云通信双向媒体流

使用云通信平台或电话服务商提供的号码和双向媒体流。平台负责真实电话接入，我们的公网后端负责把电话侧音频和 StepFun Realtime 互相桥接。

优点：

- 真正绕过空气传播。
- 对方接通后，后端可以立刻发起 AI 开场白。
- 音频链路、挂断、失败状态更可控。
- 最接近可产品化路径。

代价：

- 需要购买或配置电话号码、SIP 或云通信账号。
- 需要公网 HTTPS/WSS 后端。
- 需要处理电话侧编码、重采样、延迟、打断和合规。

### 路线 B：SIP/Asterisk/FreeSWITCH 自建电话桥

使用 SIP trunk 或运营商线路，把电话接入自建 Asterisk/FreeSWITCH，再桥接 StepFun。

优点：

- 控制力更强。
- 适合后续复杂电话系统、坐席、转接、录音、排队等能力。

代价：

- 电话系统运维复杂度高。
- NAT、SIP、RTP、编解码和稳定性成本更高。

### 路线 C：普通手机系统层/Root/定制 ROM

在 Android 系统层或特权应用层采集、注入通话音频。

优点：

- 可能继续使用当前物理手机和 SIM 卡。

代价：

- 普通应用权限不够。
- 机型、系统版本、ROM 差异大。
- 维护和合规风险高，不适合作为常规产品方案。

### 路线 D：有线/虚拟声卡回环

把当前空气路径换成线缆、USB 声卡、蓝牙音频或虚拟声卡。

优点：

- 可以改善 Demo 音质，仍能复用当前前端。
- 不需要马上引入云电话平台。

代价：

- 本质上仍是外部音频回环，不是电话线路媒体桥。
- 延迟、回声、设备选择和现场稳定性仍然是问题。

## 推荐

如果目标是“真实电话一接通就是 AI”，优先探索路线 A：云通信或 SIP 双向媒体流。当前浏览器前端保留为 StepFun Realtime 调试台，新增 Node.js 电话媒体桥后端作为主链路。

如果目标只是继续做现场演示，可以先探索路线 D，用有线或虚拟声卡替代空气传播；但它不能代表最终产品架构。

## 需要确认的问题

下一步最关键的问题是：探索分支是否必须继续使用当前这台 Android 手机和它的 SIM/联系人拨号，还是可以接受换成云通信号码或 SIP 线路。

## 参考

- Android `MediaRecorder.AudioSource`: https://developer.android.com/reference/android/media/MediaRecorder.AudioSource
- Android audio input sharing: https://developer.android.com/guide/topics/media/sharing-audio-input
- Android Telecom framework: https://developer.android.com/develop/connectivity/telecom
- Twilio Media Streams: https://www.twilio.com/docs/voice/media-streams

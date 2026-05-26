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

## 云通信号码怎么执行

云通信号码的执行方式是：向云通信平台购买或配置一个真实电话号码，把这个号码的来电/外呼事件绑定到我们的公网后端。电话接通后，云平台通过 WebSocket 把电话音频流推给我们的后端；我们的后端再把音频桥接到 StepFun Realtime，并把 AI 返回的音频写回这条电话流。

典型流程：

```text
用户/被叫手机
  -> 云通信平台号码
  -> 平台回调我们的 HTTPS Webhook
  -> 平台和我们的 WSS 媒体端点建立双向音频流
  -> 我们的媒体桥转码/重采样后连接 StepFun Realtime
  -> StepFun 输出音频
  -> 我们的媒体桥转回电话侧格式
  -> 云通信平台播放给电话对端
```

以 Twilio 为例，双向 Media Streams 使用 `<Connect><Stream>` 建立 WebSocket。电话侧发送的是 `media` 消息；我们的服务也可以发送 `media` 消息把音频播放回电话。Twilio 的回传音频要求 `audio/x-mulaw`、8kHz、base64 payload，并支持 `clear` 清空已经排队的播放音频，适合做用户打断。

以 Telnyx 为例，可以在拨号、接听或 streaming start 时设置 `stream_url`，并使用 bidirectional media streaming。Telnyx 支持 PCMU、PCMA、G722、OPUS、AMR-WB、L16 等双向媒体 codec，其中 L16 对 AI 语音桥接更友好，因为它更接近线性 PCM。

这条路线需要我们新增：

- 一个公网 Node.js 后端：接收 Webhook 和 WSS 媒体流。
- 一个电话媒体桥：电话 codec 和 StepFun PCM 之间互转。
- 通话会话管理：接通、AI 开场、持续对话、打断、挂断、日志。
- 安全和合规：签名验证、密钥管理、通话告知、录音/转写策略。

## SIP 线路怎么执行

SIP 线路的执行方式是：先有一个 SIP trunk 或 SIP 运营商线路，把 PSTN 电话接进我们的电话服务器，例如 Asterisk 或 FreeSWITCH。电话服务器负责 SIP/RTP 层的接通、路由和媒体处理；我们的 AI 媒体桥再从电话服务器拿音频并写回音频。

典型流程：

```text
用户/被叫手机
  -> SIP trunk / 运营商
  -> Asterisk 或 FreeSWITCH
  -> AudioSocket / 自定义模块 / RTP/WebSocket 媒体桥
  -> StepFun Realtime
  -> 媒体桥
  -> Asterisk 或 FreeSWITCH
  -> SIP trunk / 运营商
  -> 电话对端
```

以 Asterisk 为例，`AudioSocket()` 可以把通道音频作为 16-bit、8kHz、mono PCM 发给 TCP 服务，同时也从这个 socket 接收 PCM 并送回通话通道。也就是说，Asterisk 可以作为电话世界和 AI 媒体桥之间的中间层。

SIP 路线通常需要：

- SIP trunk：负责真实号码和 PSTN 互通。
- Asterisk/FreeSWITCH：负责接听、拨号、路由、转接、录音、坐席等电话能力。
- 媒体桥：把 PBX 侧音频接到 StepFun Realtime。
- 网络运维：公网 IP、TLS/SRTP、NAT、防火墙、端口、监控。

这条路线控制力最强，但第一版复杂度明显高于云通信号码。

## 推荐实施顺序

第一版推荐选云通信双向媒体流，而不是先上 SIP/Asterisk。理由是云通信路线更少电话系统运维，能最快验证“真实电话一接通就是 AI”。推荐先做入站电话：用户打到云通信号码，平台接通后立刻连我们的 WSS 媒体桥，AI 先说第一句；跑通后再扩展外呼。

最小 PoC 范围：

1. 申请一个支持双向媒体流的云通信号码。
2. 部署一个公网 Node.js 服务，提供 `/voice/webhook` 和 `/voice/media`。
3. `/voice/webhook` 返回连接双向媒体流的指令。
4. `/voice/media` 收电话音频，转成 StepFun Realtime 输入。
5. StepFun `response.audio.delta` 转成电话侧 codec，发回云平台。
6. 接通后立即生成 AI 开场白。
7. 实现挂断、错误日志和最小打断。

探索分支已经落地第一版 Twilio 兼容 PoC，操作说明见 [云通信电话媒体桥 PoC](./cloud-voice-bridge.md)。

如果这个 PoC 成功，再决定是否需要 SIP/Asterisk。只有在需要自控号码路由、坐席系统、复杂转接、已有 PBX 集成或国内运营商线路时，SIP 路线才更值得投入。

## 需要确认的问题

下一步最关键的问题是：探索分支是否必须继续使用当前这台 Android 手机和它的 SIM/联系人拨号，还是可以接受换成云通信号码或 SIP 线路。

## 参考

- Android `MediaRecorder.AudioSource`: https://developer.android.com/reference/android/media/MediaRecorder.AudioSource
- Android audio input sharing: https://developer.android.com/guide/topics/media/sharing-audio-input
- Android Telecom framework: https://developer.android.com/develop/connectivity/telecom
- Twilio Media Streams: https://www.twilio.com/docs/voice/media-streams
- Twilio Media Stream WebSocket messages: https://www.twilio.com/docs/voice/media-streams/websocket-messages
- Telnyx media streaming: https://developers.telnyx.com/docs/voice/programmable-voice/media-streaming
- Asterisk AudioSocket: https://docs.asterisk.org/Latest_API/API_Documentation/Dialplan_Applications/AudioSocket/

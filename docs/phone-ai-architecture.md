# 真实电话 AI 接入说明

本项目当前已经完成浏览器前端到 StepFun Realtime API 的实时语音对话原型。它适合在网页里用麦克风和模型连续交流。

如果目标变成“用户拨打一个真实手机号，接通后就是 AI 在电话里对话”，只靠本地前端不够，需要增加电话接入层和公网后端。

## 为什么本地不够

浏览器本地页面只能拿到当前电脑的麦克风音频，并通过本机代理连接 StepFun。真实电话来自公共电话网络，电话网络不会直接把来电送到你的 `localhost`。

真实电话链路至少需要：

- 一个可被拨打的电话号码，或一个 SIP 分机/中继。
- 一个电话网络入口，把来电音频实时转发给你的程序。
- 一个公网可访问的 HTTPS/WSS 服务，用来接收电话事件和音频流。
- 一个后端桥接程序，把电话音频转成 StepFun Realtime 要的 PCM16/24k 音频，再把模型返回的音频转回电话线路可播放的格式。

## 哪些可以自己开发

可以自己开发：

- StepFun Realtime WebSocket 连接管理。
- 电话音频和 StepFun 音频之间的桥接逻辑。
- 音频转码、重采样、VAD、打断 `response.cancel`。
- 通话状态、日志、录音、转写、业务系统集成。
- AI 开场白、提示词、工具调用和对话流程。

通常不能完全自己开发：

- 公共电话号码本身。
- PSTN/移动电话网络接入。
- 电话运营商侧的来电路由。

这些需要电话服务商、云通信平台、SIP trunk、运营商线路，或者自建 Asterisk/FreeSWITCH 后再接 SIP 运营商。

## 可选架构

### 方案 A：云通信电话流

用户拨打云通信平台提供的号码，平台通过 Webhook 或 Media Stream 把通话事件和音频发给我们的后端。

```text
手机/座机
  -> 云通信号码
  -> 公网后端语音桥
  -> StepFun Realtime API
  -> 公网后端语音桥
  -> 云通信平台
  -> 手机/座机
```

优点是最快落地，号码、来电、媒体流由平台处理。缺点是需要按平台规则和价格接入。

### 方案 B：SIP + 自建电话服务器

使用 SIP trunk 或运营商线路，把来电接入自建 Asterisk/FreeSWITCH，再由自建服务桥接 StepFun。

```text
手机/座机
  -> SIP trunk/运营商
  -> Asterisk 或 FreeSWITCH
  -> 自研语音桥
  -> StepFun Realtime API
```

优点是控制力强。缺点是电话系统、NAT、编码、稳定性和运维复杂度更高。

### 方案 C：先做网页电话体验

不接真实手机号，只做网页里的“接通/挂断/连续对话”体验。当前项目已经接近这个形态。

优点是最快验证 AI 语音体验。缺点是用户必须打开网页，不能直接拨打手机号。

## 最小可行版本

如果要做真实电话 AI，建议从方案 A 开始：

1. 选一个能提供号码和实时音频流的电话服务商。
2. 部署一个公网 Node.js 后端。
3. 后端接收电话音频，转成 PCM16/24k。
4. 后端连接 StepFun Realtime API。
5. 收到 `response.audio.delta` 后转回电话线路格式播放。
6. 增加接通开场白：后端在通话建立后主动发 `response.create`，让 AI 先问候。
7. 后续再做打断、转人工、录音、业务工具调用。

## 当前项目前端和真实电话版的关系

当前前端已经验证了：

- StepFun Realtime API 连接。
- `session.update`、`input_audio_buffer.append`、`input_audio_buffer.commit`、`response.create` 顺序。
- `response.audio.delta` 播放。
- 连续轮次通话体验。

真实电话版可以复用这些协议经验，但不能直接复用浏览器麦克风逻辑。电话版的核心会迁移到后端语音桥。

## Open-AutoGLM 控制手机拨号的可行性

Open-AutoGLM 适合解决“电脑理解手机屏幕并代替人点击”的问题。它的基本链路是：

```text
电脑端 Agent
  -> ADB/HDC 连接手机
  -> 获取手机截图
  -> 视觉模型理解当前界面
  -> 生成点击、滑动、输入、打开应用等动作
  -> ADB/HDC 执行动作
```

因此，“电脑控制手机拨打电话”是可行的，但建议分两层实现：

- 稳定拨号：优先用 ADB 直接发 Android 电话 Intent，例如打开拨号器或直接拨打电话。直接拨号通常涉及系统权限、默认拨号应用和机型限制。
- UI 兜底：当直接 Intent 不稳定时，再让 Open-AutoGLM 打开电话 App、输入号码、点击拨号按钮。这个路径更像人操作，适合处理不同手机界面，但确定性低于直接命令。

Android 官方能力边界：

- `ACTION_DIAL` 可以打开拨号器并填入号码，需要用户或自动化再点击拨号。
- `ACTION_CALL` 可以直接发起电话，但需要 `CALL_PHONE` 权限，并且在不同系统、默认拨号器和企业管控环境下可能受限。

原型阶段可以先验证这些命令：

```bash
adb shell am start -a android.intent.action.DIAL -d tel:10086
adb shell am start -a android.intent.action.CALL -d tel:10086
```

如果 `ACTION_CALL` 失败，就退回 `ACTION_DIAL` 加 UI 自动点击。

## Open-AutoGLM 不能单独解决电话音频

“电话这边能用 AI 跟那边直接沟通”不仅是控制手机界面，还需要两条实时音频通道：

- 对方说话的下行音频，需要被采集并送进实时语音模型。
- AI 生成的上行音频，需要注入电话线路，让对方听到。

Open-AutoGLM 的能力集中在截图理解和 ADB/HDC 操作，不提供稳定的电话音频采集、回放注入、回声消除、实时转码和通话媒体桥接。因此它可以负责“拨号、接通、挂断、切换扬声器”等手机 UI 动作，但不能单独完成“AI 直接在电话线路里对话”。

Android 普通第三方 App 也不能可靠采集真实通话的上下行音频。`VOICE_CALL`、`VOICE_DOWNLINK`、`VOICE_UPLINK` 等通话音频源通常需要 `CAPTURE_AUDIO_OUTPUT`，这是系统/特权组件权限，不是普通 App 可依赖的能力。

2026-05-25 的本地联调结果也符合这个边界：AutoGLM 已经能完成拨号和免提，StepFun 前端也能收到 `response.audio.delta`，但这两件事之间没有天然的媒体通道。只有把电脑输出实际送进手机通话上行，前端的 AI 声音才会被电话对端听到。

可行路径按推荐顺序如下：

1. 云通信或 SIP 媒体流方案：使用云通信平台、SIP trunk、Asterisk 或 FreeSWITCH 获取电话媒体流，再由后端桥接 StepFun Realtime API。这是最稳的产品化路径。
2. 手机拨号 + 外部音频回环方案：电脑控制手机拨号，手机开免提或接音频线/蓝牙/声卡，电脑麦克风采集对方声音，电脑扬声器或音频输出把 AI 声音送回手机麦克风。适合演示和实验，但容易有回声、延迟、噪声和合规问题。
3. Root/系统签名/定制 ROM 方案：把采集和注入做到系统层。这条路技术上可能，但维护和兼容成本高，不适合作为常规产品方案。

## 针对当前项目的建议

如果目标是“真实电话 AI 客服/助手”，应继续沿用本文前面的真实电话架构：电话媒体流进入公网后端，后端桥接 StepFun Realtime API。

如果目标是“先用一台 Android 手机做可见演示”，可以把 Open-AutoGLM 或直接 ADB 作为拨号控制层：

```text
电脑
  -> ADB/Open-AutoGLM 控制手机拨号、挂断、免提
  -> 外部音频链路采集和播放电话声音
  -> StepFun Realtime API 负责 AI 对话
```

这个演示方案的关键风险不是拨号，而是音频链路质量和合法合规。落地前需要明确：

- 是否告知对方正在和 AI 通话。
- 是否录音、转写或保存通话内容。
- 是否涉及自动外呼、营销、催收或敏感业务。
- 当 AI 不确定或用户要求人工时，如何转人工或终止通话。

第一版 Android 手机演示的具体操作步骤见 [Android 手机电话 AI Demo 操作指南](./phone-demo.md)。

## 与当前项目结合的实现路线

当前项目已经具备“电脑侧实时 AI 语音对话”的核心能力：

- 前端采集浏览器麦克风，并转成 StepFun Realtime API 需要的 PCM16/24k。
- 本地 WebSocket 代理负责带 `Authorization` 连接 StepFun Realtime。
- 前端可以接收 `response.audio.delta` 并实时播放 AI 语音。
- 本地 VAD 已经能实现类似电话的连续轮次对话。

因此，和手机外呼结合时，可以按两个层级做。

### 演示版：可以和当前项目直接结合

目标是证明“电脑控制手机拨号后，AI 能通过电话和对方说话”。实现方式：

```text
当前网页语音测试台
  -> StepFun Realtime API
  -> 电脑扬声器/虚拟声卡输出 AI 声音
  -> 手机免提/音频线/蓝牙音频输入电话
  -> 对方听到 AI

对方说话
  -> 手机免提/音频线/蓝牙音频输出
  -> 电脑麦克风/虚拟声卡输入
  -> 当前网页语音测试台
  -> StepFun Realtime API
```

这条路线可以复用当前项目的大部分代码，新增内容主要是：

- 一个手机控制脚本：用 ADB 或 Open-AutoGLM 拨号、挂断、打开免提。
- 一个“电话演示模式”文档或 UI 提示：说明音频输入输出设备怎么选。
- 可选的音频设备选择功能：让页面选择电脑输入/输出设备，方便接虚拟声卡或外置声卡。
- 一个全自动编排脚本：启动本地网页、使用环境变量里的 StepFun key 自动连接、让 AI 先说开场白，再调用 Open-AutoGLM 操作手机拨号和打开免提。

限制是音质和稳定性依赖外部音频回环，容易出现回声、延迟、噪声、模型声音被再次录入等问题。它适合 Demo，不适合直接产品化。

### 产品版：需要新增电话媒体桥后端

目标是让 AI 真正接入电话线路，而不是通过手机免提绕一圈。实现方式：

```text
电话网络/云通信/SIP
  -> 公网电话媒体桥后端
  -> StepFun Realtime API
  -> 公网电话媒体桥后端
  -> 电话网络/云通信/SIP
```

这条路线不能只靠当前前端完成，需要新增：

- 电话接入：云通信号码、SIP trunk、Asterisk 或 FreeSWITCH。
- 公网后端：接收电话事件和实时音频流。
- 音频桥接：电话侧常见 8k/16k 编码与 StepFun 侧 PCM16/24k 之间转码。
- 通话控制：接通、挂断、静音、打断、转人工、失败重试。
- 合规能力：录音/转写授权、AI 身份提示、黑名单、频控、日志留存策略。

当前项目可以继续作为调试台和协议验证工具，但产品版的主链路会从浏览器前端迁到后端语音桥。

### 推荐顺序

1. 先做 ADB 拨号验证：确认目标手机能否稳定 `ACTION_DIAL` 或 `ACTION_CALL`。
2. 再做外部音频回环 Demo：用当前网页、手机免提或虚拟声卡跑通一通真实电话。
3. 如果 Demo 证明业务有价值，再立项电话媒体桥后端。
4. 最后把当前前端保留为测试台，用于调提示词、模型、音色、VAD 和延迟指标。

参考资料：

- Open-AutoGLM: https://github.com/zai-org/Open-AutoGLM
- Android 常见电话 Intent: https://developer.android.com/guide/components/intents-common
- Android 通话音频源权限: https://developer.android.com/reference/android/media/MediaRecorder.AudioSource
- Android 音频输入共享限制: https://developer.android.com/media/platform/sharing-audio-input

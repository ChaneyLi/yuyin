# 云通信电话媒体桥 PoC

这份文档记录探索分支里的第一版云通信电话媒体桥。目标是绕过手机免提和空气传播，让真实电话媒体流直接进入 StepFun Realtime，再把 AI 音频直接写回电话线路。

当前实现先做 Twilio Media Streams 兼容路径：

```text
电话对端
  -> Twilio 号码 / Twilio 外呼
  -> /voice/twilio/inbound
  -> <Connect><Stream> 到 /voice/twilio/media
  -> 本地 Vite 媒体桥
  -> StepFun Realtime
  -> 本地 Vite 媒体桥
  -> Twilio media 消息
  -> 电话对端
```

## 已实现内容

- `/voice/twilio/inbound`：返回 TwiML，指示 Twilio 用 `<Connect><Stream>` 建立双向媒体流。
- `/voice/twilio/media`：WebSocket 媒体端点，接收 Twilio `media` 消息。
- G.711 μ-law 8kHz 和 StepFun PCM16 24kHz 互转。
- 接通后等待 StepFun `session.updated`，立刻发送 AI 开场白。
- 电话侧来音频后，用本地 RMS/VAD 判断说话结束，发送 `input_audio_buffer.commit` 和 `response.create`。
- StepFun `response.audio.delta` 转回 Twilio `media` 消息，直接播放给电话对端。
- 用户说话打断 AI 时，发送 `response.cancel` 和 Twilio `clear`。

## 启动方式

设置 StepFun key，不要写入文件：

```bash
export STEPFUN_API_KEY='你的 StepFun key'
```

启动云电话桥：

```bash
npm run phone:cloud-bridge
```

默认监听：

```text
http://0.0.0.0:5175
```

Twilio 需要公网 HTTPS/WSS 地址。可以用 ngrok、cloudflared tunnel、反向代理或正式部署把本地端口暴露出去。假设公网地址是：

```text
https://voice-demo.example.com
```

启动前设置：

```bash
export VOICE_PUBLIC_URL='https://voice-demo.example.com'
npm run phone:cloud-bridge
```

Twilio 入站号码 Webhook 配置：

```text
https://voice-demo.example.com/voice/twilio/inbound
```

请求方法 GET 或 POST 都可以。媒体流地址由服务自动生成：

```text
wss://voice-demo.example.com/voice/twilio/media
```

## 实操清单：第一通入站电话

第一版建议先做入站电话，也就是“你拨打 Twilio 号码，AI 接电话”。这能最快验证电话线路媒体桥是否成立。

### 1. 准备 Twilio 号码

在 Twilio 控制台购买或选择一个支持 Voice 的电话号码。第一版不需要配置 SIP trunk，也不需要手机 AutoGLM。

### 2. 暴露本地服务到公网

Twilio 需要访问公网 HTTPS/WSS 地址。本地开发可以使用 ngrok、cloudflared tunnel、反向代理或正式部署。

示例：

```bash
ngrok http 5175
```

得到类似：

```text
https://abc-123.ngrok-free.app
```

这个地址后面要填到 `VOICE_PUBLIC_URL`。

### 3. 启动本项目电话桥

开一个新的终端：

```bash
export STEPFUN_API_KEY='你的 StepFun key'
export VOICE_PUBLIC_URL='https://abc-123.ngrok-free.app'
export VOICE_OPENING_LINE='你好，我是 AI 电话助手。请问现在方便简单聊两句吗？'
npm run phone:cloud-bridge
```

保持这个终端不要关闭。

### 4. 本地确认 TwiML 正常

```bash
curl http://127.0.0.1:5175/voice/twilio/inbound
```

应该看到 `<Connect><Stream>`，并且 `Stream url` 指向 `wss://.../voice/twilio/media`。

### 5. 配置 Twilio 入站 Webhook

在 Twilio 控制台进入：

```text
Phone Numbers
-> Manage
-> Active numbers
-> 选择你的号码
-> Voice Configuration
-> A call comes in
```

选择 `Webhook`，URL 填：

```text
https://abc-123.ngrok-free.app/voice/twilio/inbound
```

HTTP 方法用 `POST` 或 `GET` 都可以。

### 6. 拨打 Twilio 号码

用手机拨打这个 Twilio 号码。预期链路：

```text
手机拨入
  -> Twilio 请求 /voice/twilio/inbound
  -> Twilio 建立 /voice/twilio/media WebSocket
  -> 本项目连接 StepFun Realtime
  -> AI 先说 VOICE_OPENING_LINE
  -> 你说话后，AI 继续回答
```

如果第一通电话能听到 AI 开场白，就说明已经绕过空气传播，电话线路媒体桥成立。

## 第二步：外呼验证

入站通了之后，再做“系统主动打给某个人”。这一步需要新增 Twilio Calls API 外呼脚本，逻辑是：

```text
本项目调用 Twilio Calls API
  -> Twilio 外呼目标手机号
  -> 对方接通
  -> Twilio 请求 /voice/twilio/inbound
  -> 同一套媒体桥接管通话
```

外呼前需要确认：

- Twilio 账号是否允许拨打目标国家/地区。
- 目标号码是否需要在 Trial 账号里先验证。
- 是否需要合规提示，例如 AI 身份告知、录音/转写告知、拒接和退订机制。

第一版先不外呼真人，建议先外呼自己的手机号码。

## 可配置环境变量

- `STEPFUN_API_KEY`：必填。StepFun Realtime API key。
- `VOICE_PUBLIC_URL`：公网 HTTPS 基础地址。Twilio 配置时建议显式设置。
- `VOICE_MODEL`：默认 `step-audio-2`。
- `VOICE_ENDPOINT`：默认 `cn`，可选 `cn`、`global`、`step-plan`。
- `VOICE_VOICE`：默认 `qingchunshaonv`。
- `VOICE_OPENING_LINE`：电话接通后 AI 先说的第一句话。
- `VOICE_INSTRUCTIONS`：StepFun 会话系统提示词。
- `VOICE_VAD_THRESHOLD`：电话侧 RMS 说话阈值，默认 `600`。
- `VOICE_VAD_SILENCE_MS`：判定一轮说话结束的静音时长，默认 `650`。
- `VOICE_MIN_SPEECH_CHUNKS`：最短说话 chunk 数，默认 `8`。Twilio 通常 20ms 一个 chunk。

示例：

```bash
export STEPFUN_API_KEY='你的 StepFun key'
export VOICE_PUBLIC_URL='https://voice-demo.example.com'
export VOICE_OPENING_LINE='你好，我是 AI 电话助手。请问现在方便沟通吗？'
export VOICE_INSTRUCTIONS='你是一个电话 AI 助手，回答简短自然。'
npm run phone:cloud-bridge
```

## 本地验证

生成 TwiML：

```bash
curl http://127.0.0.1:5175/voice/twilio/inbound
```

预期返回类似：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="ws://127.0.0.1:5175/voice/twilio/media" />
  </Connect>
</Response>
```

使用真实 Twilio 电话时，URL 应该是公网 `wss://.../voice/twilio/media`，不是本地 `ws://127.0.0.1`。

运行自动测试：

```bash
npm test -- src/lib/cloud-voice-bridge.test.ts src/lib/telephony-codec.test.ts src/lib/twilio-media-stream.test.ts
```

## 第一版边界

- 当前只实现 Twilio Media Streams 兼容路径，Telnyx 可以复用大部分转码和桥接逻辑，但还没有做 Telnyx 消息适配。
- 当前电话桥运行在 Vite 开发服务器里，适合 PoC；产品化时应迁移到独立 Node.js 服务。
- 当前没有实现 Twilio 请求签名校验，公网测试前最好通过随机路径、隧道访问控制或反向代理先限制暴露面；产品化必须补签名校验。
- 当前没有持久录音、转写保存、黑名单、频控或人工转接。
- 当前默认本地 VAD 提交通话轮次；真实线路噪声较大时，需要调 `VOICE_VAD_THRESHOLD` 和 `VOICE_VAD_SILENCE_MS`。

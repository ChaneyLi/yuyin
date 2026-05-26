# Step Audio 2 语音测试前端

这个本地前端用于手动测试 `step-audio-2` 的实时语音对话速度和听感。

## 为什么需要本地代理

浏览器原生 WebSocket 不能设置 `Authorization` 请求头，而 StepFun Realtime API 需要 `Authorization: Bearer <API_KEY>`。因此本项目在 Vite 开发服务器里加了 `/api/realtime` WebSocket 代理：

- 页面连接 `ws://127.0.0.1:<port>/api/realtime?model=step-audio-2`。
- 页面发送一次 `proxy.auth`，只把 API key 交给本机开发服务器内存。
- 本地代理再连接页面选择的 StepFun 上游地址，并补上 `Authorization` 请求头。
- API key 不写入文件、不写入浏览器存储。
- 上游 WebSocket 打开并收到 `session.created` 后，页面发送一次 `session.update`；收到 `session.updated` 后才把状态切到“已连接”。
- 浏览器发给本地代理的是 JSON 文本帧。Node `ws` 收到文本帧时也可能给出 `Buffer`，代理必须按文本字符串转发给 StepFun；如果直接把 Buffer 发给上游，会变成二进制帧，StepFun 可能只发 `session.created`，之后不再返回 `session.updated` 或 `response.created`。
- 页面事件流会显示 `proxy.log`，只记录事件类型和连接阶段，不记录 API key。例如 `upstream.open model=step-audio-2`、`client.event session.update`、`upstream.event session.created`。

可选上游：

- 中文开放平台：`wss://api.stepfun.com/v1/realtime`
- 国际平台：`wss://api.stepfun.ai/v1/realtime`
- Step Plan：`wss://api.stepfun.com/step_plan/v1/realtime`

## 使用方法

启动本地前端：

```bash
npm run dev
```

打开终端输出里的本地地址，通常是：

```text
http://127.0.0.1:5174/
```

页面流程：

1. 在 API Key 输入框粘贴 StepFun key。
2. 选择模型和音色。
3. 点“连接”，等待状态变为“已连接”。
4. 点中间麦克风开始说话。
5. 默认“本地 VAD 自动回复”模式下，点麦克风开始连续通话；页面会用本地 VAD 检测停顿，自动发送 `input_audio_buffer.commit` 和 `response.create`。模型回复结束后，页面会等待播放缓冲基本结束，再自动重新打开麦克风监听下一句。
6. “按键说话”模式下，说完后再次点击，页面会发送 `input_audio_buffer.commit` 和 `response.create`。
7. 页面会播放 `response.audio.delta`，同时显示事件流、首字、首个音频包和完成耗时。

## 连续通话模式

“本地 VAD 自动回复”相当于电话式轮流通话：

- 点一次麦克风开始通话。
- 用户说话并停顿后，前端提交这一轮音频。
- 模型回复时前端停止收音，避免把模型自己的声音录回去。
- 收到 `response.done` 后，前端根据播放器剩余缓冲稍等片刻，再自动重新开麦。
- 通话中再次点中间按钮会结束连续监听，但不会断开模型连接。

当前版本是“连续轮次通话”，不是完全双工打断模式。如果需要在模型说话时直接插话，需要再接入 `response.cancel`、清空播放队列和更激进的本地 VAD。

## 语音回复触发顺序

手动控制 VAD 时，一轮语音输入的结束顺序必须保持简单：

```json
{ "type": "input_audio_buffer.commit" }
{ "type": "response.create" }
```

`response.create` 使用 StepFun Realtime API 的最小事件格式。音色、输入输出音频格式和文本/音频模态已经放在 `session.update` 里配置，避免在每次请求回复时重复携带响应配置导致上游不触发 `response.created`。

`turn_detection` 不发送时 StepFun 默认关闭服务端 VAD。本前端用本地 VAD 或手动点击来决定何时提交，所以不需要发送 `turn_detection: null`。

## 代理链路验证

如果怀疑前端代理有问题，可以先直连 StepFun，再走本地代理验证同一段音频输入：

```bash
export STEPFUN_API_KEY='你的 StepFun API Key'
.venv/bin/python scripts/probe_step_audio_2_voice_input.py --verbose-events
.venv/bin/python scripts/probe_step_audio_2_voice_input.py \
  --proxy-url 'ws://127.0.0.1:5174/api/realtime?model=step-audio-2&endpoint=cn' \
  --verbose-events
```

一次成功的代理链路应至少看到这些事件：

```text
session.created
session.updated
input_audio_buffer.committed
conversation.item.input_audio_transcription.completed
response.created
response.audio.delta
response.done
```

2026-05-22 的本地验证结果：直连 `.com` 与通过 `127.0.0.1:5174/api/realtime` 代理都能完成一轮音频输入和语音输出；代理验证中合成语音被转写为“你好，请用一句话介绍你自己。”，并收到 `response.audio.delta`。

参考文档：

- StepFun 实时对话开发指南：`https://platform.stepfun.com/docs/zh/guides/developer/realtime`
- StepFun Realtime API 事件参考：`https://platform.stepfun.com/docs/api-reference/realtime/chat`

## 连接卡住时

如果页面停在“连接模型中”，通常说明本地代理已经连上了上游 WebSocket，但还没有收到 StepFun 的 `session.created` / `session.updated` 事件。现在页面会在 15 秒后自动报错，不会无限等待。

常见原因：

- `HTTP 401`：StepFun 鉴权失败。通常是上游平台选错、API key 无效、已撤销、格式错误，或当前 key 没有所选模型权限。先确认 key 属于中文开放平台、国际平台还是 Step Plan，再选择对应上游。
- API key 无效、被撤销，或因为已经暴露需要轮换。
- 当前账号没有 `step-audio-2` 或所选模型权限。
- 网络无法稳定连接所选 StepFun 上游域名。
- StepFun 上游在创建 session 前异常断开。本地代理会显示类似 `StepFun upstream closed before creating a session` 的错误。

## 麦克风权限失败时

如果页面显示 `Permission denied` 或“麦克风权限被拒绝”，说明模型连接已成功，但浏览器没有把麦克风授权给页面。处理方式：

- 在浏览器地址栏或站点设置里允许 `http://127.0.0.1:5174/` 使用麦克风。
- 如果 Codex in-app browser 不弹麦克风权限提示，用 Chrome 打开 `http://127.0.0.1:5174/` 再试。
- macOS 还需要在“系统设置 > 隐私与安全性 > 麦克风”里允许对应浏览器使用麦克风。

## 关键实现

- `src/lib/audio.ts`：Float32/PCM16/base64 转换、麦克风采集、PCM16 流式播放。
- `src/lib/call-state.ts`：连续通话自动重开麦的状态判断。
- `src/lib/session.ts`：根据“实时 VAD”或“按键说话”模式生成 session/response 事件。
- `src/lib/local-vad.ts`：本地音量阈值和静音时长判断，用于自动提交一轮语音输入。
- `src/lib/realtime.ts`：浏览器侧 WebSocket 客户端。
- `vite.config.ts`：本地 `/api/realtime` WebSocket 代理。
- `src/App.tsx`：语音测试台 UI 和 Realtime 事件处理。

输出音频按文档示例使用单声道 PCM16、`24000Hz` 播放。

# Step Audio 2 API 调用与测速

本文记录如何用 StepFun Realtime API 调用 `step-audio-2`，并测试回复速度。API key 不要写入仓库、脚本或命令参数，只通过环境变量传入。

## 接入方式

- WebSocket 地址：`wss://api.stepfun.com/v1/realtime?model=step-audio-2`
- 鉴权请求头：`Authorization: Bearer $STEPFUN_API_KEY`
- 文本输入事件：`conversation.item.create`
- 触发回复事件：`response.create`
- 文本流式输出事件：`response.text.delta`
- 音频流式输出事件：`response.audio.delta`
- 完成事件：`response.done`

最小文本请求流程：

```json
{"type":"conversation.item.create","item":{"type":"message","role":"user","content":[{"type":"input_text","text":"请用一句话回答：现在适合测试语音 API 的回复速度吗？"}]}}
```

```json
{"type":"response.create","response":{"modalities":["text"]}}
```

如果要测语音输出，把回复模态改为文本加音频，并设置音色：

```json
{"type":"response.create","response":{"modalities":["text","audio"],"voice":"qingchunshaonv","output_audio_format":"pcm16"}}
```

## 测速口径

建议先用文本输入测试，避免麦克风、ASR、VAD、录音编码对结果造成干扰。

- `websocket_connect_ms`：WebSocket 握手耗时。
- `session_created_ms`：从开始连接到收到 `session.created`。
- `session_updated_ms`：从开始连接到收到 `session.updated`。
- `response_created_ms`：从发送 `response.create` 到收到 `response.created`。
- `first_text_delta_ms`：从发送 `response.create` 到第一个 `response.text.delta`。
- `first_audio_delta_ms`：从发送 `response.create` 到第一个 `response.audio.delta`。
- `response_done_ms`：从发送 `response.create` 到收到 `response.done`。

通常看三个值就够：

- 文本首字延迟：`first_text_delta_ms`
- 语音首包延迟：`first_audio_delta_ms`
- 完整回复耗时：`response_done_ms`

## 本地运行

本项目已创建本地 `.venv`，并安装了 `websocket-client`。如果需要重建环境：

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

设置环境变量。不要把真实 key 写进文档或脚本：

```bash
export STEPFUN_API_KEY='你的 StepFun API Key'
```

测文本回复速度：

```bash
.venv/bin/python scripts/measure_step_audio_2_realtime.py --mode text --runs 3
```

测语音输出速度：

```bash
.venv/bin/python scripts/measure_step_audio_2_realtime.py --mode audio --runs 3
```

保存原始 PCM16 音频：

```bash
.venv/bin/python scripts/measure_step_audio_2_realtime.py --mode audio --save-audio tmp/step-audio-2.pcm
```

脚本每轮输出一行 JSON，便于复制进表格或后续分析。多轮运行时会额外输出 `summary`，包含 `min`、`mean`、`median`、`max`。

验证音频输入到语音输出：

```bash
.venv/bin/python scripts/probe_step_audio_2_voice_input.py --verbose-events
```

验证本地前端代理链路：

```bash
.venv/bin/python scripts/probe_step_audio_2_voice_input.py \
  --proxy-url 'ws://127.0.0.1:5174/api/realtime?model=step-audio-2&endpoint=cn' \
  --verbose-events
```

## 注意事项

- 测完建议轮换已经暴露过的 API key。
- 首次请求可能包含连接和会话初始化开销；如果想测持续对话，需要另写脚本复用同一个 WebSocket 会话。
- 2026-05-22 验证：同一个 key 直连 `api.stepfun.com` 可以完成语音输入和语音输出；本地代理修正文本帧转发后也可以完成同样链路。
- `response.audio.done` 和 `response.done` 不包含音频字节；真实音频数据在 `response.audio.delta` 中。
- `step-audio-2` 支持自定义音色，内置音色可先用 `qingchunshaonv`、`wenrounansheng`、`elegantgentle-female` 或 `livelybreezy-female` 做基准测试。

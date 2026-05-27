# Asterisk + StepFun 本地 PoC 操作指南

目标：用本地 SIP softphone 拨 `6000`，让 Asterisk 通过 AudioSocket 把通话音频接到 StepFun Realtime 音频模型。

## 1. 输入 StepFun key

不要把 key 写进文件：

```bash
cd /Users/jc/Desktop/yuyin
printf "STEPFUN_API_KEY: "
stty -echo
read STEPFUN_API_KEY
stty echo
printf "\n"
export STEPFUN_API_KEY
```

## 2. 启动 AudioSocket bridge

```bash
npm run asterisk:bridge
```

默认监听：

```text
0.0.0.0:9092
```

Asterisk Docker 容器会通过 `host.docker.internal:9092` 连接这个 bridge。

可选环境变量：

- `ASTERISK_AUDIOSOCKET_HOST`：默认 `0.0.0.0`。
- `ASTERISK_AUDIOSOCKET_PORT`：默认 `9092`。
- `ASTERISK_STEPFUN_MODEL`：默认 `step-audio-2`。
- `ASTERISK_STEPFUN_ENDPOINT`：默认 `cn`，可选 `cn`、`global`、`step-plan`。
- `ASTERISK_STEPFUN_VOICE`：默认 `qingchunshaonv`。
- `ASTERISK_STEPFUN_OPENING`：AI 开场白。
- `ASTERISK_STEPFUN_INSTRUCTIONS`：StepFun 会话提示词。
- `ASTERISK_VAD_THRESHOLD`：默认 `600`。
- `ASTERISK_VAD_SILENCE_MS`：默认 `650`。
- `ASTERISK_AUDIOSOCKET_FRAME_MS`：默认 `20`，控制 bridge 写回 Asterisk 的音频帧间隔。

## 3. 启动本地 Asterisk

另开一个终端：

```bash
cd /Users/jc/Desktop/yuyin
docker compose -f docker-compose.asterisk.yml up
```

暴露端口：

```text
5060/udp
10000-10100/udp
```

## 4. 配置 SIP softphone

推荐 Linphone 或 Zoiper。

账号：

```text
Username: 1001
Password: 1001pass
Domain: 127.0.0.1
Transport: UDP
Authentication ID: 1001
Registrar URI: sip:127.0.0.1:5060;transport=udp
Outbound SIP Proxy URI: 留空
```

Linphone 6.x 的第三方 SIP 账号页建议填：

```text
Username: 1001
Password: 1001pass
Domain: 127.0.0.1
Transport: UDP
Authentication ID: 1001
Registrar URI: sip:127.0.0.1:5060;transport=udp
```

备用账号：

```text
Username: 1002
Password: 1002pass
```

## 5. 拨打测试号码

在 softphone 里拨：

```text
6000
```

预期：

1. Asterisk 接通电话。
2. Asterisk 执行 `AudioSocket(11111111-1111-4111-8111-111111111111,host.docker.internal:9092)`。
3. Node bridge 连接 StepFun Realtime。
4. 你在 softphone 里听到 AI 开场白。
5. 你说话后，AI 继续回答。

## 6. 本机已验证结果

2026-05-27 已在本机验证到：

```text
Linphone 1001 REGISTER -> Asterisk 200 OK
Linphone 1001 INVITE 6000 -> Asterisk Answer
Asterisk AudioSocket -> Node bridge accepted
Node bridge -> StepFun upstream open
StepFun session updated
bridge sending opening line
StepFun response created
bridge outbound audio frames=1
StepFun response done
```

关键 Asterisk 侧日志：

```text
Added contact 'sip:1001@192.168.65.1:52151' to AOR '1001'
Endpoint 1001 is now Reachable
Executing [6000@from-internal:4] AudioSocket(...)
```

关键 bridge 侧日志：

```text
[audiosocket] accepted 127.0.0.1:51501
[audiosocket] inbound audio frames=1 rate=8000 samples=160 rms=108
[audiosocket] StepFun upstream open
[audiosocket] StepFun session updated
[audiosocket] sending opening line
[audiosocket] outbound audio frames=1 rate=8000 samples=3840
```

后续对话链路也用合成 AudioSocket 客户端验证过：先收到开场白音频，然后发送一段 8 kHz PCM16 中文语音，StepFun 再次返回音频，bridge 日志出现 `outbound audio frames=100`。

## 7. 常见问题

如果 softphone 注册失败：

- 确认 Docker Asterisk 正在运行。
- 确认 softphone 使用 UDP。
- 确认本机没有其他服务占用 `5060/udp`。
- Asterisk PJSIP 入站注册要求 AOR 对象名匹配 REGISTER `To:` 头里的用户名，所以 `1001` 的 AOR 必须叫 `1001`，不能叫 `1001-aor`。

如果拨 `6000` 后没有声音：

- 确认 `npm run asterisk:bridge` 先启动。
- 看 bridge 终端是否出现 `accepted` 日志。
- 看 Asterisk 终端是否能连到 `host.docker.internal:9092`。
- 确认 `STEPFUN_API_KEY` 有效且有 `step-audio-2` 权限。
- Docker 本机 softphone 场景下，Asterisk 需要对 Linphone 广告 `127.0.0.1`，否则 SDP/Contact 会暴露容器 IP，Linphone 可能收不到媒体或最终 ACK。

如果能听到 AI 但声音一卡一卡：

- 看 Asterisk 日志是否出现 `translate.c:424 framein: Out of buffer space`。
- StepFun 返回的音频 delta 可能是几百毫秒的大块 PCM，bridge 必须拆成约 20ms 的 `slin8` 小帧，并按真实时间写回 Asterisk。
- 默认 `ASTERISK_AUDIOSOCKET_FRAME_MS=20`。如果某个 SIP 线路有不同 packetization 要求，再小幅调整这个值。
- 修正后合成客户端验证到每个返回音频 payload 为 `320 bytes`，即 8 kHz PCM16 的 160 sample / 20ms。

如果能听到开场白但后续不回复：

- 调低 `ASTERISK_VAD_THRESHOLD`，例如 `400`。
- 调长 `ASTERISK_VAD_SILENCE_MS`，例如 `900`。
- 确认 softphone 麦克风权限打开。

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

## 3. 启动本地 Asterisk

另开一个终端：

```bash
cd /Users/jc/Desktop/yuyin
docker compose -f docker-compose.asterisk.yml up --build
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
SIP Server: 127.0.0.1
Username: 1001
Password: 1001pass
Transport: UDP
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

## 6. 常见问题

如果 softphone 注册失败：

- 确认 Docker Asterisk 正在运行。
- 确认 softphone 使用 UDP。
- 确认本机没有其他服务占用 `5060/udp`。

如果拨 `6000` 后没有声音：

- 确认 `npm run asterisk:bridge` 先启动。
- 看 bridge 终端是否出现 `accepted` 日志。
- 看 Asterisk 终端是否能连到 `host.docker.internal:9092`。
- 确认 `STEPFUN_API_KEY` 有效且有 `step-audio-2` 权限。

如果能听到开场白但后续不回复：

- 调低 `ASTERISK_VAD_THRESHOLD`，例如 `400`。
- 调长 `ASTERISK_VAD_SILENCE_MS`，例如 `900`。
- 确认 softphone 麦克风权限打开。

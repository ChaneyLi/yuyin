# Asterisk + StepFun 阶段 0 下一步

目标：先不接真实中国大陆外呼线路，在本机用 Asterisk 和 SIP softphone 验证 StepFun 音频桥。

## 为什么先做阶段 0

真实线路侧需要供应商、资质、号码和 SIP trunk。为了避免电话线路还没确定就陷入商务和合规流程，先本地证明核心音频链路：

```text
SIP softphone
  -> 本地 Asterisk
  -> AudioSocket
  -> 本项目 StepFun 音频桥
  -> StepFun Realtime
  -> 本项目 StepFun 音频桥
  -> Asterisk
  -> SIP softphone
```

这个阶段成功后，才能判断后续接 SIP trunk 时主要风险在“线路供应商”，而不是我们的 StepFun 音频桥。

## 当前本机环境

已检查：

- Docker 可用路径：`/usr/local/bin/docker`
- Homebrew 可用路径：`/Users/jc/.local/homebrew/bin/brew`
- 未发现系统级 `asterisk` 命令

因此第一版建议用 Docker 跑 Asterisk。

## 推荐执行顺序

### 1. 本地 Asterisk PoC 配置

当前探索分支已新增：

```text
config/asterisk/extensions.conf
config/asterisk/pjsip.conf
config/asterisk/rtp.conf
docker-compose.asterisk.yml
scripts/asterisk-audiosocket-bridge.ts
src/lib/asterisk-audiosocket.ts
src/lib/asterisk-audiosocket.test.ts
docs/asterisk-stepfun-local-poc.md
```

### 2. 先实现 AudioSocket 协议解析和编码

Asterisk AudioSocket 数据帧结构：

```text
1 byte   type
2 bytes  payload length, big-endian
n bytes  payload
```

第一版只需要处理：

- 音频帧：从 Asterisk 收 PCM，送 StepFun。
- 音频帧：从 StepFun 收 PCM，送回 Asterisk。
- 结束/错误帧：关闭会话。

### 3. 启动 StepFun AudioSocket bridge

桥接脚本监听本地 TCP，例如：

```text
127.0.0.1:9092
```

Asterisk Dialplan 通过 `AudioSocket()` 连接这个地址。

### 4. 启动 Docker Asterisk

本地 Asterisk 暴露：

```text
5060/udp  SIP
10000-10100/udp RTP
```

配置两个 SIP 分机：

```text
1001 / 1001pass
1002 / 1002pass
```

第一版可以让 softphone 注册 `1001`，拨一个测试号码，例如 `6000`，进入 AudioSocket bridge。

### 5. 用 SIP softphone 测试

推荐 Linphone、Zoiper 或 MicroSIP。配置：

```text
Username: 1001
Password: 1001pass
Domain: 127.0.0.1
Transport: UDP
Authentication ID: 1001
Registrar URI: sip:127.0.0.1:5060;transport=udp
```

拨号：

```text
6000
```

预期：

1. Asterisk 接通本地呼叫。
2. Asterisk 连接 AudioSocket bridge。
3. bridge 连接 StepFun Realtime。
4. AI 先说开场白。
5. 你对 softphone 说话，StepFun 音频模型回复。

### 6. 成功标准

阶段 0 成功必须满足：

- softphone 能注册到本地 Asterisk。
- 拨 `6000` 后能听到 StepFun AI 开场白。
- 用户说话后 AI 能继续对话。
- 挂断后 bridge 和 Asterisk 会话都能释放。

## 2026-05-27 阶段 0 进展

已完成并验证：

- Asterisk Docker 使用预构建镜像 `ghcr.io/andrius/asterisk:latest`，该镜像包含 `app_audiosocket.so`、`chan_audiosocket.so`、`res_audiosocket.so`。
- Linphone 6.x 可用 `1001 / 1001pass` 注册到本地 Asterisk。
- `1001` 拨 `6000` 后，Asterisk 能进入 `AudioSocket(...,host.docker.internal:9092)`。
- Node bridge 能连接 StepFun Realtime，收到 `session.updated`，并触发 AI 开场白。
- bridge 已打印入站音频帧和出站模型音频帧，证明 StepFun 音频已返回到 AudioSocket。
- 合成 AudioSocket 客户端发送 8 kHz PCM16 中文语音后，StepFun 再次返回音频，证明开场白之后还可以继续对话。

本次修正的两个关键点：

- PJSIP AOR 名称必须匹配入站 REGISTER 的 `To:` 用户名，所以本地分机 AOR 使用 `1001`、`1002`，不使用 `1001-aor`、`1002-aor`。
- Docker 本机 softphone 场景下，Asterisk transport 广告 `external_media_address=127.0.0.1` 和 `external_signaling_address=127.0.0.1`，并且不要把 Docker host 的 `192.168.65.1` 归入 `local_net`，否则 Linphone 会看到容器 IP，导致 SIP ACK/媒体路径异常。

## 2026-05-27 音频卡顿修正

问题现象：拨通后能听到 AI，但声音断续、卡顿、不清楚。

定位证据：

- Asterisk 日志出现 `translate.c:424 framein: Out of buffer space`。
- bridge 日志里 StepFun 返回的首个出站音频块约 `samples=3840`，在 8 kHz 下约等于 480ms。

根因判断：bridge 把 StepFun 的大块 PCM 直接写回 AudioSocket。电话链路更适合稳定的 20ms 小帧，否则 Asterisk 转码和播放缓冲会被突发大包冲击。

修正：bridge 现在把 StepFun PCM 拆成 `ASTERISK_AUDIOSOCKET_FRAME_MS` 控制的小帧，默认 20ms，并用队列按真实时间写回 Asterisk。

验证：合成 AudioSocket 客户端收到的返回音频 payload 稳定为 `320 bytes`，即 8 kHz PCM16 的 160 sample / 20ms；bridge 日志显示 `outbound audio frames=... rate=8000 samples=160`。

实听结果：2026-05-27 通过 Linphone 拨 `6000` 后，用户确认 AI 声音已经“非常通顺”。阶段 0 的本地音频链路可以视为通过，下一步应进入真实线路 PoC，而不是继续优化本地软电话路径。

## 并行要做的线路供应商问题

技术 PoC 开发同时，可以去问供应商：

```text
是否能提供中国大陆可外呼的标准 SIP trunk？
能否接入我们自己的 Asterisk？
是否给双向 RTP 音频？
支持哪些 codec：PCMA、PCMU、L16、G.722？
是否能先给测试 trunk 外呼我自己的手机号？
主叫号码、企业资质、话术报备需要什么？
```

供应商回答“只能用我们的机器人平台/智能外呼平台”时，要继续追问是否能提供标准 SIP/RTP trunk。否则不满足 StepFun 音频模型直连需求。

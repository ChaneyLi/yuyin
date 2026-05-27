# 国内 SIP Trunk + Asterisk + StepFun 音频桥方案

调研日期：2026-05-27

目标：在中国大陆电话场景下，外呼接通后让 StepFun Realtime 音频模型直接和对方语音对话，不走平台 ASR/TTS，也不走手机免提空气传播。

## 结论

这个方案技术上可行，也是当前“必须使用 StepFun 音频模型”约束下最匹配的路线。

关键难点不在 StepFun，也不在音频转码，而在电话线路侧：需要拿到合规可用的中国大陆外呼 SIP trunk，且该 trunk 必须能接入我们自己的 Asterisk 或 FreeSWITCH，让我们控制 RTP 音频。

## 推荐架构

```text
业务系统
  -> Asterisk 发起外呼
  -> 国内 SIP trunk / 运营商线路
  -> 中国大陆手机

中国大陆手机音频
  -> SIP/RTP
  -> Asterisk
  -> AudioSocket 或 ARI ExternalMedia
  -> StepFun 音频桥
  -> StepFun Realtime

StepFun Realtime 音频
  -> StepFun 音频桥
  -> AudioSocket 或 ARI ExternalMedia
  -> Asterisk
  -> SIP/RTP
  -> 中国大陆手机
```

## Asterisk 优先于 FreeSWITCH

第一版建议用 Asterisk。理由：

- Asterisk 官方 AudioSocket 协议简单，面向实时音频收发。
- AudioSocket 的协议包很小：1 字节类型、2 字节长度、再跟音频 payload。
- 官方协议定义支持 signed linear PCM，包括 8kHz、16kHz、24kHz 等采样率类型。
- Asterisk 官方 ARI ExternalMedia 也支持把 bridge 媒体导向外部服务，并支持把外部媒体注入 bridge。

FreeSWITCH 也能做，但双向实时音频桥通常依赖 ESL、自定义 module、media bug 或社区模块。第一版为了减少不确定性，先用 Asterisk。

## 两种 Asterisk 接法

### 方案 A：AudioSocket，最快 PoC

```text
Asterisk Dialplan
  -> AudioSocket()
  -> Node.js AudioSocket 服务
  -> StepFun Realtime
```

优点：

- 协议简单，容易在 Node.js 里实现。
- 很适合先验证“电话音频进 StepFun，StepFun 音频回电话”。
- 可以复用当前项目已有的 PCM16/重采样/μ-law 转码经验。

代价：

- 呼叫控制能力比 ARI 弱。
- 复杂并发、转接、通话状态管理后面可能要补。

第一版建议：用 AudioSocket 起步，8kHz PCM 和 StepFun 24kHz PCM 之间做重采样。

### 方案 B：ARI ExternalMedia，产品化更强

```text
Asterisk ARI App
  -> 创建 ExternalMedia channel
  -> 把通话 channel 和 ExternalMedia channel 放进 bridge
  -> 外部 Node.js RTP 服务桥接 StepFun
```

优点：

- 呼叫控制、桥接、挂断、状态事件更完整。
- 官方文档明确 ExternalMedia 可以把 bridge 媒体发给外部服务，也能把外部媒体注入 bridge。
- 更适合后续做并发、转人工、队列、录音、质检、失败重试。

代价：

- 第一版实现复杂度高于 AudioSocket。
- 要处理 RTP 收发、payload type、时间戳、jitter buffer 等细节。

建议：AudioSocket PoC 跑通后，再升级到 ARI ExternalMedia。

## SIP trunk 供应商验收问题

找国内线路供应商时，不要只问“能不能 AI 外呼”。要问这些具体问题：

1. 是否支持中国大陆手机号外呼。
2. 是否提供标准 SIP trunk 或 SIP 注册账号，能接入我们自己的 Asterisk/FreeSWITCH。
3. 是否给双向 RTP 媒体，而不是只提供平台机器人、语音通知、文本智能体。
4. 支持哪些 codec：PCMA、PCMU、G.729、G.722、Opus、L16/PCM。
5. 是否允许我们自己的系统实时处理和回注音频。
6. 支持多少并发、每秒发起呼叫限制、失败码回传方式。
7. 主叫号码如何申请和展示，是否支持企业固定号码或中继号。
8. 需要哪些资质：企业实名认证、语音资质、话术报备、外呼用途审核。
9. 是否要求通话开始时进行 AI 身份告知、录音告知或退订机制。
10. 是否提供测试 trunk，可以先外呼自己的手机号。

如果供应商只能提供“智能外呼机器人平台”或“大模型网关文本接口”，那不满足 StepFun 音频模型直连要求。

## 可重点问的供应商方向

### 阿里云语音 SIP

阿里云语音服务存在语音 SIP 接入流程和 SIP 对接环境。需要进一步向商务或工单确认：

- 是否可给企业提供能接入自有 Asterisk 的外呼 SIP trunk。
- 是否允许实时双向 RTP 接入和自研 AI 音频处理。
- 是否支持普通语音中继号呼入呼出。

### 腾讯云联络中心自有号码 SIP Trunk

腾讯云联络中心官方支持企业自携号码通过 SIP Trunk 接入，用于呼入和呼出。但这条文档主要描述“企业自有号码接入腾讯云联络中心”。需要进一步确认：

- 是否能让我们的 Asterisk 位于媒体主链路里。
- 是否只是把线路接到 TCCC 平台，而不能把原始音频交给我们。
- 是否可以绕过 TCCC 智能体，直接由我们的 StepFun 音频桥处理通话。

### 第三方运营商/SIP trunk 服务商

这可能反而是最直接的路线：供应商给我们 SIP 注册账号、网关地址、认证方式和出局规则，我们的 Asterisk 直接注册并外呼。

验收标准只有一个：Asterisk 能接通自己的手机号，并能拿到双向 RTP 音频。

## 推荐 PoC 顺序

### 阶段 0：不接真实线路，先本地验证音频桥

```text
SIP softphone
  -> 本地 Asterisk
  -> AudioSocket
  -> StepFun 音频桥
  -> StepFun Realtime
```

目标：

- 证明 AudioSocket 到 StepFun Realtime 可用。
- 证明 AI 开场白能通过 Asterisk 播回软电话。
- 证明用户说话后能进入持续对话。

### 阶段 1：接测试 SIP trunk，外呼自己的手机号

```text
Asterisk
  -> 测试 SIP trunk
  -> 自己的中国大陆手机号
  -> StepFun 音频桥
```

目标：

- 验证线路资质、主叫号码、接通状态、RTP 编码和真实网络延迟。
- 只外呼自己的号码，不外呼真实客户或联系人。

### 阶段 2：加入外呼编排

新增业务 API：

```text
POST /calls
{
  "to": "+86...",
  "openingLine": "...",
  "instructions": "..."
}
```

目标：

- API 发起外呼。
- 接通后 AI 第一时间说开场白。
- 挂断后返回完整通话状态。

### 阶段 3：合规和稳定性

补齐：

- AI 身份告知。
- 录音和转写授权策略。
- 外呼频控、黑名单、重试限制。
- 通话日志和失败码。
- 人工接管或安全挂断。

## 当前项目后续要新增的模块

建议后续实现：

```text
scripts/asterisk-audiosocket-bridge.mjs
src/lib/asterisk-audiosocket.ts
src/lib/sip-audio-session.ts
docs/asterisk-stepfun-local-poc.md
config/asterisk/extensions.conf.example
config/asterisk/pjsip.conf.example
```

可以复用现有：

- `src/lib/telephony-codec.ts`：PCM16、μ-law、8k/24k 重采样。
- `src/lib/session.ts`：StepFun session/update/opening line 事件。
- `src/lib/local-vad.ts`：电话侧本地 VAD。

## 下一步决策

建议先做阶段 0：本地 Asterisk + AudioSocket + StepFun 音频桥。它不依赖国内线路，能最快验证我们的音频桥代码。并行去找 SIP trunk 供应商，按本文的验收问题逐项确认。

如果阶段 0 成功，供应商也确认能给我们标准 SIP trunk，那么这个方案就可以进入真实外呼 PoC。

## 参考

- Asterisk AudioSocket 协议: https://docs.asterisk.org/Configuration/Channel-Drivers/AudioSocket/
- Asterisk ARI ExternalMedia: https://docs.asterisk.org/Development/Reference-Information/Asterisk-Framework-and-API-Examples/External-Media-and-ARI/
- Asterisk AudioSocket Dialplan Application: https://docs.asterisk.org/Asterisk_22_Documentation/API_Documentation/Dialplan_Applications/AudioSocket/
- 阿里云语音 SIP 接入流程: https://help.aliyun.com/zh/vms/voice-sip-access-process
- 腾讯云联络中心自有号码 SIP Trunk 对接: https://cloud.tencent.com/document/product/679/73527

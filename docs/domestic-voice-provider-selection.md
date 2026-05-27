# 中国大陆电话 AI 服务选型

调研日期：2026-05-27

目标：服务中国大陆电话场景，让电话接通后由 AI 直接在线路内说话，不再依赖手机免提和空气传播。

## 结论

中国大陆场景不建议继续把 Twilio 作为外呼主链路。Twilio 官方 China Voice Guidelines 明确说明不支持拨打中国大陆外呼。Twilio 仍可作为海外技术验证工具，但不适合作为中国大陆用户电话 AI 的主供应商。

如果接受“平台 ASR/TTS + 文本大模型网关”，中国大陆推荐优先看：

1. 阿里云智能联络中心 AICCS 的通信智能引擎。
2. 腾讯云联络中心 TCCC 的语音智能体。

如果必须坚持 StepFun Realtime 音频模型，也就是电话音频必须原样进入 StepFun、StepFun 音频必须直接回到电话线路，则应优先评估国内 SIP trunk + Asterisk/FreeSWITCH，或寻找明确支持双向原始媒体流的国内电话供应商。

## 阿里云 AICCS 通信智能引擎

阿里云“通信智能引擎”适合文本大模型电话 PoC。它不是 Twilio 那种把原始电话音频直接推给我们的 WebSocket，而是由阿里云负责号码、电话接入、ASR、TTS、打断、静音检测等电话层能力。我们的系统通过大模型网关协议提供 AI 文本回复。

典型链路：

```text
中国大陆用户手机
  -> 阿里云号码/外呼线路
  -> 阿里云通信智能引擎
  -> 阿里云 ASR/TTS/通话控制
  -> 我们的大模型网关 HTTP 接口
  -> 我们调用 StepFun 或其他 LLM
  -> 返回流式文本
  -> 阿里云播报给电话对端
```

优点：

- 更贴近中国大陆号码和合规流程。
- 官方快速开始包含企业实名认证、语音资质、号码、话术、大模型等步骤。
- 支持选择百炼大模型、自有大模型或第三方大模型。
- 官方文档说明支持抢话、沉默、打断和通话实时质检。
- 我们不需要第一版就处理 PSTN codec、RTP、SIP、ASR、TTS。

代价：

- 第一版集成重点会从“音频媒体桥”变成“大模型网关文本接口”。
- 如果坚持使用 StepFun Realtime 音频模型，阿里云 AICCS 标准大模型网关不满足要求；它更自然的是接文本模型、百炼模型或一个兼容 OpenAI/文本流的大模型接口。

因此，阿里云 AICCS 可以实现“打电话出去后 AI 跟那个人对话”，但默认实现形态是：

```text
电话音频
  -> 阿里云 ASR
  -> 我们的文本大模型网关
  -> 阿里云 TTS
  -> 电话音频
```

这和“StepFun 音频模型直接听电话、直接生成电话音频”不是同一条路线。

## 备选方案：腾讯云 TCCC 语音智能体

腾讯云 TCCC 的语音智能体也值得评估。官方文档说明其目标是实现自然语言处理、智能问答和自动化外呼，并能对接多种类型的大模型。

典型链路：

```text
中国大陆用户手机
  -> 腾讯云联络中心号码/自有电话线路
  -> TCCC 语音智能体
  -> 腾讯云通话、ASR/TTS、智能体流程
  -> 自定义大模型或腾讯云模型
  -> 电话播报
```

优点：

- 与联络中心、坐席、外呼、质检、流程编排结合较紧。
- 官方智能体外呼 API 要求通过 `SdkAppId`、`AICall`、`Callee`、`Caller`、`Prompt`、`LLMType` 等参数发起。
- 适合后续需要坐席、客服工作台、机器人外呼管理的场景。

代价：

- 官方外呼接口说明需要接入自有电话。
- 对我们当前项目来说，仍然更像“接平台智能体/大模型接口”，不是 Twilio 风格原始媒体流桥。

## 什么时候选 SIP trunk

如果业务硬性要求我们自己拿到电话的原始音频流，再把音频接入 StepFun Realtime，那么国内平台型智能外呼未必满足，需要走：

```text
国内 SIP trunk / 运营商线路
  -> Asterisk 或 FreeSWITCH
  -> 我们的音频媒体桥
  -> StepFun Realtime
```

这条路线控制力最高，但第一版成本最高，需要处理 SIP、RTP、NAT、转码、录音、并发、合规和运营商对接。

如果 StepFun 音频模型是硬约束，这条路线应从备选变成主线。核心验证点是供应商能否提供：

- 中国大陆可用的外呼线路或 SIP trunk。
- 双向 RTP/SIP 媒体接入，而不是只提供语音通知、文本机器人或平台 ASR/TTS。
- 合规可落地的外呼资质、号码、录音/告知和频控。
- 能把接通、挂断、忙线、拒接等状态通过 SIP 或 API 返回。

## 当前项目的路线调整

如果选择阿里云或腾讯云，当前 Twilio PoC 的价值仍然保留：它证明了“电话媒体桥 + AI”的基本方向。但中国大陆第一版建议新增一条独立集成：

```text
scripts/cloud-voice-provider
src/lib/provider-gateway
```

如果接受平台 ASR/TTS，第一阶段可以做阿里云 AICCS 大模型网关：

1. 实现一个公网 HTTP 服务，接受阿里云大模型网关请求。
2. 把用户转写文本发给 StepFun 文本模型或其他 LLM。
3. 用阿里云要求的流式协议返回文本。
4. 在阿里云控制台配置通信智能体、话术、号码和测试任务。
5. 先外呼自己的手机号，再考虑外呼真实联系人。

如果坚持 StepFun 音频模型，第一阶段应改为 SIP 音频桥：

1. 找到支持中国大陆外呼的 SIP trunk 或电话线路供应商。
2. 用 Asterisk/FreeSWITCH 接入线路。
3. 将通话 RTP 转成 PCM16，送入 StepFun Realtime。
4. 将 StepFun `response.audio.delta` 转回电话侧 codec。
5. 先外呼自己的手机号验证 AI 开场和双向对话。

## 建议

如果可以接受 ASR/TTS + 文本大模型，第一选择是阿里云 AICCS 通信智能引擎。它最适合作为中国大陆文本电话 AI 第一版 PoC。

如果 StepFun 音频模型是硬约束，第一选择应改成国内 SIP trunk + Asterisk/FreeSWITCH 音频桥。阿里云 AICCS 可以作为后备路线，但不是当前硬约束下的最优解。

详细方案见 [国内 SIP Trunk + Asterisk + StepFun 音频桥方案](./sip-stepfun-bridge-plan.md)。

第二选择：腾讯云 TCCC 语音智能体。如果你后续更需要完整客服联络中心、坐席和工作台能力，可以并行评估。

暂不推荐：继续用 Twilio 外呼中国大陆手机号；官方不支持。

## 参考

- Twilio China Voice Guidelines: https://www.twilio.com/en-us/guidelines/cn/voice
- Twilio Calling Limitations to China: https://help.twilio.com/articles/360016488474-Calling-Limitations-to-China
- 阿里云智能联络中心通信智能引擎快速开始: https://help.aliyun.com/zh/aiccs/getting-started/intelligent-communication-engine-quick-start
- 阿里云大模型网关对接参数协议: https://help.aliyun.com/zh/aiccs/user-guide/large-model-gateway-docking-parameter-protocol
- 腾讯云 TCCC 语音智能体快速入门: https://cloud.tencent.com/document/product/679/116185
- 腾讯云 TCCC 智能体外呼 API: https://cloud.tencent.cn/document/product/679/111211

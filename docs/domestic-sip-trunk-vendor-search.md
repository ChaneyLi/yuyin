# 国内标准 SIP/RTP 线路供应商寻找手册

日期：2026-05-27

目标：找到可外呼中国大陆手机号、可接入自有 Asterisk/FreeSWITCH、提供双向 SIP/RTP 媒体的测试线路，用于 StepFun 音频模型直连电话对话。

## 核心原则

不要只问“能不能 AI 外呼”。要问“能不能提供标准 SIP trunk 或云中继，让我们的 Asterisk 直接发起 INVITE，并拿到双向 RTP 音频”。

只要供应商回答“只能使用我们的智能外呼平台、机器人平台、语音通知 API、文本大模型接口”，就不满足本项目当前目标。

## 优先寻找渠道

### 1. 云厂商语音 SIP

阿里云语音服务公开文档明确有“语音 SIP / SIP Trunk”接入流程。它的特点是邀约制、企业资质审核、IP 白名单和前缀控制。优先找阿里云商务或工单确认：

- 是否能用于外呼中国大陆手机号。
- 是否允许自有 Asterisk 接入。
- 媒体是否是标准双向 RTP。
- 是否允许我们实时处理并回注音频，而不是只能播放语音模板。
- 是否能先给测试 trunk，仅外呼自己的手机号。

腾讯云联络中心公开文档支持“自有号码 SIP_Trunk 对接”和电话呼入呼出，但要重点确认它是否只是把号码接入腾讯云联络中心平台。如果媒体必须进入 TCCC 坐席/机器人体系，而不能接入我们的 Asterisk，就不满足 StepFun 音频直连。

### 2. 运营商政企渠道

直接找中国移动、中国联通、中国电信的政企客户经理，关键词是：

```text
IMS 语音专线
SIP 中继
云中继
企业语音中继
IPPBX 对接运营商线路
呼叫中心外呼线路
```

这种渠道经常不是自助购买，需要企业资质、用途说明、主叫号码申请、话术或外呼内容审核。

### 3. 呼叫中心/IPPBX/云中继集成商

找做呼叫中心线路、云 PBX、IPPBX、FreeSWITCH、Asterisk 集成的服务商。关键词：

```text
SIP 中继 Asterisk
SIP Trunk FreeSWITCH
云中继 AI 外呼
IPPBX SIP 中继 外呼线路
呼叫中心 SIP 线路 中国大陆外呼
```

这类供应商更可能理解“Asterisk 自己接 trunk、自己拿 RTP”的需求，但要严格确认线路合法性、号码来源、资质和反诈管控。

## 首轮硬性筛选问题

复制下面这段发给供应商：

```text
我们需要测试一条中国大陆可外呼的标准 SIP trunk / SIP 中继线路。

要求：
1. 我们自己的 Asterisk/FreeSWITCH 直接接入。
2. 我们自己发起 INVITE 外呼中国大陆手机号。
3. 接通后我们能拿到双向 RTP 音频，并能实时回注音频。
4. 不使用贵司智能外呼机器人、ASR/TTS、语音模板播放或文本网关。
5. 模型侧由我们自己的 StepFun Realtime 音频模型处理。
6. 第一阶段只外呼我们自己的测试手机号。

请确认：
- 是否支持标准 SIP trunk 或 SIP 注册账号？
- 鉴权方式是 IP 白名单还是账号密码注册？
- 支持哪些 codec：PCMA、PCMU、G.729、G.722、L16？
- 是否能提供测试 trunk？
- 是否能提供 SIP 信令地址、RTP 媒体地址范围、端口、并发、频控和失败码说明？
- 主叫号码、企业资质、用途审核、话术报备分别需要什么？
```

如果对方不能正面回答 1、2、3、4，基本可以跳过。

## 供应商必须交付的信息

拿到测试线路前，至少要让供应商给这些信息：

- SIP server 域名或 IP。
- SIP 端口和传输协议：UDP、TCP、TLS。
- 鉴权方式：IP 白名单、账号注册、Digest auth。
- RTP IP 范围和端口范围。
- 支持 codec，最低需要 PCMA 或 PCMU。
- 出局号码规则：是否要加前缀、是否支持 `+86`、是否用 `0` 开头。
- 主叫号码规则：固定号码、95/400、固话、中继号，是否可外显。
- 并发数、CPS、单号码频控、同被叫频控。
- 呼叫失败码和 CDR 获取方式。
- 是否允许录音、是否必须播放身份告知。
- 测试期价格、正式价格、号码月租、并发费、分钟费。

## 最小 PoC 验收

第一条测试线路只验收四件事：

1. Asterisk 能注册或通过 IP 白名单出局。
2. Asterisk 能外呼自己的中国大陆手机号。
3. 接通后 Asterisk 能收到对方语音 RTP，也能把 StepFun 音频播给对方。
4. 挂断后 Asterisk 和 bridge 都能释放会话并记录失败码/时长。

不要一开始就接真实客户、批量外呼、营销场景或高并发。

## 推荐优先级

1. 先问阿里云语音 SIP：官方文档明确有 SIP Trunk 接入，适合做合规入口验证。
2. 同时问运营商政企或云中继集成商：更可能给到自有 Asterisk 可接的线路。
3. 腾讯云联络中心可以作为备选，但要确认媒体能否进入我们的 Asterisk，而不是只能进入 TCCC 平台。

## 腾讯云 TCCC 单独判断

腾讯云联络中心（TCCC）公开文档确认支持自有号码通过标准 SIP_TRUNK 接入，并支持呼入和呼出。它还支持三种通道对接模式：TCCC 提供 SIP 账号、公网 SIP 中继对接、线路运营商提供 SIP 注册账号。

这说明腾讯云可以作为候选，但目前从公开文档看，它更像“把企业自有号码/线路接入腾讯云联络中心平台”，不一定等同于“腾讯云给我们一条可由自有 Asterisk 独立外呼并直接收发双向 RTP 的线路”。本项目要继续问清楚下面几个点：

```text
我们不是要把号码接进 TCCC 坐席台或 TCCC 语音智能体。
我们需要自有 Asterisk/FreeSWITCH 作为呼叫控制和媒体处理节点。

请确认：
1. 是否支持我们的 Asterisk 直接作为 SIP trunk 客户端/对端发起外呼？
2. 被叫接通后，RTP 媒体是否能直接到达我们的 Asterisk，而不是只进入 TCCC 座席/智能体平台？
3. 是否允许我们把 RTP 实时桥接到自有 StepFun Realtime 音频模型，并把模型音频回注到同一路通话？
4. 是否可以只申请测试通道，第一阶段仅呼叫企业自有测试手机号？
5. 如果必须使用 TCCC SDK/API 呼出，是否有实时双向音频流接口可接入外部音频模型？
```

判断标准：

- 如果腾讯云能提供“公网 SIP 中继对接”到我们的 Asterisk，并且双向 RTP 进出都在我们这里，适合继续 PoC。
- 如果只能通过 TCCC PC 工作台、SDK Call、小程序外呼、预测式外呼或 TCCC 语音智能体承载媒体，就不适合当前 StepFun 音频直连方案。
- 如果 TCCC 可以做号码合规、呼叫控制，但无法给实时媒体流，只能作为后续备选产品路线，不作为阶段 1 主线。

## 腾讯云不可用后的替代路线

如果腾讯云不能把双向 RTP 直接交给我们的 Asterisk，不要继续在“云联络中心”产品里绕。下一步应转向更底层的线路入口。

### A. 阿里云语音 SIP

优先问阿里云“语音服务”的语音 SIP，而不是只问云联络中心。公开资料显示语音 SIP 业务提供语音中继号，普通语音中继号支持呼入呼出，购买后通过语音 SIP 和自有呼叫中心系统对接。这个方向最接近本项目目标。

需要确认：

```text
我们使用自有 Asterisk 作为呼叫中心系统。
是否支持普通语音中继号外呼中国大陆手机号？
接通后是否是标准 SIP/RTP 双向媒体？
是否允许我们把 RTP 实时桥接到外部 StepFun Realtime 音频模型？
是否能先开测试号/测试 trunk，仅呼叫企业自有测试手机号？
```

### B. 运营商政企 IMS/SIP 中继

直接找移动、联通、电信政企客户经理，明确说要“企业 IPPBX/Asterisk 对接运营商 IMS/SIP 中继”。这种路线通常资质和流程更重，但媒体路径最清楚，适合正式生产。

适合的采购表述：

```text
企业自建 Asterisk/FreeSWITCH，需要一条可外呼的 IMS/SIP 语音中继。
要求运营商侧提供 SIP 信令地址、RTP 媒体地址范围、codec、并发和主叫号码规则。
第一阶段只做企业内部测试号码外呼验证。
```

### C. 云中继/IPPBX 集成商

找做 Asterisk、FreeSWITCH、IPPBX、呼叫中心线路的集成商。它们可能从运营商拿线，再以标准 SIP trunk 形式给企业。优点是沟通快、懂 PBX；风险是线路来源、合规、号码外显、频控和稳定性必须查清楚。

硬性要求：

- 要能说清楚线路上游、号码归属和资质流程。
- 要能提供 SIP 信令、RTP 地址范围和失败码。
- 要能签测试范围，只呼叫自有测试手机号。
- 不接受“只能进我们的机器人平台/坐席平台”的方案。

### D. 本地语音网关/数字中继网关

如果云 SIP trunk 很难开，可以走传统企业语音接入：运营商给企业固定电话、IMS、E1/PRI 或模拟线，再用语音网关转换成 SIP 接 Asterisk。

这条路工程更重，但媒体完全在本地 PBX 侧，适合需要最大可控性的场景。可以关注：

- IMS/SIP 到 Asterisk。
- E1/PRI 到 Asterisk。
- FXO/模拟外线到 Asterisk。

### E. SIM/GoIP 网关仅作实验室选项

SIM 卡网关或 GoIP 能把手机卡通话转换成 SIP，看起来很快，但不建议作为正式外呼路线。原因是号码合规、反诈风控、运营商封停、并发和话务来源都很难保证。最多只能用于内部实验室验证“电话音频链路”，不能作为生产方案。

## 当前推荐动作

并行推进三件事：

1. 向阿里云问“语音服务语音 SIP”，不要只问云联络中心。
2. 找本地运营商政企客户经理问 IMS/SIP 中继或云中继。
3. 找 2-3 家 Asterisk/FreeSWITCH/IPPBX 集成商，用硬性筛选问题过滤。

最先能给测试 trunk、且能明确双向 RTP 到我们 Asterisk 的，就是阶段 1 PoC 供应商。

## 搜索关键词

```text
阿里云 语音 SIP Trunk
腾讯云 自有号码 SIP_Trunk 对接
中国大陆 SIP 中继 Asterisk
IMS 语音专线 SIP 中继
云中继 SIP trunk AI 外呼
IPPBX SIP 中继 外呼线路
呼叫中心 SIP 线路 中国大陆外呼
FreeSWITCH SIP trunk 国内线路
阿里云 语音SIP 普通语音中继号 呼入呼出
运营商 IMS SIP 中继 IPPBX 对接
企业 Asterisk SIP 中继 线路
E1 PRI SIP 网关 Asterisk
```

## 参考

- 阿里云语音 SIP 接入流程：https://help.aliyun.com/zh/vms/voice-sip-access-process
- 阿里云语音 SIP 和语音双呼定价：https://help.aliyun.com/zh/vms/voice-sip-and-voice-dual-pricing
- 腾讯云联络中心自有号码 SIP Trunk 对接：https://cloud.tencent.com/document/product/679/73527
- 腾讯云联络中心语音通话能力：https://cloud.tencent.com/document/product/679/73386
- 腾讯云联络中心 PC 端点击呼出：https://cloud.tencent.com/document/product/679/73534
- 腾讯云联络中心语音智能体呼入：https://cloud.tencent.com/document/product/679/116221
- 云中继 SIP Cloud Trunk 示例：https://www.yunzongji.cn/cloud-trunk.html
- Yeastar IPPBX 外线中继/语音网关说明：https://www.yeastar.cn/external-lines-ip-pbx/
- 高科通信 IMS/E1 中继网关说明：https://www.gktel.com.cn/product/imspro_100000029599263.html

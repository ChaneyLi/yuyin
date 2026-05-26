# Android 手机电话 AI Demo 操作指南

本文说明如何把当前 StepFun Realtime 语音测试台和一台 Android 手机组合起来，跑通“电脑控制手机拨号，AI 通过外部音频链路参与电话”的演示。

这不是产品化电话接入方案。产品版仍应走云通信、SIP、Asterisk 或 FreeSWITCH 的电话媒体流后端。

## 目标和边界

第一版 Demo 只验证三件事：

- 电脑可以通过 ADB 控制 Android 手机进入拨号流程。
- 当前网页可以继续作为 AI 实时语音引擎。
- 电话音频可以通过免提、外置声卡或虚拟声卡在手机和电脑之间回环。

第一版不做：

- 读取 Android 内部通话音频。
- 从 Android 系统层把 AI 音频注入电话线路。
- 自动批量外呼。
- 云通信/SIP 媒体桥。

## 准备清单

需要：

- 一台 Android 手机。
- 一根 USB 数据线，或可用的无线 ADB。
- 电脑已安装 `adb`。
- 手机开启“开发者选项”和“USB 调试”。
- 当前项目能正常启动语音测试台。
- 一个可用于测试的电话号码。
- 一个音频回环方式：手机免提、外置声卡、蓝牙音频，或虚拟声卡。

如果电脑没有 `adb`，可以安装 Android Platform Tools。macOS 上如果已经安装 Homebrew：

```bash
brew install android-platform-tools
```

安装后确认：

```bash
adb version
```

## Android 设置

1. 在手机上打开“开发者选项”。
2. 开启“USB 调试”。
3. 用 USB 连接电脑。
4. 手机弹出授权时，允许这台电脑调试。
5. 在项目目录运行：

```bash
npm run phone:check
```

如果能看到设备列表，说明 ADB 已经连上。

如果连接多台设备，后续命令加 `--device <设备ID>`：

```bash
npm run phone:check -- --device abc123
```

## 拨号和挂断

推荐先用安全的拨号器模式。它只打开拨号器并填入号码：

```bash
npm run phone:dial -- 10086
```

如果手机界面显示号码正确，再手动点击拨号按钮，或后续接 Open-AutoGLM 做 UI 点击兜底。

直接发起电话可以试：

```bash
npm run phone:call -- 10086
```

`phone:call` 使用 Android `ACTION_CALL`。它可能被系统权限、默认拨号器策略、运营商定制 ROM 或企业设备管理阻止。失败时退回 `phone:dial`。

挂断：

```bash
npm run phone:hangup
```

如果需要指定设备：

```bash
npm run phone:dial -- --device abc123 10086
npm run phone:hangup -- --device abc123
```

免提第一版建议手动打开。可以运行下面命令查看说明：

```bash
npm run phone:speaker
```

Android 没有稳定公开的 ADB 免提开关。后续如果必须自动化，可以让 Open-AutoGLM 识别通话界面并点击免提按钮，或者写设备专用 UI 脚本。

## 音频回环方式

### 方式 A：手机免提靠近电脑

最容易验证：

```text
对方声音 -> 手机扬声器 -> 电脑麦克风 -> 当前网页 -> StepFun
StepFun -> 电脑扬声器 -> 手机麦克风 -> 对方
```

优点是不用额外硬件。缺点是回声、啸叫、噪声和延迟都比较明显。

建议：

- 手机和电脑扬声器不要音量太大。
- 电脑麦克风不要正对电脑扬声器。
- 模型回复时当前项目会停麦再重开，可以减少模型听到自己声音的概率。

### 方式 B：外置声卡或音频线

更适合 Demo 展示：

```text
手机音频输出 -> 外置声卡输入 -> 浏览器麦克风输入
浏览器/电脑音频输出 -> 手机音频输入 -> 电话线路
```

注意手机接口差异很大。USB-C 耳机转接头、TRRS 线、声卡输入输出可能需要额外转换器。

### 方式 C：虚拟声卡

适合在电脑内部做更精细的路由，例如把浏览器输出送到某个虚拟输入，再接到外部设备。

这条路灵活，但配置复杂。第一版只要求项目本身兼容这种方式，不在代码里强依赖某个虚拟声卡工具。

## Demo 运行流程

1. 启动前端：

```bash
npm run dev
```

2. 打开终端输出里的地址，通常是：

```text
http://127.0.0.1:5174/
```

3. 在页面里填 StepFun API Key，选择模型和音色，点击“连接”。
4. 准备手机和电脑之间的音频回环。
5. 用 ADB 打开拨号器：

```bash
npm run phone:dial -- 10086
```

6. 电话接通后，打开手机免提或外部音频链路。
7. 在网页中点击“开始通话”。
8. 对方说话后，网页会通过本地 VAD 提交音频，模型回复会从电脑输出进入电话。
9. 结束时先在网页点击“结束通话”，再运行：

```bash
npm run phone:hangup
```

## 全自动 Demo 流程

全自动流程把三件事串起来：

- 本地启动当前网页和 StepFun Realtime 代理。
- 网页用环境变量里的 StepFun key 自动连接，AI 主动说第一句话，然后自动开始监听。
- Open-AutoGLM 用 BigModel 的 `autoglm-phone` 操作手机，搜索联系人、拨号，并在通话界面打开免提。

Key 不写入文件。运行时只放到当前命令的环境变量中：

```bash
export STEPFUN_API_KEY='你的 StepFun Realtime Key'
export BIGMODEL_API_KEY='你的 BigModel Key'
```

Open-AutoGLM 默认放在：

```text
/private/tmp/Open-AutoGLM
```

如果目录不存在，先拉取并安装依赖：

```bash
git clone --depth 1 https://github.com/zai-org/Open-AutoGLM.git /private/tmp/Open-AutoGLM
cd /private/tmp/Open-AutoGLM
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/pip install -e .
```

当前自动脚本会优先使用 Open-AutoGLM 目录下的 `.venv/bin/python`，如果不存在则退回系统 `python3`。如果你使用虚拟环境，也可以先手动激活：

```bash
cd /private/tmp/Open-AutoGLM
source .venv/bin/activate
cd /Users/jc/Desktop/yuyin
```

开始自动 Demo：

```bash
npm run phone:auto-demo
```

默认完整流程会先预热网页，再等手机侧真实通话闸门通过后触发 AI 开场：

1. 启动本地 Vite/StepFun WebSocket 代理。
2. 用 Chrome 打开 StepFun 前端并自动连接 Realtime，但 URL 会带 `startPaused=1`，所以页面只保持 ready，不会先说开场白。
3. 前端通过本地 `/api/phone-demo/status` 告诉编排脚本“frontend-ready”。
4. 调用 Open-AutoGLM 控制手机搜索联系人、拨出电话并打开免提。
5. 编排脚本用 ADB 轮询：
   - `adb shell dumpsys telephony.registry`，等待 `mCallState=2` / `CALL_STATE_OFFHOOK`。
   - `adb shell dumpsys telecom`，只看最新一通 `CallTC@...`，等待它同时出现 `SET_ACTIVE` 和 `AUDIO_ROUTE_SPEAKER`，且还没有 `SET_DISCONNECTED`。
6. 两个 ADB 条件都满足后，脚本通过本地 `/api/phone-demo/opening` 给已预热的 Chrome 页面发开始信号，页面立刻触发 AI 第一句。
7. 开场白播放结束后，页面自动进入持续监听。
8. 页面报告 `listening-started` 后，编排脚本继续轮询 ADB；当 `telephony.registry` 回到 `mCallState=0`，且最新一通 `dumpsys telecom` 记录出现 `SET_DISCONNECTED`，脚本把这次 Demo 视为成功完成，停止本地 Vite/AutoGLM 子进程并退出。

这条路径不再依赖 AutoGLM 的口头判断来触发 AI 开场。AutoGLM 的日志仍用于观察手机 UI 自动化过程，但真正的开场闸门由本机前端 ready 状态、Android 通话状态和 Android 音频路由共同决定。

如果电话在 AI 开场或前端进入监听前就被挂断，这不算成功完成，而是一次中止或失败；只有“已触发开场、已进入监听、随后电话挂断”才算完整流程结束。

最终打开的本地网页地址类似：

```text
http://127.0.0.1:5174/?demo=phone-auto&autoConnect=1&autoListen=1
```

网页行为：

1. 自动连接 StepFun Realtime。
2. 默认等待本地控制端点发来的 opening 信号，不会在页面加载后立刻说话。
3. 收到 opening 信号后，AI 主动说：“你好，我是一个 AI 语音助手，现在在做电话语音测试。请问你现在方便简单聊两句吗？”
4. 开场白播放结束后，自动打开麦克风监听。
5. 通话挂断后，编排脚本会自然收尾，不需要再按 Ctrl-C。

手机行为：

1. Open-AutoGLM 截图理解手机界面。
2. 搜索联系人“李朝阳”。
3. 拨出电话。
4. 通话接通后尝试点击免提。

如果要换联系人：

```bash
npm run phone:auto-demo -- --contact 张三
```

如果要换 AI 第一句话：

```bash
npm run phone:auto-demo -- --opening '你好，我是 AI 助手，正在做电话语音测试。'
```

如果只测试网页自动开场，不运行 AutoGLM：

```bash
npm run phone:auto-demo -- --skip-autoglm
```

默认使用 Chrome 打开网页，因为本机联调时 Chrome 的麦克风权限路径更稳定。如果要改回系统默认浏览器：

```bash
npm run phone:auto-demo -- --browser default
```

如果要临时跳过“先预热 Chrome + ADB 通话闸门”的新流程：

```bash
npm run phone:auto-demo -- --no-preheat
```

如果要保留通话结束后手动 Ctrl-C 的旧调试方式：

```bash
npm run phone:auto-demo -- --no-wait-for-hangup
```

如果要调试旧的“先打开网页、再让 AutoGLM 拨号”的顺序：

```bash
npm run phone:auto-demo -- --open-before-call
```

如果确实需要旧的“AutoGLM 成功退出后再打开网页”触发方式：

```bash
npm run phone:auto-demo -- --open-after-autoglm-exit
```

如果 Open-AutoGLM 在其他目录：

```bash
npm run phone:auto-demo -- --autoglm-dir /path/to/Open-AutoGLM
```

注意：第一次浏览器使用麦克风时，系统或浏览器可能要求手动允许权限。允许过后，后续自动监听才能顺畅工作。

## 当前测试结论

2026-05-25 的本地测试已经验证：

- AutoGLM 可以通过 ADB 打开电话、搜索联系人、拨出电话并打开免提。
- StepFun 前端可以建立 Realtime 会话，并收到 `response.audio.delta`。
- 原先自动脚本过早打开前端，AI 首句会在电话接通前播放完，随后上游可能因为空闲断开。因此脚本已经改成默认等 AutoGLM 完成手机侧通话准备后再打开前端。
- 纯前端联调里，`response.instructions` 方式没有可靠控制开场白内容，上游实际可能忽略它。现在前端改为先发送 `conversation.item.create` 用户文本提示，再发送最小 `response.create`，已验证页面能按 URL 中的 `opening` 生成对应文字和音频。测试样例收到首个音频包约 687ms，完成约 2049ms，音频字节约 149760B。
- Chrome 手动路径也已验证：先点击“连接”，再点击“开始通话”，前端会先让 AI 播放开场白，开场白结束后自动进入“录音中/通话中”。这条路径使用同一个 `conversation.item.create` + `response.create` 开场白机制，不再要求用户先开口。

还没有被这套脚本单独解决的是“浏览器音频进入手机真实通话上行”：

- 前端播放的是电脑浏览器声音。只有当电脑输出确实被手机麦克风、外置声卡、线缆、蓝牙音频链路或其他音频桥接送入手机通话时，对方才会听到 AI。
- ADB/Open-AutoGLM 负责操作手机 UI，不能把 StepFun 生成的音频直接注入蜂窝电话线路。
- 如果页面事件流里有 `response.audio.delta` 但现场听不到声音，优先检查浏览器自动播放限制、系统输出设备、音量，以及是否存在实际音频桥接。

## 故障排查

### `adb` 找不到

先安装 Android Platform Tools，并确认 `adb` 在 `PATH` 中：

```bash
brew install android-platform-tools
adb version
```

### 没有设备

运行：

```bash
adb devices -l
```

如果设备显示 `unauthorized`，看手机屏幕并允许调试授权。

### 多台设备

先查设备 ID：

```bash
npm run phone:check
```

再指定设备：

```bash
npm run phone:dial -- --device abc123 10086
```

### `phone:call` 不生效

退回：

```bash
npm run phone:dial -- 10086
```

`ACTION_CALL` 受 Android 权限和设备策略影响，不作为第一版稳定依赖。

### AI 听到自己的声音

优先调整音频链路：

- 降低电脑输出音量。
- 降低手机免提音量。
- 拉开手机扬声器和电脑麦克风的距离。
- 使用外置声卡或虚拟声卡做更干净的输入输出隔离。

### 页面显示连接异常

先确认本地 Vite/StepFun 代理还在运行：

```bash
lsof -nP -iTCP:5174 -sTCP:LISTEN
```

如果没有输出，说明 `127.0.0.1:5174` 上没有本地代理。页面虽然还开着，但点连接会超时或显示连接异常。重新启动：

```bash
export STEPFUN_API_KEY='你的 StepFun Realtime Key'
npm run dev
```

再刷新 `http://127.0.0.1:5174/?demo=phone-auto&autoConnect=1&autoListen=1`。如果本地代理在运行但仍异常，再看页面事件流里的 `proxy.error`、`upstream.close` 或握手拒绝信息，通常是 API key、模型权限、上游平台或网络问题。

### 手机直接放在电脑旁边

这是最简单的空气声桥接方式，可以用于 Demo：

```text
电脑扬声器播放 AI 声音
  -> 手机麦克风/免提收进去
  -> 电话对端听到 AI

电话对端声音从手机免提出来
  -> 电脑麦克风收进去
  -> StepFun 听到对方
```

它能跑通概念，但不稳定，主要问题是回声、延迟、环境噪声、音量过小或过大、电脑麦克风把 AI 自己的声音也送回模型。摆放建议：

- 手机开免提，手机麦克风尽量靠近电脑扬声器。
- 电脑麦克风不要正对电脑扬声器，尽量靠近手机扬声器。
- 先用较低音量测试，再逐步加大，避免啸叫和回声。
- 电脑扬声器和手机扬声器之间留一点角度，不要完全面对面。
- 安静房间里做第一次测试，确认对端能听见 AI、AI 能听见对端后再调距离。

更稳定的方式是外置声卡或有线音频耦合：让电脑输出进手机麦克风通道，同时让手机通话下行进电脑输入通道。产品化路线则应改为 SIP/云通信媒体流，不通过空气声回放。

### 浏览器拿不到麦克风

按 [voice-lab-frontend.md](./voice-lab-frontend.md) 里的麦克风权限排查：允许浏览器访问麦克风，并确认 macOS 系统设置也允许对应浏览器使用麦克风。

## 安全和合规

真实电话测试前需要明确：

- 对方是否知道正在和 AI 通话。
- 是否录音、转写或保存通话内容。
- 是否涉及自动外呼、营销、催收或敏感业务。
- AI 不确定、用户要求人工或出现异常时，如何转人工或终止通话。

第一版 Demo 只建议打给自己、团队成员或明确同意测试的人。

## 后续升级

如果这个 Demo 跑通且效果有价值，下一步建议：

1. 在网页里增加音频输入/输出设备选择。
2. 加本地 HTTP/WebSocket 控制端点，让网页按钮直接触发 ADB 拨号和挂断。
3. 接入 Open-AutoGLM 作为免提按钮、厂商拨号器差异的 UI 兜底。
4. 单独设计产品版电话媒体桥：云通信或 SIP 接入，后端桥接 StepFun Realtime。

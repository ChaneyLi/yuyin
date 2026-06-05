# Step Audio 2 Voice Lab

基于 StepFun Realtime API（step-audio-2）的实时语音对话测试平台，同时探索真实电话 AI 接入方案。

## 功能特性

- **实时语音对话**：通过浏览器麦克风与 StepFun AI 模型进行低延迟语音交流
- **本地 VAD 自动回复**：智能检测语音停顿，自动提交并获取 AI 回复，支持连续多轮对话
- **按键说话模式**：手动控制语音输入提交，适合精确测试场景
- **WebSocket 本地代理**：解决浏览器无法直接发送 `Authorization` Header 的限制，API Key 仅保存在本机内存
- **多平台上游支持**：可切换 StepFun 中文开放平台、国际平台或 Step Plan
- **电话 AI 接入探索**：包含云通信、SIP Trunk、Asterisk 等真实电话接入方案的调研与原型

## 快速开始

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

打开浏览器访问 `http://127.0.0.1:5174/`

## 使用流程

1. 在页面输入框粘贴 StepFun API Key
2. 选择模型（step-audio-2）和音色
3. 点击「连接」等待状态变为「已连接」
4. 点击麦克风按钮开始说话
5. 本地 VAD 会自动检测停顿并提交，AI 回复完成后自动进入下一轮监听

## 项目结构

```
├── src/
│   ├── App.tsx              # 主界面与实时事件处理
│   ├── main.tsx             # 应用入口
│   ├── styles.css           # 样式
│   └── lib/                 # 核心库
│       ├── audio.ts         # 音频采集、PCM16/Float32 转换、流式播放
│       ├── local-vad.ts     # 本地音量阈值与静音检测
│       ├── call-state.ts    # 连续通话状态管理
│       ├── session.ts       # Realtime API 会话事件构造
│       ├── realtime.ts      # 浏览器 WebSocket 客户端
│       ├── cloud-voice-bridge.ts    # 云通信语音桥接
│       ├── telephony-codec.ts       # 电话编解码
│       ├── twilio-media-stream.ts   # Twilio 媒体流对接
│       ├── asterisk-audiosocket.ts  # Asterisk AudioSocket 桥接
│       └── ...
├── docs/                    # 架构文档与调研笔记
│   ├── phone-ai-architecture.md     # 真实电话 AI 接入方案
│   ├── voice-lab-frontend.md        # 前端使用说明
│   ├── phone-demo.md                # Android 电话 Demo 操作指南
│   ├── cloud-voice-bridge.md        # 云语音桥接方案
│   ├── asterisk-stepfun-local-poc.md # Asterisk 本地 PoC
│   └── ...
├── scripts/                 # 辅助脚本
├── vite.config.ts           # Vite 配置（含 WebSocket 代理）
└── docker-compose.asterisk.yml  # Asterisk 容器编排

```

## 技术栈

- **前端**：React 19 + TypeScript + Vite
- **实时通信**：WebSocket（ws）
- **音频处理**：Web Audio API、PCM16 / Float32 转换
- **测试**：Vitest
- **电话桥接**：Asterisk AudioSocket、Twilio Media Stream、SIP

## 核心文档

- [前端使用说明](./docs/voice-lab-frontend.md)
- [真实电话 AI 接入方案](./docs/phone-ai-architecture.md)
- [Android 电话 Demo 操作指南](./docs/phone-demo.md)

## 相关技术

- [StepFun 实时对话开发指南](https://platform.stepfun.com/docs/zh/guides/developer/realtime)
- [StepFun Realtime API 事件参考](https://platform.stepfun.com/docs/api-reference/realtime/chat)

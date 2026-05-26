export type ConversationMode = 'push-to-talk' | 'realtime'

type BuildSessionUpdateOptions = {
  instructions: string
  mode: ConversationMode
  voice: string
}

export function buildSessionUpdate({ instructions, mode, voice }: BuildSessionUpdateOptions) {
  const session: Record<string, unknown> = {
    modalities: ['text', 'audio'],
    instructions,
    voice,
    input_audio_format: 'pcm16',
    output_audio_format: 'pcm16',
  }

  return {
    type: 'session.update',
    session,
  }
}

export function buildResponseCreate() {
  return {
    type: 'response.create',
  }
}

export function buildOpeningLineEvents(openingLine: string) {
  return [
    {
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: `请只用语音逐字复述下面这句话，不要添加任何前后缀：\n${openingLine}`,
          },
        ],
      },
    },
    buildResponseCreate(),
  ]
}

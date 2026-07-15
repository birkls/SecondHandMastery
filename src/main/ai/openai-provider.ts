import OpenAI from 'openai';
import type { AiProvider, AiRequest } from './provider';

export class OpenAiProvider implements AiProvider {
  readonly id = 'openai' as const;
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new OpenAI({ apiKey });
  }

  async generate(request: AiRequest): Promise<string> {
    const userContent: OpenAI.Chat.ChatCompletionContentPart[] = [
      ...(request.images ?? []).map(
        (img): OpenAI.Chat.ChatCompletionContentPartImage => ({
          type: 'image_url',
          image_url: { url: `data:${img.mediaType};base64,${img.data}` },
        }),
      ),
      { type: 'text', text: request.prompt },
    ];

    const response = await this.client.chat.completions.create({
      model: this.model,
      max_completion_tokens: request.maxTokens ?? 4096,
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: userContent },
      ],
    });

    return response.choices[0]?.message?.content ?? '';
  }
}

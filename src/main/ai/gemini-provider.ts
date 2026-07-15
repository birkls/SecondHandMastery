import { GoogleGenAI } from '@google/genai';
import type { AiProvider, AiRequest } from './provider';

export class GeminiProvider implements AiProvider {
  readonly id = 'gemini' as const;
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async generate(request: AiRequest): Promise<string> {
    const parts = [
      ...(request.images ?? []).map((img) => ({
        inlineData: { mimeType: img.mediaType, data: img.data },
      })),
      { text: request.prompt },
    ];

    const response = await this.client.models.generateContent({
      model: this.model,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction: request.system,
        maxOutputTokens: request.maxTokens ?? 4096,
      },
    });

    return response.text ?? '';
  }
}

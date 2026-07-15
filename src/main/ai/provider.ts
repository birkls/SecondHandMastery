import type { AiProviderId } from '@shared/settings';

export interface AiImage {
  /** Base64-enkodet billeddata (uden data:-prefix). */
  data: string;
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
}

export interface AiRequest {
  system: string;
  prompt: string;
  images?: AiImage[];
  maxTokens?: number;
}

/** Fælles kontrakt for alle AI-providers — tekst ind, tekst ud. */
export interface AiProvider {
  readonly id: AiProviderId;
  generate(request: AiRequest): Promise<string>;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super('AI er ikke konfigureret — tilføj en API-nøgle under Indstillinger');
  }
}

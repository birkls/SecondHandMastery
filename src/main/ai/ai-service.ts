import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { z } from 'zod';
import type { Listing, PlatformId } from '@shared/domain';
import { CONDITION_LABELS } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';
import type { AiListingDraft, AiPlatformOptimization, AiStatus, RewriteStyle } from '@shared/ai';
import { DEFAULT_MODELS, type AiProviderId } from '@shared/settings';
import type { SettingsService } from '../services/settings-service';
import { AiNotConfiguredError, type AiImage, type AiProvider } from './provider';
import { AnthropicProvider } from './anthropic-provider';
import { OpenAiProvider } from './openai-provider';
import { GeminiProvider } from './gemini-provider';
import { extractJson } from './json';

const conditionSchema = z.enum(['new_with_tags', 'new_without_tags', 'very_good', 'good', 'fair']);

const draftSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().min(1),
  categoryPath: z.string(),
  condition: conditionSchema,
  suggestedPriceDkk: z.number().nonnegative(),
  priceReasoning: z.string(),
  brand: z.string().nullable(),
  color: z.string().nullable(),
  size: z.string().nullable(),
  tags: z.array(z.string()).max(20),
});

const optimizationSchema = z.object({
  title: z.string().max(120).optional(),
  description: z.string().optional(),
  categoryPath: z.string().optional(),
  tags: z.array(z.string()).max(20).optional(),
  priceDkk: z.number().nonnegative().optional(),
  reasoning: z.string(),
});

const MIME_BY_EXT: Record<string, AiImage['mediaType']> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const SYSTEM_PROMPT = `Du er ekspert i at sælge brugte ting på danske markedspladser (DBA, Gul & Gratis, Vinted, Facebook Marketplace).
Du skriver fængende, troværdige og søgeoptimerede annoncer på dansk.
Du svarer ALTID med gyldig JSON uden markdown-kodeblokke eller anden tekst udenom.`;

export class AiService {
  constructor(private readonly settings: SettingsService) {}

  status(): AiStatus {
    const s = this.settings.get();
    const provider = s.ai.provider;
    if (!provider || !s.ai.hasKey[provider]) {
      return { configured: false, provider: null, model: null };
    }
    return { configured: true, provider, model: this.modelFor(provider) };
  }

  async draftFromPhotos(listing: Listing, userHints: string | null): Promise<AiListingDraft> {
    const images = this.loadImages(listing.photos.map((p) => p.filePath).slice(0, 4));
    if (images.length === 0) throw new Error('Tilføj mindst ét foto før AI kan lave et udkast');

    const prompt = `Analysér billederne af en brugt vare der skal sælges i Danmark.
${userHints ? `Sælgers stikord: ${userHints}` : ''}
${listing.title ? `Nuværende titel (kan forbedres): ${listing.title}` : ''}

Returnér JSON med præcis disse felter:
{
  "title": "kort fængende titel, maks 60 tegn, med de vigtigste søgeord",
  "description": "salgsbeskrivelse på dansk, 3-6 sætninger: hvad det er, stand, evt. mærke/mål, hvorfor køberen skal slå til",
  "categoryPath": "kategoristi som 'Tøj og mode > Herretøj > Jakker'",
  "condition": "en af: new_with_tags | new_without_tags | very_good | good | fair",
  "suggestedPriceDkk": realistisk brugtpris i hele DKK,
  "priceReasoning": "1-2 sætninger om prisniveauet",
  "brand": "mærke eller null",
  "color": "primær farve på dansk eller null",
  "size": "størrelse eller null",
  "tags": ["5-10 danske søgeord"]
}`;

    const raw = await this.provider().generate({ system: SYSTEM_PROMPT, prompt, images });
    const parsed = draftSchema.parse(extractJson(raw));
    return { ...parsed, suggestedPriceDkk: Math.round(parsed.suggestedPriceDkk) };
  }

  async optimizeForPlatform(listing: Listing, platform: PlatformId): Promise<AiPlatformOptimization> {
    const meta = PLATFORMS[platform];
    const capabilityNotes = [
      meta.supportsTags
        ? 'Platformen bruger produkt-tags — foreslå 8-15 stærke danske søgeord i "tags".'
        : 'Platformen har IKKE tags — udelad "tags"-feltet.',
      meta.supportsBrand ? 'Platformen har et brand-felt.' : '',
      meta.supportsSize ? 'Platformen har et størrelses-felt.' : '',
      platform === 'vinted' ? 'Vinted er mode-fokuseret: kort titel med mærke + type + størrelse fungerer bedst.' : '',
      platform === 'dba' ? 'DBA-købere søger konkret: titel skal indeholde mærke/model og vigtigste spec.' : '',
      platform === 'facebook' ? 'Facebook Marketplace: titlen vises afkortet i feedet — de første 40 tegn skal bære budskabet.' : '',
      platform === 'gulgratis' ? 'Gul & Gratis: bred målgruppe, klar hverdagsdansk uden jargon.' : '',
    ]
      .filter(Boolean)
      .join('\n');

    const prompt = `Optimér denne annonce til ${meta.name}.

Kanonisk annonce:
${JSON.stringify(
  {
    title: listing.title,
    description: listing.description,
    priceDkk: listing.priceDkk,
    condition: CONDITION_LABELS[listing.condition],
    brand: listing.brand,
    color: listing.color,
    size: listing.size,
    categoryPath: listing.categoryPath,
    tags: listing.tags,
  },
  null,
  2,
)}

Platform-viden:
${capabilityNotes}

Returnér JSON med KUN de felter der skal ændres ift. den kanoniske annonce (title, description, categoryPath, tags, priceDkk) plus et "reasoning"-felt der kort forklarer ændringerne. Behold samme sprog (dansk).`;

    const raw = await this.provider().generate({ system: SYSTEM_PROMPT, prompt });
    const parsed = optimizationSchema.parse(extractJson(raw));
    const { reasoning, ...overrides } = parsed;
    return { platform, overrides, reasoning };
  }

  async rewrite(
    field: 'title' | 'description',
    text: string,
    style: RewriteStyle,
    context: string | null,
  ): Promise<string> {
    const styleInstruction: Record<RewriteStyle, string> = {
      catchy: 'Gør den mere fængende og klik-venlig uden at blive useriøs.',
      trustworthy: 'Gør den mere troværdig og konkret — færre superlativer, flere fakta.',
      short: 'Gør den markant kortere, men bevar alle vigtige informationer.',
      detailed: 'Gør den mere detaljeret og informativ.',
    };
    const prompt = `Omskriv denne ${field === 'title' ? 'annonce-titel' : 'annonce-beskrivelse'}: ${styleInstruction[style]}
${context ? `Kontekst om varen: ${context}` : ''}
${field === 'title' ? 'Maks 60 tegn.' : ''}

Tekst:
"""${text}"""

Returnér JSON: { "text": "den omskrevne tekst" }`;

    const raw = await this.provider().generate({ system: SYSTEM_PROMPT, prompt });
    return z.object({ text: z.string().min(1) }).parse(extractJson(raw)).text;
  }

  async testKey(providerId: AiProviderId): Promise<{ ok: boolean; message: string }> {
    try {
      const provider = this.buildProvider(providerId);
      const raw = await provider.generate({
        system: 'Svar kun med gyldig JSON.',
        prompt: 'Returnér JSON: { "ok": true }',
        maxTokens: 100,
      });
      extractJson(raw);
      return { ok: true, message: `Nøglen virker (model: ${this.modelFor(providerId)})` };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  private provider(): AiProvider {
    const s = this.settings.get();
    const id = s.ai.provider;
    if (!id || !s.ai.hasKey[id]) throw new AiNotConfiguredError();
    return this.buildProvider(id);
  }

  private buildProvider(id: AiProviderId): AiProvider {
    const key = this.settings.getApiKey(id);
    if (!key) throw new AiNotConfiguredError();
    const model = this.modelFor(id);
    switch (id) {
      case 'anthropic':
        return new AnthropicProvider(key, model);
      case 'openai':
        return new OpenAiProvider(key, model);
      case 'gemini':
        return new GeminiProvider(key, model);
    }
  }

  private modelFor(id: AiProviderId): string {
    return this.settings.get().ai.modelByProvider[id] ?? DEFAULT_MODELS[id];
  }

  private loadImages(paths: string[]): AiImage[] {
    const images: AiImage[] = [];
    for (const path of paths) {
      const mediaType = MIME_BY_EXT[extname(path).toLowerCase()];
      if (!mediaType) continue;
      try {
        images.push({ data: readFileSync(path).toString('base64'), mediaType });
      } catch {
        // manglende fil springes over — resten kan stadig bruges
      }
    }
    return images;
  }
}

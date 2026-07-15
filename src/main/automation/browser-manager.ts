import { chromium, type BrowserContext, type Page } from 'playwright';
import { join } from 'node:path';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import type { PlatformId } from '@shared/domain';
import type { BrowserChannel } from '@shared/settings';

export interface BrowserManagerOptions {
  sessionsDir: string;
  getChannel: () => BrowserChannel;
  onLog: (level: 'info' | 'warn' | 'error', message: string) => void;
}

/**
 * Én persistent Chromium-profil pr. platform. Profilen bevarer cookies og
 * localStorage mellem kørsler, så brugeren kun logger ind én gang pr. platform.
 * Browseren kører ALTID synligt — headless er både mere ban-udsat og skjuler
 * hvad appen gør.
 */
export class BrowserManager {
  private contexts = new Map<PlatformId, BrowserContext>();
  private mutex: Promise<unknown> = Promise.resolve();

  constructor(private readonly opts: BrowserManagerOptions) {}

  /** Serialiserer automatiseringsopgaver — én browseropgave ad gangen. */
  runExclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.mutex.then(task, task);
    this.mutex = run.catch(() => undefined);
    return run;
  }

  profileDir(platform: PlatformId): string {
    return join(this.opts.sessionsDir, platform);
  }

  hasProfile(platform: PlatformId): boolean {
    return existsSync(this.profileDir(platform));
  }

  async getContext(platform: PlatformId): Promise<BrowserContext> {
    const existing = this.contexts.get(platform);
    if (existing) return existing;

    const dir = this.profileDir(platform);
    mkdirSync(dir, { recursive: true });

    const preferred = this.opts.getChannel();
    const attempts: (BrowserChannel | 'bundled')[] =
      preferred === 'chromium'
        ? ['bundled']
        : [preferred, preferred === 'msedge' ? 'chrome' : 'msedge', 'bundled'];

    let lastError: Error | null = null;
    for (const attempt of attempts) {
      try {
        const context = await chromium.launchPersistentContext(dir, {
          headless: false,
          channel: attempt === 'bundled' ? undefined : attempt,
          viewport: null,
          locale: 'da-DK',
          timezoneId: 'Europe/Copenhagen',
          // Behold OS-sandbox slået til: fjerner "--no-sandbox"-banneret og er
          // mindre bot-mistænkeligt end en usandkasset browser.
          chromiumSandbox: true,
          args: ['--start-maximized'],
          // Fjern Playwrights automations-signaler. Vi undgår
          // --disable-blink-features=AutomationControlled her, fordi det UDLØSER
          // Chromes "ikke-understøttet kommandolinjeflag"-banner; webdriver
          // skjules i stedet via init-scriptet nedenfor (ingen banner).
          ignoreDefaultArgs: ['--enable-automation', '--no-sandbox'],
        });
        context.setDefaultTimeout(15_000);
        // Skjul navigator.webdriver uden det banner-udløsende flag.
        await context.addInitScript(() => {
          Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        });
        context.on('close', () => this.contexts.delete(platform));
        this.contexts.set(platform, context);
        if (attempt !== preferred && preferred !== 'chromium') {
          this.opts.onLog('warn', `Kunne ikke starte ${preferred} — bruger ${attempt} i stedet`);
        }
        return context;
      } catch (err) {
        lastError = err as Error;
      }
    }
    throw new Error(
      `Kunne ikke starte nogen browser (prøvede: ${attempts.join(', ')}). ` +
        `Sidste fejl: ${lastError?.message ?? 'ukendt'}`,
    );
  }

  /** Aktiv side i platformens kontekst — genbruger eksisterende faner. */
  async getPage(platform: PlatformId): Promise<Page> {
    const context = await this.getContext(platform);
    const pages = context.pages();
    const page = pages.length > 0 ? pages[pages.length - 1]! : await context.newPage();
    return page;
  }

  async closeContext(platform: PlatformId): Promise<void> {
    const context = this.contexts.get(platform);
    if (context) {
      this.contexts.delete(platform);
      await context.close().catch(() => undefined);
    }
  }

  /** Logger ud: lukker konteksten og sletter profilen (cookies m.m.). */
  async destroySession(platform: PlatformId): Promise<void> {
    await this.closeContext(platform);
    rmSync(this.profileDir(platform), { recursive: true, force: true });
  }

  async closeAll(): Promise<void> {
    await Promise.all([...this.contexts.keys()].map((p) => this.closeContext(p)));
  }
}

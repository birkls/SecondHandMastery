import type { PlatformId } from '@shared/domain';
import { PLATFORM_IDS } from '@shared/domain';
import { PLATFORMS } from '@shared/platforms';
import type { SessionInfo } from '@shared/settings';
import type { PlatformAdapter } from '../adapters/types';
import type { BrowserManager } from '../automation/browser-manager';
import type { KvRepo } from '../db/kv-repo';
import type { ActivityLog } from './activity-log';
import type { EventBroadcaster } from '../ipc/broadcaster';

const LOGIN_TIMEOUT_MS = 10 * 60_000;
const kvKey = (platform: PlatformId): string => `session_${platform}`;

/**
 * Håndterer platform-logins. Princip: brugeren logger selv ind i en synlig
 * browser (inkl. 2FA/MitID); appen gemmer aldrig passwords — kun den
 * persistente browserprofil bærer sessionen.
 */
export class SessionService {
  constructor(
    private readonly browser: BrowserManager,
    private readonly adapters: Record<PlatformId, PlatformAdapter>,
    private readonly kv: KvRepo,
    private readonly log: ActivityLog,
    private readonly broadcast: EventBroadcaster,
  ) {}

  status(): SessionInfo[] {
    return PLATFORM_IDS.map((platform) => this.stored(platform));
  }

  /** Åbner synlig browser på login-siden og venter på at brugeren logger ind. */
  async login(platform: PlatformId): Promise<SessionInfo> {
    const adapter = this.adapters[platform];
    const meta = PLATFORMS[platform];
    this.save({ ...this.stored(platform), state: 'checking' });

    return this.browser.runExclusive(async () => {
      const page = await this.browser.getPage(platform);
      await page.bringToFront().catch(() => undefined);

      // Er sessionen allerede logget ind (fra en tidligere gang)? Så er vi færdige.
      if (await adapter.isLoggedIn(page).catch(() => false)) {
        return this.markLoggedIn(platform, await adapter.readAccountLabel(page).catch(() => null));
      }

      // Åbn platformens login-flow. Adapteren kan åbne en modal; ellers
      // navigerer vi til login-URL'en.
      this.log.info(
        platform,
        `Log ind i browservinduet${meta.requiresMitId ? ' (MitID kan være påkrævet — det klarer du én gang)' : ''}. Din session gemmes, så du slipper for at logge ind igen næste gang.`,
      );
      if (adapter.openLogin) {
        await adapter.openLogin(page).catch(() => undefined);
      } else {
        await page.goto(meta.loginUrl, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
      }
      await page.bringToFront().catch(() => undefined);

      const deadline = Date.now() + LOGIN_TIMEOUT_MS;
      while (Date.now() < deadline) {
        if (page.isClosed()) break;
        if (await adapter.isLoggedIn(page).catch(() => false)) {
          return this.markLoggedIn(platform, await adapter.readAccountLabel(page).catch(() => null));
        }
        await page.waitForTimeout(3000).catch(() => undefined);
      }

      const info: SessionInfo = {
        platform,
        state: 'logged_out',
        accountLabel: null,
        lastCheckedAt: new Date().toISOString(),
      };
      this.save(info);
      this.log.warn(platform, 'Login blev ikke fuldført (vinduet blev lukket eller tidsfristen udløb)');
      return info;
    });
  }

  private markLoggedIn(platform: PlatformId, label: string | null): SessionInfo {
    const info: SessionInfo = {
      platform,
      state: 'logged_in',
      accountLabel: label,
      lastCheckedAt: new Date().toISOString(),
    };
    this.save(info);
    this.log.info(platform, `Logget ind${label ? ` som ${label}` : ''}`);
    return info;
  }

  async check(platform: PlatformId): Promise<SessionInfo> {
    if (!this.browser.hasProfile(platform)) {
      const info: SessionInfo = {
        platform,
        state: 'logged_out',
        accountLabel: null,
        lastCheckedAt: new Date().toISOString(),
      };
      this.save(info);
      return info;
    }
    return this.browser.runExclusive(async () => {
      const page = await this.browser.getPage(platform);
      const loggedIn = await this.adapters[platform].isLoggedIn(page).catch(() => false);
      const label = loggedIn
        ? await this.adapters[platform].readAccountLabel(page).catch(() => null)
        : null;
      const info: SessionInfo = {
        platform,
        state: loggedIn ? 'logged_in' : 'logged_out',
        accountLabel: label ?? (loggedIn ? this.stored(platform).accountLabel : null),
        lastCheckedAt: new Date().toISOString(),
      };
      this.save(info);
      await this.browser.closeContext(platform);
      return info;
    });
  }

  async logout(platform: PlatformId): Promise<SessionInfo> {
    await this.browser.destroySession(platform);
    const info: SessionInfo = {
      platform,
      state: 'logged_out',
      accountLabel: null,
      lastCheckedAt: new Date().toISOString(),
    };
    this.save(info);
    this.log.info(platform, 'Loggede ud og slettede browserprofilen');
    return info;
  }

  private stored(platform: PlatformId): SessionInfo {
    const raw = this.kv.get(kvKey(platform));
    if (raw) {
      try {
        return JSON.parse(raw) as SessionInfo;
      } catch {
        // falder igennem til default
      }
    }
    return {
      platform,
      state: this.browser.hasProfile(platform) ? 'unknown' : 'logged_out',
      accountLabel: null,
      lastCheckedAt: null,
    };
  }

  private save(info: SessionInfo): void {
    this.kv.set(kvKey(info.platform), JSON.stringify(info));
    this.broadcast('evt:sessions-changed', this.status());
  }
}

import { app } from 'electron';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from './db/database';
import { ListingsRepo } from './db/listings-repo';
import { ActivityRepo } from './db/activity-repo';
import { KvRepo } from './db/kv-repo';
import { SettingsService } from './services/settings-service';
import { ActivityLog } from './services/activity-log';
import { ListingService } from './services/listing-service';
import { SessionService } from './services/session-service';
import { PublishService } from './services/publish-service';
import { StatsService } from './services/stats-service';
import { DashboardService } from './services/dashboard-service';
import { AiService } from './ai/ai-service';
import { BrowserManager } from './automation/browser-manager';
import { createAdapterRegistry } from './adapters/registry';
import { broadcast } from './ipc/broadcaster';

/** Samlet, dependency-injiceret app-kontekst. Bygges én gang ved opstart. */
export interface AppContext {
  db: DatabaseSync;
  browser: BrowserManager;
  settings: SettingsService;
  activity: ActivityLog;
  listings: ListingService;
  sessions: SessionService;
  publish: PublishService;
  stats: StatsService;
  dashboard: DashboardService;
  ai: AiService;
  dispose: () => Promise<void>;
}

export function createAppContext(): AppContext {
  const userData = app.getPath('userData');
  const db = openDatabase(join(userData, 'data', 'secondhand.db'));
  const photosDir = join(userData, 'photos');
  const sessionsDir = join(userData, 'sessions');

  const listingsRepo = new ListingsRepo(db);
  const activityRepo = new ActivityRepo(db);
  const kvRepo = new KvRepo(db);

  const settings = new SettingsService(kvRepo);
  const activity = new ActivityLog(activityRepo, broadcast);

  const browser = new BrowserManager({
    sessionsDir,
    getChannel: () => settings.get().automation.browserChannel,
    onLog: (level, message) => activity[level]('browser', message),
  });

  const adapters = createAdapterRegistry();

  const listings = new ListingService(listingsRepo, photosDir, activity, broadcast);
  const sessions = new SessionService(browser, adapters, kvRepo, activity, broadcast);
  const publish = new PublishService(listingsRepo, adapters, browser, settings, activity, broadcast);
  const stats = new StatsService(listingsRepo, adapters, browser, settings, activity, broadcast);
  const dashboard = new DashboardService(listingsRepo);
  const ai = new AiService(settings);

  activityRepo.prune();
  stats.reschedule();

  return {
    db,
    browser,
    settings,
    activity,
    listings,
    sessions,
    publish,
    stats,
    dashboard,
    ai,
    async dispose() {
      stats.stop();
      await browser.closeAll();
      db.close();
    },
  };
}

import { dialog, ipcMain, shell, BrowserWindow, app } from 'electron';
import type { IpcChannel, IpcSchema } from '@shared/ipc';
import type { AppContext } from '../context';

type HandlerMap = {
  [C in IpcChannel]: (...args: IpcSchema[C]['args']) => IpcSchema[C]['result'] | Promise<IpcSchema[C]['result']>;
};

/**
 * Ét sted der binder alle IPC-kanaler til services. Typesikkert mod
 * IpcSchema: mangler en kanal, eller har forkert signatur, fejler build.
 */
export function registerIpcHandlers(ctx: AppContext): void {
  const { listings, publish, sessions, stats, dashboard, ai, settings, activity } = ctx;

  const handlers: HandlerMap = {
    'listings:list': () => listings.list(),
    'listings:get': (id) => listings.get(id),
    'listings:create': (input) => listings.create(input),
    'listings:update': (id, input) => listings.update(id, input),
    'listings:delete': (id) => listings.remove(id),
    'listings:markSold': (id, soldOn) => listings.markSold(id, soldOn),
    'listings:archive': (id) => listings.archive(id),
    'listings:addPhotos': async (id) => {
      const result = await dialog.showOpenDialog({
        title: 'Vælg fotos',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Billeder', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }],
      });
      if (result.canceled || result.filePaths.length === 0) return listings.get(id)!;
      return listings.importPhotos(id, result.filePaths);
    },
    'listings:removePhoto': (id, photoId) => listings.removePhoto(id, photoId),
    'listings:reorderPhotos': (id, order) => listings.reorderPhotos(id, order),
    'listings:setOverrides': (id, platform, overrides) => listings.setOverrides(id, platform, overrides),

    'posts:publish': (req) => publish.publish(req),
    'posts:delist': (listingId, platform) => publish.delist(listingId, platform),
    'posts:bump': (listingId, platform) => publish.bump(listingId, platform),
    'posts:markPostedManually': (listingId, platform, url) =>
      publish.markPostedManually(listingId, platform, url),
    'posts:refreshStats': (platform) => stats.refresh(platform),

    'sessions:status': () => sessions.status(),
    'sessions:login': (platform) => sessions.login(platform),
    'sessions:logout': (platform) => sessions.logout(platform),
    'sessions:check': (platform) => sessions.check(platform),

    'ai:status': () => ai.status(),
    'ai:draftFromPhotos': (listingId, hints) => {
      const data = listings.get(listingId);
      if (!data) throw new Error('Listing findes ikke');
      return ai.draftFromPhotos(data.listing, hints);
    },
    'ai:optimizeForPlatform': (listingId, platform) => {
      const data = listings.get(listingId);
      if (!data) throw new Error('Listing findes ikke');
      return ai.optimizeForPlatform(data.listing, platform);
    },
    'ai:rewrite': (field, text, style, context) => ai.rewrite(field, text, style, context),
    'ai:testKey': (provider) => ai.testKey(provider),

    'settings:get': () => settings.get(),
    'settings:update': (patch) => {
      const next = settings.update(patch);
      if (patch.automation) stats.reschedule();
      return next;
    },
    'settings:setApiKey': (provider, key) => settings.setApiKey(provider, key),
    'settings:clearApiKey': (provider) => settings.clearApiKey(provider),

    'dashboard:summary': () => dashboard.summary(),
    'activity:recent': (limit) => activity.recent(limit),

    'app:openExternal': async (url) => {
      await shell.openExternal(url);
    },
    'app:version': () => app.getVersion(),
  };

  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_event, ...args) =>
      (handler as (...a: unknown[]) => unknown)(...args),
    );
  }
}

export function unregisterIpcHandlers(): void {
  BrowserWindow.getAllWindows().forEach((w) => w.removeAllListeners());
}

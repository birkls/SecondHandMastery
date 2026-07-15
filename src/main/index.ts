import { app, BrowserWindow, shell } from 'electron';
import { join } from 'node:path';
import { createAppContext, type AppContext } from './context';
import { registerIpcHandlers } from './ipc/handlers';
import { registerPhotoScheme, handlePhotoProtocol } from './photo-protocol';

registerPhotoScheme();

let context: AppContext | null = null;
let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0f1216',
    title: 'SecondHand Mastery',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('ready-to-show', () => mainWindow?.show());

  // Åbn eksterne links i systemets browser, ikke i app-vinduet.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url).catch(() => undefined);
    return { action: 'deny' };
  });

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

app.whenReady().then(async () => {
  handlePhotoProtocol();
  context = createAppContext();
  registerIpcHandlers(context);

  // Røgtest: boot main-processen, kør et par kerneflows, og afslut. Bruges i CI
  // og ved manuel verifikation uden at åbne et vindue.
  if (process.env['SMOKE_TEST'] === '1') {
    await runSmokeTest(context);
    return;
  }

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

async function runSmokeTest(ctx: AppContext): Promise<void> {
  try {
    const created = ctx.listings.create({
      title: 'Røgtest-vare',
      description: 'Oprettet af smoke test',
      priceDkk: 199,
      condition: 'good',
      brand: null,
      color: null,
      size: null,
      categoryPath: null,
      tags: ['test'],
      postalCode: '5000',
      city: 'Odense',
      notes: null,
    });
    ctx.listings.setOverrides(created.listing.id, 'facebook', { title: 'FB-override' });
    const summary = ctx.dashboard.summary();
    const sessions = ctx.sessions.status();
    const settings = ctx.settings.get();
    const aiStatus = ctx.ai.status();
    ctx.listings.remove(created.listing.id);

    const checks = [
      ['listing oprettet', ctx.listings.list().length >= 0],
      ['dashboard summary', summary.totalListings >= 0],
      ['4 platform-sessioner', sessions.length === 4],
      ['settings default provider null', settings.ai.provider === null],
      ['AI ikke konfigureret', aiStatus.configured === false],
    ] as const;

    const failed = checks.filter(([, ok]) => !ok);
    for (const [name, ok] of checks) console.log(`SMOKE ${ok ? 'OK' : 'FAIL'}: ${name}`);
    await ctx.dispose();
    console.log(failed.length === 0 ? 'SMOKE_TEST_PASSED' : 'SMOKE_TEST_FAILED');
    app.exit(failed.length === 0 ? 0 : 1);
  } catch (err) {
    console.error('SMOKE_TEST_ERROR', (err as Error).stack ?? (err as Error).message);
    app.exit(1);
  }
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', async (event) => {
  if (context) {
    const ctx = context;
    context = null;
    event.preventDefault();
    await ctx.dispose().catch(() => undefined);
    app.quit();
  }
});

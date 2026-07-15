# CLAUDE.md

Vejledning til Claude Code (og andre agenter) der arbejder i dette repo.

## Hvad appen er

Windows-desktopapp (Electron) der crosslister brugtsalgs-annoncer til **Gul & Gratis, Vinted, DBA og Facebook Marketplace** ved at automatisere platformenes web-UI via Playwright i en synlig, indlogget browser. Der findes ingen offentlige API'er til at oprette annoncer — UI-automatisering er den eneste vej. UI og annoncetekster er på **dansk**; kode og kommentarer er på dansk/engelsk blandet (følg nabofilen).

## Arkitektur

Tre-lags-model, som ALT er bygget op om:

```
Kanonisk domænemodel (src/shared/domain.ts)
        │  resolveEffectivePost() flader overrides ud
        ▼
Adapter-lag pr. platform (src/main/adapters/*)   ← eneste sted platform-viden bor
        │  fælles PlatformAdapter-interface
        ▼
Playwright-motor (src/main/automation/*)          ← synlig, persistent profil pr. platform
```

- **`src/shared/`** — delt mellem main og renderer: domænemodel, IPC-kontrakt (`ipc.ts`), platform-metadata (`platforms.ts`), settings, AI-typer. Ingen Node/Electron-imports her.
- **`src/main/`** — al forretningslogik. Services i `services/`, DB-repos i `db/`, adaptere i `adapters/`, AI-providers i `ai/`. Wiring sker i `context.ts` (DI-container) og `ipc/handlers.ts`.
- **`src/preload/`** — typed contextBridge-bro (`window.api`). Renderer har INGEN direkte Node-adgang.
- **`src/renderer/`** — React + Zustand. Sider i `pages/`, delt UI i `components/`, state i `store.ts`.

## Nøgleprincipper (bryd dem ikke)

1. **IPC er typet fra én kilde.** `IpcSchema` i `src/shared/ipc.ts` er sandheden. Tilføjer du en kanal: opdatér skemaet → tilføj handler i `handlers.ts` (typefejl hvis du glemmer) → kald via `window.api.invoke(...)`.
2. **Platform-viden kun i adaptere.** URL'er, selektorer, feltmapping må KUN bo i `src/main/adapters/`. Selektorer beskrives som prioriterede lister via `firstVisible`/`requireVisible` for robusthed.
3. **Aldrig gemte passwords.** Login sker manuelt i synlig browser (`SessionService.login`). Kun den persistente Playwright-profil bevares. API-nøgler krypteres via `safeStorage` og forlader aldrig main.
4. **Semi-auto som default; Facebook auto-publicerer aldrig.** `PublishService` respekterer `modeByPlatform`; DBA falder tilbage til semi-auto hvis et betalingstrin opdages.
5. **Browseren er synlig og serialiseret.** `BrowserManager.runExclusive` kører én browseropgave ad gangen. Aldrig headless.

## Database

Bruger `node:sqlite` (Nodes indbyggede driver) — **ikke** better-sqlite3. Ingen native moduler, ingen rebuild. Migrationer i `src/main/db/migrations.ts` (append-only, versioneret). Repos er tynde og synkrone.

## Verifikation

```bash
npm run typecheck   # tsc for node + web projekterne
npm test            # vitest — kernelogik (repos, dashboard, merge, json, adapter-helpers)
npm run build       # electron-vite build
npm run smoke       # booter rigtig Electron-main + kører kerneflows, exit 0/1
```

Smoke-testen (`SMOKE_TEST=1` gate i `index.ts`) er den hurtigste ægte end-to-end-verifikation af main-processen uden GUI. Kør den efter ændringer i main/services/db.

## Faldgruber

- **`ELECTRON_RUN_AS_NODE=1`** i miljøet får `require('electron')` til at returnere en streng i stedet for API'et. Unset den før du kører Electron rigtigt (smoke/GUI). Den bruges bevidst KUN til `node:sqlite`-probes.
- **TypeScript 7:** `baseUrl` er fjernet — brug relative `paths` (`./src/...`).
- **Fotos i renderer:** indlæses via `shmphoto://`-protokollen (se `photo-protocol.ts`), ikke `file://`. CSP tillader kun `shmphoto:`.
- **Adapter-selektorer er ukalibrerede** mod live sites indtil første rigtige kørsel — forvent at skulle finjustere dem pr. platform.

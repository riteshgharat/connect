<p align="center">
  <img src="public/icon.svg" alt="Connect logo" width="84" height="84" />
</p>

<h1 align="center">Connect</h1>

<p align="center">
  <strong>Zero-signup, offline-first peer-to-peer event networking PWA.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.2.0-1D4ED8?style=flat-square" alt="Version 0.2.0" />
  <img src="https://img.shields.io/badge/PWA-offline--first-059669?style=flat-square" alt="Offline-first PWA" />
  <img src="https://img.shields.io/badge/tests-45%20passing-059669?style=flat-square" alt="45 tests passing" />
</p>

Connect lets you carry a hanging, die-cut profile card on your phone, exchange contact passes face-to-face over QR codes or Android Web NFC (Beta), import calendar invites (`.ics`), prevent duplicate events across devices, and explore everyone you met in a draggable, collision-free connection graph  with all data stored locally in IndexedDB.

## Screenshots

| Pass Card (QR + NFC Beta) | Connections Vault | Connection Graph | Events Timeline |
| :---: | :---: | :---: | :---: |
| ![Connect Pass Card](docs/screenshots/01-pass-card.png) | ![Connections Vault](docs/screenshots/02-connections-vault.png) | ![Connection Graph](docs/screenshots/03-network-graph.png) | ![Events Timeline](docs/screenshots/04-events-timeline.png) |

| Event Wrapped | Animated NFC · Beta Sheet | Customize & Themes |
| :---: | :---: | :---: |
| ![Event Wrapped](docs/screenshots/05-event-wrapped.png) | ![NFC Beta Tap Sheet](docs/screenshots/06-nfc-tap-sheet.png) | ![Customize Drawer](docs/screenshots/07-customize-theme.png) |

## Key Features

- **Unified QR & Animated Web NFC (Beta):** Both QR codes and Android Chrome Web NFC share the exact same compact `#drop=` URL containing a deterministic event hash (`e-xxxxxxxxxx`, dual FNV-1a base36). On supported Android devices, the animated **NFC · Beta** bottom sheet (`NfcTapSheet.tsx`) provides dedicated **`↑ Send`** (`ndef.write`) and **`↓ Receive`** (`ndef.scan`) buttons with live progress feedback (`Hold to send…` / `Waiting for tap…`), repeat-meeting history preservation, clean `AbortController` teardown (including on invalid tags), and a one-tap QR fallback.
- **High-Resolution 1:1 QR Scanner:** Requests up to `1920×1920` rear camera with graceful fallbacks, continuous autofocus/exposure/white balance, torch toggle, and a strict container-query **1:1 square** viewfinder that never clips the upload button. Decodes using hardware `BarcodeDetector` interleaved with multi-pass `jsQR` (`inversionAttempts: 'attemptBoth'`) for dense or inverted QR codes.
- **Instant Return QR, Same-Tab Invites & Fresh Handshakes:** Scanning someone's QR vibrates briefly, queues them locally as pending, and shows your Return QR immediately. Handles both cold `#drop=` launches and same-tab `hashchange` updates, rotates `handshakeId` after each session, and keeps the screen awake with Screen Wake Lock.
- **Events, `.ics` Import & Direct Connections:** Works with any event URL (not Luma-only), supports start/end date-times, parses RFC 5545 `.ics` files (including `TZID`, folded lines, and all-day events), and registers PWA `file_handlers` + Android `share_target` so `.ics` invites open straight in Connect. People met without an active event land in the **Direct Connection** bucket with one-tap **Move** / **Move all** actions and repeat-meeting history (`meetings[]`).
- **Smart Event Deduplication & Merging:** Matches incoming events by exact ID, deterministic `eventHash`, `externalIds` alias, local-time `canonicalKey`, and fuzzy title similarity. Shows a one-tap **Merge** banner + modal to fold near-duplicates inside a Dexie transaction without losing metadata or connections.
- **Draggable, Collision-Free Connection Graph:** Drag any **person (leaf)** node solo, or drag an **event (core)** node to move it together with its directly connected people (`Cluster` / `Solo` toggle on the inspector). Automatic collision prevention pushes neighbors cleanly out of the way (including perpendicular escape from collinear squeezes), draws solid **event-to-person** links only, persists positions in IndexedDB `appState`, and offers a top-right **Reset layout** pill.
- **Offline-First Storage & Schema Migrations:** Migrated UI prefs, pending drops, and layout state into IndexedDB `appState` under a versioned Dexie **v7** schema with pre-upgrade snapshots and non-destructive forward migrations (`src/db/migrations.ts`). Precache includes core shell + landing art + `bg-01-ink-landscape.webp`, while `bg-02`..`bg-07` `.webp` textures warm lazily via `CacheFirst` runtime caching.
- **Background Update Checks & OS Notifications:** Combines Workbox precaching with `public/bg-sw.js` (`sync`, `periodicsync`, `notificationclick`) and active-session `30s` polling (`usePwaUpdate.ts`) with `/?action=update` deep linking and OS notifications. *(Note: because Connect has no backend push server, true Web Push when the app is completely killed requires a VAPID/FCM server; `periodicsync` is OS-throttled on Android Chrome and unsupported on iOS Safari.)*
- **Slow-Motion Lanyard Pass & Adaptive Glass UI:** Spring-damper pendulum physics tuned for 60/90/120 Hz, transparent die-cut punch slot, 7 curated `.webp` backgrounds (`bg-01-ink-landscape.webp` .. `bg-07-ascii-glow.webp`) plus custom uploads, auto-adapting palette tokens (`>= 4.5:1` contrast), Liquid Glass chrome, and an engaging invite toast when newcomers scan your QR.
- **Theme-Aware Event Wrapped & Safe Backups:** Generates Event Wrapped recaps with mutual counts, case-insensitive top skills, and PNG/vCard exports, plus versioned JSON export/restore (`zod` + URL sanitization) with safe cleanup.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4
- **Storage & Validation:** Dexie (IndexedDB, v7 schema + `appState`), Zod, LZ-String
- **QR, Graph & Icons:** `qrcode`, `jsqr`, `d3-force`, `lucide-react`
- **PWA:** `vite-plugin-pwa` (Workbox `generateSW`, `importScripts: ['share-target-sw.js', 'bg-sw.js']`, `clientsClaim`, `file_handlers`, `share_target`)
- **Tests:** Node built-in test runner (`node --test`) running TypeScript tests directly

## Getting Started

```bash
npm install
npm run dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite dev server (no service worker in dev mode) |
| `npm run dev:host` | Expose dev server on your local network (port `5173`) |
| `npm run typecheck` | Run TypeScript checking (`tsc --noEmit`) |
| `npm test` | Run unit tests (`node --test tests/core.test.ts`) |
| `npm run build` | Type-check and build production PWA into `dist/` |
| `npm run preview:host` | Serve built `dist/` on local network (port `5173`, real SW & offline) |
| `npm run test:android` | Forward port `5173` via `adb reverse` and serve preview for USB-connected Android testing |

> **Deployment note:** `public/_headers` (Cloudflare Pages / Netlify) and `vercel.json` (Vercel) are included so `/sw.js`, `/bg-sw.js`, `/share-target-sw.js`, and `/version.json` are always served with `Cache-Control: no-cache, no-store, must-revalidate`.

## Project Structure

```text
public/
  bg-sw.js                    # Background sync, periodicSync, SW update & event-wrap alerts
  share-target-sw.js          # Android share_target handler for incoming .ics files
  backgrounds/                # bg-01-ink-landscape.webp .. bg-07-ascii-glow.webp
  landing/                    # Desktop/mobile landing illustrations
docs/
  screenshots/                # Clean mobile screenshots for README
src/
  App.tsx                     # Startup, hashchange/#drop= handler, .ics launches, modals & tabs
  db/
    database.ts               # Dexie v7 schema, appState helpers & lifecycle sync
    migrations.ts             # Idempotent migrations, pre-upgrade snapshots & versioned backups
  lib/
    eventMatch.ts             # Deterministic eventHash, canonical keys, fuzzy match & merge helpers
    eventActions.ts           # Transactional DB helpers for event sync, merge, assign & .ics import
    eventWrap.ts              # Mutual-only Event Wrapped summaries & lifecycle boundary math
    graphLayout.ts            # Cluster drag selection, collision resolution & position persistence
    ics.ts                    # RFC 5545 .ics parser (TZID, folded lines, DURATION, all-day)
    offlineCache.ts           # Optional .webp background prefetcher & runtime cache reset
    notifications.ts          # In-app notification deduplication & OS showNotification helper
    usePwaUpdate.ts           # 30s active polling, sync/periodicSync registration & SKIP_WAITING
    deviceCapabilities.ts     # One-time Notification, Camera & Android Web NFC feature probe
    themePalette.ts           # Image palette extraction with readable accent contrast
    validation.ts             # Zod drop/backup schemas, compact QR encoding, vCard & masking
    tempProfile.ts            # Pre-commit temp profile & pending drop persistence
    prefs.ts                  # Background presets, theme tokens & IndexedDB-backed prefs
    usePendulumPhysics.ts     # Slow-motion spring-damper badge physics
    useWakeLock.ts            # Screen Wake Lock with visibilitychange re-acquire
    haptics.ts                # Safe navigator.vibrate helpers
  components/
    FieldTicketPass.tsx       # Die-cut hanging pass card, unified QR & Tap NFC Beta action
    NfcTapSheet.tsx           # Animated Send/Receive NFC sheet (Beta)
    QrScannerModal.tsx        # High-res 1:1 camera scanner & multi-pass image upload
    MutualDropSheet.tsx       # Instant Return QR, event matcher & mutual unlock flow
    NetworkGraphView.tsx      # Draggable, collision-free d3-force graph with saved layout
    EventsTimelineView.tsx    # Events list, Direct Connection bucket, duplicate merge & .ics
    AddEventModal.tsx         # Create event with start/end time, event URL & .ics import
    EventCardEditorModal.tsx  # Per-event card customization & .ics import
    EventWrappedView.tsx      # Theme-aware Event Wrapped recap & PNG/vCard export
    ConnectionsView.tsx       # Searchable mutual/pending connections vault
    ConnectionProfileModal.tsx# Full profile modal with links, move event, .vcf & remove
    CustomizeDrawer.tsx       # Backgrounds, theme, Liquid Glass, profile & JSON backup/reset
    NotificationsDrawer.tsx   # Read/unread alerts, update action & permission prompt
    DesktopMobileShell.tsx    # Responsive landing page, invite toast & QR handoff card
    TopNavbar.tsx             # Header, Update button, Notifications & Customize triggers
    ui/                       # ExpandableSheet, ConfirmDialog, TicketButton, XIcon
tests/
  core.test.ts                # 45 unit tests (16 suites) incl. graphLayout, ics, themePalette & bg-sw.js
```

## Git Branching Strategy

- **`main`** Stable baseline PWA.
- **`dev`** Clean integration branch (production code, offline/bg-sw, 1:1 QR scanner, draggable graph, NFC Beta sheet, audit fixes, docs & screenshots  **no** test demo UI files).
- **`test/live-demo-ui`** Local-only testing branch adding `TestDemoPanel.tsx` and `mockData.ts` (demo profiles, scenarios, NFC preview controls).
- **`feat/audio-transfer-alpha`** Isolated experimental branch for lazy-loaded `ggwave` data-over-sound transfer.

## Privacy & Security Notes

- Zero accounts and zero server storage of personal profile, events, or connections.
- All scanned `#drop=` payloads, `.ics` URLs, and imported JSON backups are validated with `zod` and URL-sanitized to block `javascript:` / `data:` schemes.
- `.vcf` contact exports strip `\r`/`\n` from every field to prevent vCard injection.
- Because offline P2P QR/NFC swaps carry the sender's payload inside the link without a central server, the mutual-unlock preview gate is a client-side UX layer rather than cryptographic secrecy.

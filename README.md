# Connect

**Zero-signup, offline-first peer-to-peer event networking PWA.**

Connect lets you carry a hanging, die-cut profile card on your phone, trade contact passes face-to-face over QR codes or Android Web NFC, prevent duplicate events across devices, and explore everyone you met in a pinch-zoom mindmap — with all data staying locally on your device in IndexedDB.

## Key Features

- **Mutual QR & Conditional Web NFC:** Share passes over compressed `#drop=` QR links or Android Chrome Web NFC. NFC buttons are detected once during startup (requiring HTTPS or `localhost`) and stay hidden on unsupported devices.
- **Instant Return QR & Hardware Polish:** Scanning someone’s QR triggers a subtle `[50]` ms vibration (ignored cleanly on iOS), auto-queues their contact locally as pending, and immediately displays your Return QR so they can scan back without extra taps. Screen Wake Lock keeps QR and NFC screens awake and re-acquires on tab return (`visibilitychange`).
- **Smart Event Deduplication & Merging:** Matches incoming events by exact ID, `externalIds` alias, local-time `canonicalKey` (or Luma URL), and fuzzy title similarity (catches typos like *Claude Code* vs *Cloud Code*). Auto-queueing never poisons an unrelated event’s aliases, and a one-tap **Merge** banner + modal folds existing duplicates cleanly in a Dexie transaction.
- **Slow-Motion Lanyard Pass & Adaptive Glass UI:** Weighted spring-damper pendulum physics tuned for 60/90/120 Hz screens, transparent die-cut punch slot with unique SVG `<defs>` IDs, 11 curated backgrounds plus custom WebP uploads, auto-adapting palette tokens, and Liquid Glass frosted styling (SVG refraction scoped to edge bars for smoother mobile GPU performance).
- **Full Profile Modal & Custom Confirmations:** Tapping **Open** on any mutual node in the Mindmap (or any mutual row in Connections/Events) opens a dedicated profile modal with validated links, follow-up toggle, `.vcf` contact export, and removal guarded by custom themed confirmation popups for both people and events.
- **Searchable Connections Vault & Pinch-Zoom Mindmap:** Filter all, mutual, or pending connections across names, events, notes, and tags. The `d3-force` Mindmap uses an indexed skill map with collapsible Filters, Sort, Search, and List drawer.
- **Theme-Aware Event Wrapped & Safe Backups:** Export a 9:16 Event Wrapped PNG styled to your active theme palette (with safe filenames), export/restore validated JSON backups (`zod` + URL sanitization), and get deterministic offline lifecycle notifications.
- **Mobile-First Landing Experience:** Desktop and tablet viewports show a live hanging QR launch card to open Connect on your phone; Android and mobile viewports launch straight into the installable PWA.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4
- **Storage & Validation:** Dexie (IndexedDB, v3 schema), Zod, LZ-String
- **QR, Graph & Icons:** `qrcode`, `jsqr`, `d3-force`, `lucide-react`
- **PWA:** `vite-plugin-pwa` (Workbox precache of core shell + on-demand `CacheFirst` runtime caching for optional `.webp` backgrounds)
- **Tests:** Node built-in test runner (`node --test`) running TypeScript tests directly

## Getting Started

```bash
npm install
npm run dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite dev server |
| `npm run dev:host` | Expose dev server on your local network (port `5173`) |
| `npm run typecheck` | Run TypeScript checking (`tsc --noEmit`) |
| `npm test` | Run unit tests (`node --test tests/core.test.ts`) |
| `npm run build` | Type-check and build production PWA into `dist/` |
| `npm run preview:host` | Serve built `dist/` on local network (port `5173`) |
| `npm run test:android` | Forward port `5173` via `adb reverse` and serve preview for USB-connected Android testing |

> **HTTPS note:** Web NFC, Camera, Microphone, and Screen Wake Lock require HTTPS on real phones (or `localhost` via `adb reverse`).

## Project Structure

```text
src/
  App.tsx                     # Startup NFC check, smart event sync/merge, routing & modals
  db/database.ts              # Dexie v3 schema (profile, events, connections, notifications, customBackgrounds)
  lib/
    eventMatch.ts             # Canonical keys, local date buckets, fuzzy matching & pure merge helper
    validation.ts             # Zod drop/backup schemas, URL/social normalization, vCard escaping & masking
    usePendulumPhysics.ts     # Slow-motion spring-damper badge physics (DOM-ref rAF loop)
    useCardTilt.ts            # Smoothed pointer/orientation tilt
    useTagChips.ts            # Shared tag-chip input hook & deduplication helper
    useWakeLock.ts            # Screen Wake Lock with visibilitychange re-acquire
    haptics.ts                # Safe navigator.vibrate helpers
    prefs.ts                  # Curated palettes, v1->v2 migration & safe localStorage persistence
    usePwaInstall.ts          # Android install prompt hook
    usePwaUpdate.ts           # Service worker update notice & cleanup
  components/
    DesktopMobileShell.tsx    # Responsive landing page with hanging QR handoff card
    FieldTicketPass.tsx       # Die-cut hanging pass card & QR/NFC actions
    MutualDropSheet.tsx       # Instant Return QR, event matcher & mutual unlock flow
    ConnectionProfileModal.tsx# Full profile modal with links, follow-up, .vcf & remove
    ConnectionsView.tsx       # Searchable connections vault
    EventsTimelineView.tsx    # Events list, duplicate banner, merge & confirm dialogs
    EventWrappedView.tsx      # Theme-aware 9:16 Event Wrapped PNG & contact export
    NetworkGraphView.tsx      # Lazy-loaded d3-force pinch-zoom mindmap
    QrScannerModal.tsx        # Lazy-loaded draggable camera scanner & QR image upload
    CustomizeDrawer.tsx       # Backgrounds, theme, Liquid Glass, profile editor & JSON backup
    ui/ConfirmDialog.tsx      # Custom Paper/Obsidian confirmation dialog
tests/
  core.test.ts                # 22 unit tests for security, matching, merging, validation & vCard
```

## Git Branching Strategy

- **`main`** — Stable baseline PWA (NFC + QR).
- **`dev`** — Active integration & real-device testing branch (Wake Lock, haptics, instant Return QR, event deduplication/merging, profile modal, custom confirmations, Liquid Glass & audit fixes).
- **`feat/audio-transfer-alpha`** — Isolated experimental branch for lazy-loaded `ggwave` data-over-sound transfer behind the **Labs / Beta** toggle (`?beta=true`), keeping WebAssembly bloat out of `main` and `dev`.

## Privacy & Security Notes

- Zero accounts and zero server storage of personal profiles, events, or connections.
- All scanned `#drop=` payloads and imported JSON backups are validated with `zod` and URL-sanitized to block `javascript:` / `data:` schemes.
- `.vcf` contact exports strip `\r`/`\n` from every field to prevent vCard injection.
- Because offline P2P QR swaps carry the sender’s payload inside the QR code without a central server, the mutual-unlock preview gate is a client-side UX layer rather than cryptographic secrecy.

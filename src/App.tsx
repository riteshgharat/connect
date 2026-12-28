import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  db,
  deleteAppState,
  DIRECT_EVENT_ID,
  DIRECT_EVENT_TITLE,
  getAppState,
  isDirectEventId,
  resolveProfileForEvent,
  setAppState,
  syncEventLifecycles,
  type ConnectEvent,
  type Connection,
  type ConnectionMeeting,
  type SocialLinks,
  type UserProfile,
} from './db/database';
import {
  clearTempPendingDrop,
  commitTempProfileToDb,
  loadTempPendingDrop,
  loadTempProfile,
  saveTempPendingDrop,
} from './lib/tempProfile';
import {
  assignConnectionsInDb,
  importIcsIntoDb,
  mergeEventsInDb,
  syncIncomingEventInDb,
} from './lib/eventActions';
import { getNextLifecycleBoundary, isEventEnded } from './lib/eventWrap';
import { ensureInitialData } from './lib/seed';
import {
  loadUiPrefs,
  loadUiPrefsAsync,
  resolveCardPalette,
  saveUiPrefs,
  type AdaptiveCardPalette,
  type UiPreferences,
} from './lib/prefs';
import { extractImagePalette } from './lib/themePalette';
import {
  decodeDropInput,
  payloadToSocials,
  sanitizeExternalUrl,
  type DropPayload,
} from './lib/validation';
import { findExistingConnection, planConnectionMerge } from './lib/connectionMerge';
import {
  FixedBackdrop,
  resolveBackdropMeta,
} from './components/FixedBackdrop';
import { DesktopMobileShell } from './components/DesktopMobileShell';
import { OnboardingTicketCard } from './components/OnboardingTicketCard';
import { TopNavbar } from './components/TopNavbar';
import { BottomNav, type AppTab } from './components/BottomNav';
import { FieldTicketPass } from './components/FieldTicketPass';
import { MutualDropSheet } from './components/MutualDropSheet';
import { NfcTapSheet } from './components/NfcTapSheet';
import { EventCardEditorModal } from './components/EventCardEditorModal';
import { ConnectionProfileModal } from './components/ConnectionProfileModal';
import { ConnectionsView } from './components/ConnectionsView';
import { EventsTimelineView } from './components/EventsTimelineView';
import { EventWrappedView } from './components/EventWrappedView';
import { CustomizeDrawer } from './components/CustomizeDrawer';
import { LiquidGlassDefs } from './components/LiquidGlassDefs';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { PermissionsStepCard } from './components/PermissionsStepCard';
import { Preloader } from './components/Preloader';
import { TestDemoPanel } from './components/TestDemoPanel';
import { applyDemoProfileBySlug, createMockDropPayload } from './lib/mockData';
import { detectDeviceCapabilities } from './lib/deviceCapabilities';
import { pushAppNotification } from './lib/notifications';
import { vibrateQrLock } from './lib/haptics';
import { usePwaUpdate } from './lib/usePwaUpdate';

const QrScannerModal = lazy(() =>
  import('./components/QrScannerModal').then((m) => ({ default: m.QrScannerModal }))
);
const NetworkGraphView = lazy(() =>
  import('./components/NetworkGraphView').then((m) => ({ default: m.NetworkGraphView }))
);

const PERMISSIONS_PENDING_STATE_KEY = 'onboarding_permissions_pending';
const PENDING_DROP_STATE_KEY = 'pending_drop';

export function App() {
  const [ready, setReady] = useState(false);
  const [preloaderDone, setPreloaderDone] = useState(false);
  // Capabilities are probed once so unsupported features never render in the app.
  const [capabilities, setCapabilities] = useState(detectDeviceCapabilities);
  const handleNfcAvailabilityChange = useCallback((available: boolean) => {
    setCapabilities((prev) => (prev.nfc === available ? prev : { ...prev, nfc: available }));
  }, []);
  const [permissionsStep, setPermissionsStep] = useState(false);
  const [tempProfile, setTempProfile] = useState<UserProfile | null>(() => loadTempProfile());
  const [activeTab, setActiveTab] = useState<AppTab>('pass');
  const [prefs, setPrefs] = useState<UiPreferences>(() => loadUiPrefs());
  const { updateAvailable, updating, applyUpdate } = usePwaUpdate();
  const [pendingUpdateTrigger, setPendingUpdateTrigger] = useState(false);
  const [sessionId] = useState(() => `s-${Math.random().toString(36).slice(2, 10)}`);
  const [handshakeNonce, setHandshakeNonce] = useState(0);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [nfcSheet, setNfcSheet] = useState<{ open: boolean; shareUrl: string; simulate: boolean }>({
    open: false,
    shareUrl: '',
    simulate: false,
  });
  const [scanContext, setScanContext] = useState<{ handshakeId?: string; event?: ConnectEvent } | null>(null);
  const [editingCardEvent, setEditingCardEvent] = useState<ConnectEvent | null>(null);
  const [incomingDrop, setIncomingDrop] = useState<{
    payload: DropPayload;
    mode: 'qr' | 'nfc';
    expectedHandshakeId?: string;
  } | null>(null);
  const [customizeState, setCustomizeState] = useState<{ open: boolean; section: 'style' | 'profile' }>({
    open: false,
    section: 'style',
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [wrappedEvent, setWrappedEvent] = useState<ConnectEvent | null>(null);
  const [graphEventFilter, setGraphEventFilter] = useState<string | null>(null);
  const [focusedEventId, setFocusedEventId] = useState<string | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const clearFocusedEvent = useCallback(() => setFocusedEventId(null), []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await ensureInitialData();
      } catch {
        // Never block app startup indefinitely if IndexedDB is temporarily locked/restricted.
      }
      // Request durable IndexedDB persistence on supported browsers (Android/Desktop/WebKit).
      try {
        if (navigator.storage?.persist) {
          void navigator.storage.persist();
        }
      } catch {
        // ignore unsupported storage APIs
      }
      try {
        const [storedPrefs, storedPerms] = await Promise.all([
          loadUiPrefsAsync(),
          getAppState<boolean>(PERMISSIONS_PENDING_STATE_KEY),
        ]);
        if (!active) return;
        setPrefs(storedPrefs);
        if (storedPerms) setPermissionsStep(true);
      } catch {
        // Fall back to default prefs if storage read fails.
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Keep event lifecycles fresh on startup and whenever the device wakes/focuses
  // (exact start/end transitions are scheduled via `getNextLifecycleBoundary` below).
  useEffect(() => {
    if (!ready) return;
    const runSync = () => {
      void syncEventLifecycles();
    };
    runSync();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') runSync();
    };
    const onFocus = () => {
      runSync();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocus);
    };
  }, [ready]);

  const importIcsText = async (rawText: string) => {
    const result = await importIcsIntoDb(rawText);
    if (result) setActiveTab('events');
  };

  // Handle PWA shortcut deep links (?action=scan|events|graph|import-ics) and OS .ics file launches
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const shared = params.get('shared');
    const demoProfile = params.get('profile');
    if (demoProfile) {
      void applyDemoProfileBySlug(demoProfile).then(() => setActiveTab('pass'));
    }
    if (action === 'scan') {
      setScannerOpen(true);
    } else if (action === 'events') {
      setActiveTab('events');
    } else if (action === 'graph') {
      setActiveTab('graph');
    } else if (action === 'update') {
      setPendingUpdateTrigger(true);
    } else if (action === 'import-ics' && shared === '1') {
      setActiveTab('events');
      if ('caches' in window) {
        caches
          .open('connect-share-target')
          .then(async (cache) => {
            const resp = await cache.match('/shared-ics');
            if (!resp) return;
            const text = await resp.text();
            await cache.delete('/shared-ics');
            await importIcsText(text);
          })
          .catch(() => {});
      }
    }
    if (action || demoProfile) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (!ready || !pendingUpdateTrigger) return;
    setPendingUpdateTrigger(false);
    void applyUpdate();
  }, [ready, pendingUpdateTrigger, applyUpdate]);

  // Desktop Chromium / ChromeOS File Handling API (`file_handlers` -> launchQueue) for `.ics` files
  useEffect(() => {
    if (!ready || !window.launchQueue) return;
    window.launchQueue.setConsumer(async (launchParams) => {
      if (!launchParams.files?.length) return;
      for (const handle of launchParams.files) {
        try {
          const file = await handle.getFile();
          const text = await file.text();
          await importIcsText(text);
        } catch {
          // ignore unreadable files
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Persist & hydrate incoming #drop= link in localStorage (immediate) and IndexedDB
  // so it survives onboarding & PWA install reliably, including same-tab hash changes.
  useEffect(() => {
    if (!ready) return;
    const consumeDropHash = (): boolean => {
      if (!window.location.hash.includes('drop=')) return false;
      const parsed = decodeDropInput(window.location.href);
      if (!parsed) return false;
      saveTempPendingDrop(parsed);
      void setAppState(PENDING_DROP_STATE_KEY, parsed);
      vibrateQrLock();
      setIncomingDrop({ payload: parsed, mode: 'qr', expectedHandshakeId: parsed.hs });
      window.history.replaceState(null, '', window.location.pathname);
      return true;
    };

    const onHashChange = () => {
      consumeDropHash();
    };
    window.addEventListener('hashchange', onHashChange);

    if (!consumeDropHash()) {
      const localPending = loadTempPendingDrop();
      if (localPending?.n && localPending?.sid) {
        setIncomingDrop({ payload: localPending, mode: 'qr', expectedHandshakeId: localPending.hs });
      } else {
        void getAppState<DropPayload>(PENDING_DROP_STATE_KEY).then((parsed) => {
          if (parsed?.n && parsed?.sid) {
            saveTempPendingDrop(parsed);
            setIncomingDrop({ payload: parsed, mode: 'qr', expectedHandshakeId: parsed.hs });
          }
        });
      }
    }

    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [ready]);

  const syncIncomingEvent = syncIncomingEventInDb;
  const handleAssignConnections = assignConnectionsInDb;
  const handleMergeEvents = mergeEventsInDb;

  const profile = useLiveQuery(() => db.profile.get('me'), []);
  const currentProfile = profile ?? tempProfile ?? undefined;
  const events = useLiveQuery(() => db.events.toArray(), [], []);
  const connections = useLiveQuery(() => db.connections.toArray(), [], []);
  const notifications = useLiveQuery(
    () => db.notifications.orderBy('createdAt').reverse().toArray(),
    [],
    []
  );
  const customBackgrounds = useLiveQuery(() => db.customBackgrounds.toArray(), [], []);

  // Wake exactly at the next event start/end so the wrap and notification appear
  // immediately after an event ends instead of waiting for the polling tick.
  useEffect(() => {
    if (!ready) return;
    const nextAt = getNextLifecycleBoundary(events);
    if (nextAt === null) return;
    const delay = Math.min(Math.max(nextAt - Date.now() + 250, 250), 2_147_483_647);
    const timer = window.setTimeout(() => {
      void syncEventLifecycles();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [ready, events]);

  // Events created, imported, or edited into the past get their wrapped recap and
  // notification right away; moving an ended event back into the future clears it.
  useEffect(() => {
    if (!ready) return;
    const needsSync = events.some((ev) => {
      const ended = isEventEnded(ev);
      return (ended && (!ev.wrappedAt || ev.isActivePass)) || (!ended && Boolean(ev.wrappedAt));
    });
    if (needsSync) void syncEventLifecycles();
  }, [ready, events]);

  const wrappedEventLive = wrappedEvent
    ? events.find((e) => e.id === wrappedEvent.id) ?? wrappedEvent
    : null;

  const activeEvent = useMemo(() => {
    // Ended events can never own the active card; fall back to the next live
    // or upcoming event (or none when everything is in the past).
    const eligible = events.filter((e) => !isEventEnded(e));
    return (
      eligible.find((e) => e.isActivePass) ||
      eligible.find((e) => e.status === 'live') ||
      [...eligible].sort((a, b) => a.startAt - b.startAt)[0]
    );
  }, [events]);

  const activeEventCard = useMemo(() => {
    if (!currentProfile) return undefined;
    return resolveProfileForEvent(currentProfile, activeEvent);
  }, [currentProfile, activeEvent]);

  const activeCustomBg = customBackgrounds.find((b) => b.id === prefs.customBackgroundId);
  const { src: backdropSrc, isDark: backdropIsDark } = resolveBackdropMeta(prefs, activeCustomBg);

  // Auto theme samples the active backdrop (preset or uploaded) and derives the
  // full palette from its pixels; if sampling fails the default theme applies.
  // Key the palette cache by small preset/custom IDs (never raw base64 data URLs)
  // and prune deleted custom backgrounds so memory stays bounded.
  const paletteKey =
    prefs.backgroundPreset === 'custom'
      ? activeCustomBg
        ? `custom:${activeCustomBg.id}`
        : ''
      : `preset:${prefs.backgroundPreset}`;

  const [sampledPalette, setSampledPalette] = useState<{
    key: string;
    palette: AdaptiveCardPalette;
  } | null>(null);
  const paletteCacheRef = useRef(new Map<string, AdaptiveCardPalette | null>());

  useEffect(() => {
    const validCustomKeys = new Set(customBackgrounds.map((bg) => `custom:${bg.id}`));
    for (const key of Array.from(paletteCacheRef.current.keys())) {
      if (key.startsWith('custom:') && !validCustomKeys.has(key)) {
        paletteCacheRef.current.delete(key);
      }
    }
  }, [customBackgrounds]);

  useEffect(() => {
    if (!backdropSrc || !paletteKey || prefs.cardThemeOverride !== 'auto') return;
    // Ink Landscape uses the default Paper theme in Auto, no sampling needed.
    if (prefs.backgroundPreset === 'ink-landscape') return;
    let cancelled = false;
    const cached = paletteCacheRef.current.get(paletteKey);
    if (cached !== undefined) {
      if (cached) setSampledPalette({ key: paletteKey, palette: cached });
      return;
    }
    void extractImagePalette(backdropSrc).then((palette) => {
      if (cancelled) return;
      paletteCacheRef.current.set(paletteKey, palette);
      if (palette) setSampledPalette({ key: paletteKey, palette });
    });
    return () => {
      cancelled = true;
    };
  }, [backdropSrc, paletteKey, prefs.cardThemeOverride, prefs.backgroundPreset]);

  const imagePalette =
    sampledPalette && sampledPalette.key === paletteKey ? sampledPalette.palette : null;

  const adaptivePalette = useMemo(
    () => resolveCardPalette(prefs, activeCustomBg?.isDark, imagePalette),
    [prefs, activeCustomBg?.isDark, imagePalette]
  );

  const cardTheme: 'paper' | 'obsidian' = adaptivePalette.isDark ? 'obsidian' : 'paper';

  const cardThemeVars = useMemo(() => {
    const glass = prefs.enableGlassmorphism;
    const withAlpha = (color: string, alpha: number): string => {
      const c = color.trim();
      if (c.startsWith('#')) {
        const hex = c.slice(1);
        const full =
          hex.length === 3
            ? hex
                .split('')
                .map((ch) => ch + ch)
                .join('')
            : hex;
        const num = parseInt(full, 16);
        const r = (num >> 16) & 255;
        const g = (num >> 8) & 255;
        const b = num & 255;
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (m) {
        const parts = m[1].split(/[\s,/]+/).filter(Boolean);
        return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${alpha})`;
      }
      return c;
    };

    const opaque = (color: string): string => {
      const c = color.trim();
      if (c.startsWith('#')) return c;
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (m) {
        const parts = m[1].split(/[\s,/]+/).filter(Boolean);
        return `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`;
      }
      return c;
    };

    // Liquid glass tint: lighter on light themes, lower opacity on dark backdrops.
    const glassAlpha = adaptivePalette.isDark ? 0.46 : 0.62;
    const glassRaisedAlpha = adaptivePalette.isDark ? 0.52 : 0.68;

    // Crystal-lens rim, prism edge and static specular sheen tokens. Inline
    // custom properties on #app override the Paper fallback defaults in index.css.
    const liquidGlassVars: Record<string, string> = adaptivePalette.isDark
      ? {
          '--lg-sheen': 'rgba(210, 235, 255, 0.24)',
          '--lg-sheen-soft': 'rgba(190, 225, 255, 0.07)',
          '--lg-rim': 'rgba(255, 255, 255, 0.46)',
          '--lg-rim-low': 'rgba(255, 255, 255, 0.12)',
          '--lg-inner-glow': 'rgba(180, 225, 255, 0.10)',
          '--lg-prism-a': 'rgba(125, 211, 252, 0.62)',
          '--lg-prism-b': 'rgba(196, 181, 253, 0.52)',
          '--lg-prism-c': 'rgba(244, 114, 182, 0.28)',
        }
      : {
          '--lg-sheen': 'rgba(255, 255, 255, 0.48)',
          '--lg-sheen-soft': 'rgba(255, 255, 255, 0.12)',
          '--lg-rim': 'rgba(255, 255, 255, 0.92)',
          '--lg-rim-low': 'rgba(255, 255, 255, 0.34)',
          '--lg-inner-glow': 'rgba(255, 255, 255, 0.22)',
          '--lg-prism-a': 'rgba(147, 197, 253, 0.62)',
          '--lg-prism-b': 'rgba(216, 180, 254, 0.52)',
          '--lg-prism-c': 'rgba(253, 224, 71, 0.32)',
        };

    const vars: Record<string, string | number> = {
      ...liquidGlassVars,
      backgroundColor: adaptivePalette.appBg,
      color: adaptivePalette.cardFg,
      '--ft-bg': adaptivePalette.appBg,
      '--ft-surface-opaque': adaptivePalette.appSurface,
      '--ft-card-bg-opaque': opaque(adaptivePalette.cardBg),
      '--ft-surface': glass
        ? withAlpha(adaptivePalette.appSurface, glassAlpha)
        : adaptivePalette.appSurface,
      '--ft-fg': adaptivePalette.cardFg,
      '--ft-fg-muted': adaptivePalette.cardMuted,
      '--ft-line': adaptivePalette.appLine,
      '--ft-accent': adaptivePalette.cardAccent,
      '--ft-accent-soft': adaptivePalette.cardPillBg,
      '--ft-scrollbar-track': 'transparent',
      '--ft-scrollbar-thumb': withAlpha(
        adaptivePalette.cardFg,
        adaptivePalette.isDark ? 0.32 : 0.26
      ),
      '--ft-scrollbar-thumb-hover': withAlpha(adaptivePalette.cardAccent, 0.78),
      '--ft-scrollbar-thumb-active': adaptivePalette.cardAccent,
      '--ft-card-bg': glass
        ? withAlpha(adaptivePalette.cardBg, glassAlpha)
        : opaque(adaptivePalette.cardBg),
      '--ft-card-fg': adaptivePalette.cardFg,
      '--ft-card-muted': adaptivePalette.cardMuted,
      '--ft-card-border': adaptivePalette.cardBorder,
      '--ft-card-accent': adaptivePalette.cardAccent,
      '--ft-card-pill-bg': adaptivePalette.cardPillBg,
      // Drawer/modal sheets and all bars share one near-opaque crystal tint so
      // forms and nav labels stay crisp while the sheen/rim still read as glass.
      '--ft-sheet-bg': glass
        ? withAlpha(adaptivePalette.appSurface, adaptivePalette.isDark ? 0.97 : 0.95)
        : adaptivePalette.appSurface,
      // Top/bottom bars go more transparent on dark backdrops so the glow reads
      // through; light bars keep the high-opacity crystal sheet tint.
      '--ft-chrome-bg': glass
        ? withAlpha(adaptivePalette.appSurface, adaptivePalette.isDark ? 0.58 : 0.95)
        : adaptivePalette.appSurface,
    };

    if (glass) {
      vars['--ft-surface-raised'] = adaptivePalette.isDark
        ? `rgba(29, 35, 48, ${glassRaisedAlpha})`
        : `rgba(255, 255, 255, ${glassRaisedAlpha})`;
      vars['--ft-card-bg-glass'] = withAlpha(adaptivePalette.cardBg, glassAlpha);
    }

    return vars as React.CSSProperties;
  }, [adaptivePalette, prefs.enableGlassmorphism]);

  // Theme/preset switches repaint every token-driven surface and the backdrop at once.
  // Mark the commit frame with data-switching so transitions are skipped and the swap
  // lands in a single paint instead of stuttering through a 150–300ms color cascade
  // across the frosted-glass layers.
  const appRootRef = useRef<HTMLDivElement | null>(null);
  const prevThemeKeyRef = useRef<string | null>(null);
  const switchUnlockRef = useRef<number | null>(null);
  const themeKey = `${cardTheme}|${prefs.backgroundPreset}|${prefs.customBackgroundId ?? ''}|${
    prefs.enableGlassmorphism ? 'glass' : 'flat'
  }`;

  useLayoutEffect(() => {
    const el = appRootRef.current;
    const prev = prevThemeKeyRef.current;
    prevThemeKeyRef.current = themeKey;
    if (!el || prev === null || prev === themeKey) return;
    el.dataset.switching = 'true';
    if (switchUnlockRef.current !== null) cancelAnimationFrame(switchUnlockRef.current);
    switchUnlockRef.current = requestAnimationFrame(() => {
      switchUnlockRef.current = requestAnimationFrame(() => {
        delete el.dataset.switching;
        switchUnlockRef.current = null;
      });
    });
  }, [themeKey]);

  useEffect(
    () => () => {
      if (switchUnlockRef.current !== null) cancelAnimationFrame(switchUnlockRef.current);
    },
    []
  );

  // Sync browser/Android status bar theme-color dynamically with active palette
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const color = adaptivePalette.appBg;
    if (meta) meta.setAttribute('content', color);
    document.documentElement.style.backgroundColor = color;
    document.body.style.backgroundColor = color;
  }, [adaptivePalette.appBg]);

  const updatePrefs = (next: UiPreferences) => {
    setPrefs(next);
    saveUiPrefs(next);
  };

  const resolveEventMetaForId = (eventId: string, p?: DropPayload) => {
    if (isDirectEventId(eventId)) return { id: DIRECT_EVENT_ID, title: DIRECT_EVENT_TITLE };
    const local = events.find((e) => e.id === eventId);
    if (local) return { id: local.id, title: local.title };
    if (p?.e?.id === eventId) return { id: eventId, title: p.e.title };
    if (scanContext?.event?.id === eventId) {
      return { id: eventId, title: scanContext.event.title };
    }
    if (activeEvent?.id === eventId) return { id: eventId, title: activeEvent.title };
    return { id: eventId, title: p?.e?.title || activeEvent?.title || DIRECT_EVENT_TITLE };
  };

  const handleQueueIncoming = async (
    p: DropPayload,
    handshakeId: string,
    selectedEventId?: string
  ) => {
    const resolvedId = await syncIncomingEvent(p.e, selectedEventId || scanContext?.event?.id, {
      recordAlias: false,
      allowCreate: false,
    });
    const existingMatch = findExistingConnection(await db.connections.toArray(), p, handshakeId);
    const existing = existingMatch?.connection;

    const eventId =
      resolvedId || selectedEventId || scanContext?.event?.id || activeEvent?.id || p.e?.id || DIRECT_EVENT_ID;
    const { title: eventTitle } = resolveEventMetaForId(eventId, p);
    if (existing) {
      // Never duplicate a known person. Only keep this same handshake's pending
      // record in sync with the chosen event; saved profile stay untouched.
      if (existing.handshakeStatus === 'mutual') return;
      if (existingMatch?.reason !== 'handshake') return;
      await db.connections.update(existing.id, {
        eventId,
        eventTitle,
        peerSid: existing.peerSid || p.sid,
        shareMode: incomingDrop?.mode ?? existing.shareMode,
      });
      return;
    }
    await db.connections.put({
      id: `conn-hs-${handshakeId}`,
      eventId,
      eventTitle,
      peerSid: p.sid,
      handshakeId,
      handshakeStatus: 'pending_mine',
      direction: 'received',
      name: p.n,
      headline: p.h,
      portfolioUrl: p.u,
      socials: payloadToSocials(p.s),
      skills: p.t || [],
      note: '',
      shareMode: incomingDrop?.mode ?? 'qr',
      followedUp: false,
      createdAt: Date.now(),
    });
  };

  const handleMergeConnection = async (existingId: string, payload: DropPayload) => {
    const existing = await db.connections.get(existingId);
    if (!existing) return;
    const plan = planConnectionMerge(existing, payload);
    if (!plan.hasNew) return;
    await db.connections.update(existing.id, plan.patch);
  };

  const handleSaveMutualDrop = async (
    note: string,
    quickTags: string[],
    handshakeId: string,
    selectedEventId?: string
  ) => {
    if (!incomingDrop) return;
    const p = incomingDrop.payload;
    const resolvedId = await syncIncomingEvent(p.e, selectedEventId || scanContext?.event?.id, {
      recordAlias: true,
      allowCreate: true,
    });
    const eventId =
      resolvedId || selectedEventId || scanContext?.event?.id || activeEvent?.id || p.e?.id || DIRECT_EVENT_ID;
    const { title: eventTitle } = resolveEventMetaForId(eventId, p);

    // Reuse an existing profile for the same person instead of creating duplicates.
    const existingMatch = findExistingConnection(await db.connections.toArray(), p, handshakeId);
    const existing = existingMatch?.connection;
    const preserveExistingEvent = existing?.handshakeStatus === 'mutual';
    const finalEventId = preserveExistingEvent && existing ? existing.eventId : eventId;
    const finalEventTitle = preserveExistingEvent && existing ? existing.eventTitle : eventTitle;

    // Record repeat meetings across different events without losing history.
    const now = Date.now();
    const prevMeetings: ConnectionMeeting[] = existing?.meetings
      ? [...existing.meetings]
      : existing
        ? [
            {
              eventId: existing.eventId,
              eventTitle: existing.eventTitle,
              note: existing.note || undefined,
              shareMode: existing.shareMode,
              metAt: existing.createdAt,
            },
          ]
        : [];
    const alreadyRecordedEvent = prevMeetings.some((m) => m.eventId === eventId);
    if (!alreadyRecordedEvent) {
      prevMeetings.push({
        eventId,
        eventTitle,
        note: note || undefined,
        shareMode: incomingDrop.mode,
        metAt: now,
      });
    }

    const socials: SocialLinks = { ...(existing?.socials ?? {}) };
    const incomingSocials = payloadToSocials(p.s);
    (Object.keys(incomingSocials) as Array<keyof SocialLinks>).forEach((key) => {
      const value = incomingSocials[key]?.trim();
      if (value) socials[key] = value;
    });

    const skillMap = new Map<string, string>();
    [...(existing?.skills ?? []), ...(p.t ?? []), ...quickTags].forEach((raw) => {
      const skill = raw.trim();
      if (!skill) return;
      const key = skill.toLowerCase();
      if (!skillMap.has(key)) skillMap.set(key, skill.slice(0, 40));
    });
    const skills = Array.from(skillMap.values()).slice(0, 10);

    const recordId = existing?.id || `conn-${Date.now()}`;
    await db.connections.put({
      id: recordId,
      eventId: finalEventId,
      eventTitle: finalEventTitle,
      meetings: prevMeetings,
      peerSid: p.sid || existing?.peerSid,
      handshakeId: preserveExistingEvent && existing?.handshakeId ? existing.handshakeId : handshakeId,
      handshakeStatus: 'mutual',
      direction: 'both',
      name: p.n.trim() || existing?.name || 'Unknown',
      headline: p.h?.trim() || existing?.headline || '',
      portfolioUrl: sanitizeExternalUrl(p.u) || existing?.portfolioUrl,
      socials,
      skills,
      note: note || existing?.note || '',
      shareMode: incomingDrop.mode,
      followedUp: existing?.followedUp ?? false,
      createdAt: existing?.createdAt ?? Date.now(),
      unlockedAt: Date.now(),
    });
    // If this receiver created a temporary profile in localStorage, commit it to IndexedDB
    // now that the mutual QR/NFC handshake has completed.
    if (!profile && tempProfile) {
      const committed = await commitTempProfileToDb(tempProfile);
      if (committed) setTempProfile(null);
    }
    clearTempPendingDrop();
    void deleteAppState(PENDING_DROP_STATE_KEY);
    await pushAppNotification({
      type: 'radar_drop',
      title: `Connected with ${p.n}`,
      body: `Mutual card unlocked for ${finalEventTitle}.`,
      eventId: finalEventId,
    });
    setScanContext(null);
  };

  const handleCompletePending = (conn: Connection) => {
    const ev = events.find((e) => e.id === conn.eventId);
    setScanContext({ handshakeId: conn.handshakeId, event: ev });
    setScannerOpen(true);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const mutualCount = connections.filter((c) => c.handshakeStatus === 'mutual').length;
  const pendingCount = connections.filter((c) => c.handshakeStatus !== 'mutual').length;

  if (!ready || !preloaderDone) {
    return (
      <>
        <LiquidGlassDefs />
        <Preloader
          effect={prefs.navbarLetterEffect}
          isDark={cardTheme === 'obsidian'}
          onDone={() => setPreloaderDone(true)}
        />
      </>
    );
  }

  const finishPermissionsStep = () => {
    void deleteAppState(PERMISSIONS_PENDING_STATE_KEY);
    setPermissionsStep(false);
    setActiveTab('pass');
  };

  const dismissIncomingInvite = () => {
    setIncomingDrop(null);
    clearTempPendingDrop();
    void deleteAppState(PENDING_DROP_STATE_KEY);
  };

  if (!currentProfile || permissionsStep) {
    const showPermissionCard = Boolean(currentProfile) && permissionsStep;
    return (
      <>
        <LiquidGlassDefs />
        <DesktopMobileShell
          hasProfile={false}
          incomingInvite={incomingDrop?.payload ?? null}
          onDismissInvite={dismissIncomingInvite}
        >
        <div
          ref={appRootRef}
          id="app"
          data-card-theme={cardTheme}
          data-glass={prefs.enableGlassmorphism ? 'true' : 'false'}
          style={cardThemeVars}
          className="min-h-dvh relative"
        >
          <FixedBackdrop prefs={prefs} customBg={activeCustomBg} dimmed={customizeState.open} />
          <div className="relative z-10 flex flex-col min-h-dvh overflow-y-auto">
            <TopNavbar
              activeEventTitle={showPermissionCard ? 'Step 2 · Permissions' : 'Step 1 · Setup'}
              unreadCount={0}
              letterEffect={prefs.navbarLetterEffect}
              isDarkBackdrop={backdropIsDark}
              isSetup
              onOpenEvents={() => {}}
              onOpenNotifications={() => {}}
              onOpenCustomize={() => {}}
            />
            <main className="flex-1 flex flex-col justify-center gap-3 py-4">
              {showPermissionCard ? (
                <PermissionsStepCard
                  capabilities={capabilities}
                  onNfcAvailabilityChange={handleNfcAvailabilityChange}
                  onDone={finishPermissionsStep}
                />
              ) : (
                <>
                  <OnboardingTicketCard
                    temporary={Boolean(incomingDrop?.payload) && !profile}
                    onComplete={async (createdProfile) => {
                      if (createdProfile && !profile) {
                        setTempProfile(createdProfile);
                      }
                      if (incomingDrop?.payload.e) {
                        await syncIncomingEvent(incomingDrop.payload.e, incomingDrop.payload.e.id, {
                          allowCreate: true,
                        });
                      }
                      void setAppState(PERMISSIONS_PENDING_STATE_KEY, true);
                      setPermissionsStep(true);
                      setActiveTab('pass');
                    }}
                  />
                </>
              )}
            </main>
          </div>
          <TestDemoPanel
            profile={profile}
            events={events}
            connections={connections}
            notificationsCount={notifications.length}
            activeEvent={activeEvent}
            onSimulateDrop={(payload, mode = 'qr') =>
              setIncomingDrop({ payload, mode, expectedHandshakeId: payload.hs })
            }
            onNavigateTab={(tab) => {
              setWrappedEvent(null);
              setActiveTab(tab);
            }}
            onOpenWrapped={(ev) => {
              setWrappedEvent(ev);
              setActiveTab('events');
            }}
            onPreviewInviteToast={(payload) =>
              setIncomingDrop({ payload, mode: 'qr', expectedHandshakeId: payload.hs })
            }
          />
        </div>
      </DesktopMobileShell>
      </>
    );
  }

  const isDarkApp = cardTheme === 'obsidian';

  return (
    <>
      <LiquidGlassDefs />
      <DesktopMobileShell
        hasProfile={true}
        incomingInvite={incomingDrop?.payload ?? null}
        onDismissInvite={dismissIncomingInvite}
      >
      <div
        ref={appRootRef}
        id="app"
        data-card-theme={cardTheme}
        data-glass={prefs.enableGlassmorphism ? 'true' : 'false'}
        style={cardThemeVars}
        className="min-h-dvh relative"
      >
        {activeTab === 'pass' && (
          <FixedBackdrop prefs={prefs} customBg={activeCustomBg} dimmed={customizeState.open} />
        )}

        <div
          className={`relative z-10 flex flex-col ${
            activeTab === 'pass' ? 'h-dvh overflow-hidden' : 'min-h-dvh'
          }`}
        >
          <TopNavbar
            activeEventTitle={activeEvent?.title || DIRECT_EVENT_TITLE}
            unreadCount={unreadCount}
            letterEffect={prefs.navbarLetterEffect}
            isDarkBackdrop={activeTab === 'pass' ? backdropIsDark : isDarkApp}
            showDesignButton={activeTab === 'pass'}
            updateAvailable={updateAvailable}
            updating={updating}
            onApplyUpdate={applyUpdate}
            onOpenEvents={() => {
              setWrappedEvent(null);
              setActiveTab('events');
            }}
            onOpenNotifications={() => setNotifOpen(true)}
            onOpenCustomize={() => setCustomizeState({ open: true, section: 'style' })}
          />

          <main
            className={
              activeTab === 'pass'
                ? 'flex-1 min-h-0 overflow-x-hidden overflow-y-auto overscroll-none flex flex-col'
                : 'flex-1'
            }
          >
            {activeTab === 'pass' && (
              <FieldTicketPass
                profile={activeEventCard ?? currentProfile}
                activeEvent={activeEvent}
                sessionId={sessionId}
                mutualCount={mutualCount}
                pendingCount={pendingCount}
                enableTilt={prefs.enableCardTilt}
                showStrap={prefs.showLanyardStrap}
                strapColor={adaptivePalette.strapColor}
                nfcSupported={capabilities.nfc}
                handshakeNonce={handshakeNonce}
                onScanQr={() => {
                  setScanContext({ event: activeEvent });
                  setScannerOpen(true);
                }}
                onOpenNfc={(shareUrl) => {
                  setScanContext({ event: activeEvent });
                  setNfcSheet({ open: true, shareUrl, simulate: false });
                }}
                onOpenEvents={() => setActiveTab('events')}
                onEditProfile={() => {
                  setCustomizeState({ open: true, section: 'profile' });
                }}
              />
            )}

            {activeTab === 'connections' && (
              <ConnectionsView
                connections={connections}
                onCompletePending={handleCompletePending}
                onSelectConnection={(conn) => setSelectedConnectionId(conn.id)}
              />
            )}

            {activeTab === 'graph' && (
              <Suspense
                fallback={
                  <div className="min-h-[calc(100dvh-6.75rem)] flex items-center justify-center font-mono-tech text-xs opacity-60">
                    Loading connection graph...
                  </div>
                }
              >
                <NetworkGraphView
                  events={events}
                  connections={connections}
                  isDark={isDarkApp}
                  initialEventFilter={graphEventFilter}
                  onSelectConnection={(conn) => {
                    if (conn.handshakeStatus !== 'mutual') {
                      handleCompletePending(conn);
                      return;
                    }
                    setSelectedConnectionId(conn.id);
                  }}
                  onOpenEvent={(eventId) => {
                    setWrappedEvent(null);
                    setActiveTab('events');
                    setFocusedEventId(eventId);
                  }}
                />
              </Suspense>
            )}

            {activeTab === 'events' &&
              (wrappedEventLive ? (
                <EventWrappedView
                  event={wrappedEventLive}
                  connections={connections.filter((c) => c.handshakeStatus === 'mutual')}
                  onBack={() => setWrappedEvent(null)}
                  onViewInGraph={(eventId) => {
                    setGraphEventFilter(eventId);
                    setActiveTab('graph');
                  }}
                />
              ) : (
                <EventsTimelineView
                  events={events}
                  connections={connections}
                  onSetActivePass={async (eventId) => {
                    const target = await db.events.get(eventId);
                    if (!target || isEventEnded(target)) return;
                    await db.transaction('rw', db.events, async () => {
                      await db.events.toCollection().modify({ isActivePass: false });
                      await db.events.update(eventId, { isActivePass: true });
                    });
                    setActiveTab('pass');
                  }}
                  onEditEventCard={(ev) => setEditingCardEvent(ev)}
                  onCompletePending={handleCompletePending}
                  onSelectConnection={(conn) => setSelectedConnectionId(conn.id)}
                  onMergeEvents={handleMergeEvents}
                  onAssignConnections={handleAssignConnections}
                  onOpenWrapped={async (ev) => {
                    if (!ev.wrappedAt) await syncEventLifecycles();
                    setWrappedEvent(ev);
                  }}
                  onViewInGraph={(eventId) => {
                    setGraphEventFilter(eventId);
                    setActiveTab('graph');
                  }}
                  focusEventId={focusedEventId}
                  onFocusEventHandled={clearFocusedEvent}
                />
              ))}
          </main>

          <BottomNav
            activeTab={activeTab}
            onChange={(tab) => {
              setWrappedEvent(null);
              setGraphEventFilter(null);
              setActiveTab(tab);
            }}
            isDarkBackdrop={activeTab === 'pass' ? backdropIsDark : isDarkApp}
          />
        </div>

        <ConnectionProfileModal
          connection={
            selectedConnectionId
              ? connections.find((c) => c.id === selectedConnectionId) ?? null
              : null
          }
          events={events}
          onMoveConnection={async (connectionId, eventId) => {
            await handleAssignConnections([connectionId], eventId);
          }}
          onClose={() => setSelectedConnectionId(null)}
          onDeleted={() => setSelectedConnectionId(null)}
        />

        {scannerOpen && (
          <Suspense fallback={null}>
            <QrScannerModal
              open={scannerOpen}
              cameraSupported={capabilities.camera}
              onClose={() => {
                setScannerOpen(false);
                setScanContext(null);
              }}
              onDecoded={(payload) => {
                setScannerOpen(false);
                setIncomingDrop({
                  payload,
                  mode: 'qr',
                  expectedHandshakeId: scanContext?.handshakeId || payload.hs,
                });
              }}
            />
          </Suspense>
        )}

        <NfcTapSheet
          open={nfcSheet.open}
          shareUrl={nfcSheet.shareUrl}
          simulateMode={nfcSheet.simulate}
          onClose={() => {
            setNfcSheet((s) => ({ ...s, open: false }));
            setHandshakeNonce((n) => n + 1);
          }}
          onDecoded={async (payload) => {
            const eventId =
              (await syncIncomingEvent(payload.e, scanContext?.event?.id, {
                recordAlias: true,
                allowCreate: true,
              })) ||
              scanContext?.event?.id ||
              activeEvent?.id ||
              payload.e?.id ||
              DIRECT_EVENT_ID;
            const { title: eventTitle } = resolveEventMetaForId(eventId, payload);
            const handshakeId = scanContext?.handshakeId || payload.hs || `nfc-${Date.now()}`;
            const existingMatch = findExistingConnection(
              await db.connections.toArray(),
              payload,
              handshakeId
            );
            const recordId = existingMatch?.connection.id || `conn-${Date.now()}`;
            const saved: Connection = {
              id: recordId,
              eventId,
              eventTitle,
              peerSid: payload.sid || existingMatch?.connection.peerSid,
              handshakeId,
              handshakeStatus: 'mutual',
              direction: 'both',
              name: payload.n.trim() || existingMatch?.connection.name || 'Unknown',
              headline: payload.h?.trim() || existingMatch?.connection.headline || '',
              portfolioUrl: sanitizeExternalUrl(payload.u) || existingMatch?.connection.portfolioUrl,
              socials: {
                ...(existingMatch?.connection.socials ?? {}),
                ...payloadToSocials(payload.s),
              },
              skills: Array.from(
                new Set([...(existingMatch?.connection.skills ?? []), ...(payload.t ?? [])])
              ).slice(0, 10),
              note: existingMatch?.connection.note || '',
              shareMode: 'nfc',
              followedUp: existingMatch?.connection.followedUp ?? false,
              createdAt: existingMatch?.connection.createdAt ?? Date.now(),
              unlockedAt: Date.now(),
            };
            await db.connections.put(saved);
            if (!profile && tempProfile) {
              const committed = await commitTempProfileToDb(tempProfile);
              if (committed) setTempProfile(null);
            }
            clearTempPendingDrop();
            void deleteAppState(PENDING_DROP_STATE_KEY);
            await pushAppNotification({
              type: 'radar_drop',
              title: `Connected with ${saved.name}`,
              body: `Mutual card unlocked for ${eventTitle}.`,
              eventId,
            });
            setScanContext(null);
            return saved;
          }}
          onFallbackToQr={() => {
            setNfcSheet((s) => ({ ...s, open: false }));
            setScannerOpen(true);
          }}
          onSimulateReceive={async () => {
            const payload = createMockDropPayload('uncreated-event', activeEvent);
            const eventId =
              (await syncIncomingEvent(payload.e, activeEvent?.id, {
                recordAlias: true,
                allowCreate: true,
              })) ||
              payload.e?.id ||
              DIRECT_EVENT_ID;
            const { title: eventTitle } = resolveEventMetaForId(eventId, payload);
            const recordId = `conn-sim-nfc-${payload.sid}`;
            const saved: Connection = {
              id: recordId,
              eventId,
              eventTitle,
              peerSid: payload.sid,
              handshakeId: payload.hs,
              handshakeStatus: 'mutual',
              direction: 'both',
              name: payload.n.trim(),
              headline: payload.h?.trim() || '',
              portfolioUrl: sanitizeExternalUrl(payload.u),
              socials: payloadToSocials(payload.s),
              skills: (payload.t ?? []).slice(0, 10),
              note: '',
              shareMode: 'nfc',
              followedUp: false,
              createdAt: Date.now(),
              unlockedAt: Date.now(),
            };
            await db.connections.put(saved);
            await pushAppNotification({
              type: 'radar_drop',
              title: `Connected with ${saved.name}`,
              body: `Mutual card unlocked for ${eventTitle}.`,
              eventId,
            });
            return saved;
          }}
          onOpenConnection={(conn) => {
            setNfcSheet((s) => ({ ...s, open: false }));
            setWrappedEvent(null);
            setActiveTab('connections');
            setSelectedConnectionId(conn.id);
          }}
        />

        <EventCardEditorModal
          event={editingCardEvent}
          onClose={() => setEditingCardEvent(null)}
        />

        <MutualDropSheet
          incoming={incomingDrop?.payload ?? null}
          myProfile={currentProfile}
          events={events}
          connections={connections}
          activeEvent={scanContext?.event || activeEvent}
          sessionId={sessionId}
          shareMode={incomingDrop?.mode ?? 'qr'}
          expectedHandshakeId={incomingDrop?.expectedHandshakeId}
          onClose={() => {
            setIncomingDrop(null);
            setHandshakeNonce((n) => n + 1);
          }}
          onQueueIncoming={handleQueueIncoming}
          onMergeConnection={handleMergeConnection}
          onSetDefaultEvent={async (eventId) => {
            if (isDirectEventId(eventId)) return;
            const p = incomingDrop?.payload;
            if (p?.e?.id === eventId) {
              await syncIncomingEvent(p.e, eventId, { recordAlias: true, allowCreate: true });
            }
            const exists = await db.events.get(eventId);
            if (!exists) return;
            await db.events.toCollection().modify({ isActivePass: false });
            await db.events.update(eventId, { isActivePass: true });
          }}
          onSaveAndReciprocate={handleSaveMutualDrop}
        />

        <CustomizeDrawer
          open={customizeState.open}
          initialSection={customizeState.section}
          profile={currentProfile}
          prefs={prefs}
          palette={adaptivePalette}
          customBackgrounds={customBackgrounds}
          onClose={() => setCustomizeState((s) => ({ ...s, open: false }))}
          onUpdatePrefs={updatePrefs}
        />

        <NotificationsDrawer
          open={notifOpen}
          notifications={notifications}
          onClose={() => setNotifOpen(false)}
          onOpenEventWrapped={(eventId) => {
            const ev = events.find((e) => e.id === eventId);
            if (!ev) {
              setWrappedEvent(null);
              setActiveTab('events');
              return;
            }
            setWrappedEvent(ev);
            setActiveTab('events');
          }}
          onOpenEvent={(eventId) => {
            setWrappedEvent(null);
            setActiveTab('events');
            setFocusedEventId(eventId ?? null);
          }}
          onOpenConnectionFromNotification={(n) => {
            setWrappedEvent(null);
            setActiveTab('connections');
            const nameMatch = n.title.replace(/^Connected with\s+/i, '').trim().toLowerCase();
            if (!nameMatch) return;
            const match =
              connections.find(
                (c) =>
                  c.name.trim().toLowerCase() === nameMatch &&
                  (!n.eventId || c.eventId === n.eventId)
              ) ??
              connections.find((c) => c.name.trim().toLowerCase() === nameMatch);
            if (match) setSelectedConnectionId(match.id);
          }}
          onApplyUpdate={() => {
            void applyUpdate();
          }}
        />

        <TestDemoPanel
          profile={profile}
          events={events}
          connections={connections}
          notificationsCount={notifications.length}
          activeEvent={activeEvent}
          onSimulateDrop={(payload, mode = 'qr') =>
            setIncomingDrop({ payload, mode, expectedHandshakeId: payload.hs })
          }
          onNavigateTab={(tab) => {
            setWrappedEvent(null);
            setActiveTab(tab);
          }}
          onOpenWrapped={(ev) => {
            setWrappedEvent(ev);
            setActiveTab('events');
          }}
          onPreviewInviteToast={(payload) =>
            setIncomingDrop({ payload, mode: 'qr', expectedHandshakeId: payload.hs })
          }
          onOpenNfcPreview={() =>
            setNfcSheet({ open: true, shareUrl: window.location.origin, simulate: true })
          }
        />
      </div>
      </DesktopMobileShell>
    </>
  );
}

export default App;

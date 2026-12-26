import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  computeEventStatus,
  db,
  resolveProfileForEvent,
  syncEventLifecycles,
  type ConnectEvent,
  type Connection,
  type SocialLinks,
} from './db/database';
import { ensureInitialData } from './lib/seed';
import { loadUiPrefs, resolveCardPalette, saveUiPrefs, type UiPreferences } from './lib/prefs';
import {
  decodeDropInput,
  payloadToSocials,
  sanitizeExternalUrl,
  type DropPayload,
} from './lib/validation';
import {
  buildCanonicalEventKey,
  computeMergedEventFields,
  findMatchingEvent,
} from './lib/eventMatch';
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
import { EventCardEditorModal } from './components/EventCardEditorModal';
import { ConnectionProfileModal } from './components/ConnectionProfileModal';
import { ConnectionsView } from './components/ConnectionsView';
import { EventsTimelineView } from './components/EventsTimelineView';
import { EventWrappedView } from './components/EventWrappedView';
import { CustomizeDrawer } from './components/CustomizeDrawer';
import { LiquidGlassDefs } from './components/LiquidGlassDefs';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { Preloader } from './components/Preloader';
import { pushAppNotification } from './lib/notifications';
import { vibrateQrLock } from './lib/haptics';
import { usePwaUpdate } from './lib/usePwaUpdate';

const QrScannerModal = lazy(() =>
  import('./components/QrScannerModal').then((m) => ({ default: m.QrScannerModal }))
);
const NetworkGraphView = lazy(() =>
  import('./components/NetworkGraphView').then((m) => ({ default: m.NetworkGraphView }))
);

export function App() {
  const [ready, setReady] = useState(false);
  const [preloaderDone, setPreloaderDone] = useState(false);
  // Detect Web NFC strictly once during app loading (requires HTTPS/localhost secure context).
  const [nfcSupported] = useState(
    () => typeof window !== 'undefined' && Boolean(window.isSecureContext) && 'NDEFReader' in window
  );
  const [activeTab, setActiveTab] = useState<AppTab>('pass');
  const [prefs, setPrefs] = useState<UiPreferences>(() => loadUiPrefs());
  const { updateAvailable, applyUpdate } = usePwaUpdate();
  const [sessionId] = useState(() => `s-${Math.random().toString(36).slice(2, 10)}`);

  const [scannerOpen, setScannerOpen] = useState(false);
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
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);

  useEffect(() => {
    ensureInitialData().then(() => setReady(true));
    const timer = window.setInterval(() => {
      syncEventLifecycles();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Handle PWA shortcut deep links (?action=scan|events|graph)
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (action === 'scan') {
      setScannerOpen(true);
    } else if (action === 'events') {
      setActiveTab('events');
    } else if (action === 'graph') {
      setActiveTab('graph');
    }
    if (action) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    }
  }, [ready]);

  // Persist & hydrate incoming #drop= link even if user has not completed setup yet
  useEffect(() => {
    if (!ready) return;
    if (window.location.hash.includes('drop=')) {
      const parsed = decodeDropInput(window.location.href);
      if (parsed) {
        try {
          sessionStorage.setItem('connect_pending_drop', JSON.stringify(parsed));
        } catch {
          // ignore storage quota errors
        }
        vibrateQrLock();
        setIncomingDrop({ payload: parsed, mode: 'qr', expectedHandshakeId: parsed.hs });
        window.history.replaceState(null, '', window.location.pathname);
      }
      return;
    }
    try {
      const raw = sessionStorage.getItem('connect_pending_drop');
      if (raw) {
        const parsed = JSON.parse(raw) as DropPayload;
        if (parsed?.n && parsed?.sid) {
          setIncomingDrop({ payload: parsed, mode: 'qr', expectedHandshakeId: parsed.hs });
        }
      }
    } catch {
      // ignore malformed sessionStorage
    }
  }, [ready]);

  const enrichEventFromIncoming = async (
    target: ConnectEvent,
    evCtx: NonNullable<DropPayload['e']>,
    recordAlias: boolean
  ): Promise<void> => {
    const updates: Partial<ConnectEvent> = {};
    if (recordAlias) {
      if (!target.description && evCtx.desc) updates.description = evCtx.desc;
      if ((!target.venue || target.venue === 'TBD' || target.venue === 'Shared via QR') && evCtx.v) {
        updates.venue = evCtx.v;
      }
      if (evCtx.tags?.length) {
        const mergedTags = Array.from(new Set([...(target.tags || []), ...evCtx.tags])).slice(0, 12);
        if (mergedTags.length > (target.tags?.length ?? 0)) updates.tags = mergedTags;
      }
      if (evCtx.id && evCtx.id !== target.id && !target.externalIds?.includes(evCtx.id)) {
        updates.externalIds = [...(target.externalIds || []), evCtx.id];
      }
    }
    if (!target.canonicalKey) {
      updates.canonicalKey = buildCanonicalEventKey(target.title, target.startAt, target.lumaUrl);
    }
    if (Object.keys(updates).length > 0) {
      await db.events.update(target.id, updates);
    }
  };

  /**
   * Smart event resolver that prevents duplicate events across phones.
   * - Only writes `externalIds` aliases and enriches metadata when `recordAlias` is true
   *   (after explicit user confirmation/selection or an exact/canonical/fuzzy match), so
   *   auto-queueing an unrelated event never permanently poisons the active event's aliases.
   */
  const syncIncomingEvent = async (
    evCtx?: DropPayload['e'],
    chosenEventId?: string,
    options?: { recordAlias?: boolean }
  ): Promise<string | undefined> => {
    if (!evCtx?.id || !evCtx?.title) return chosenEventId;
    const recordAlias = options?.recordAlias ?? false;
    const allEvents = await db.events.toArray();
    const matched = findMatchingEvent(allEvents, evCtx);

    // 1. User explicitly chose an existing local event
    if (chosenEventId) {
      const localChosen = allEvents.find((e) => e.id === chosenEventId);
      if (localChosen) {
        if (recordAlias) {
          await enrichEventFromIncoming(localChosen, evCtx, true);
        }
        return localChosen.id;
      }
    }

    // 2. Match by exact ID, alias externalIds, canonical key, or fuzzy title
    if (matched && !(chosenEventId === evCtx.id && matched.reason === 'fuzzy')) {
      if (recordAlias || matched.reason === 'exact-id' || matched.reason === 'alias') {
        await enrichEventFromIncoming(matched.event, evCtx, recordAlias);
      }
      return matched.event.id;
    }

    // 3. Only auto-create when user has zero events OR explicitly selected incoming evCtx.id
    if (allEvents.length > 0 && chosenEventId !== evCtx.id) {
      const fallback = allEvents.find((e) => e.isActivePass) || allEvents[0];
      return fallback.id;
    }

    const now = Date.now();
    const endAt = now + 24 * 3600_000;
    const hasActive = allEvents.length > 0;
    await db.events.put({
      id: evCtx.id,
      title: evCtx.title,
      description: evCtx.desc || '',
      venue: evCtx.v || 'Shared via QR',
      tags: evCtx.tags || [],
      canonicalKey: buildCanonicalEventKey(evCtx.title, now),
      externalIds: [],
      startAt: now,
      endAt,
      status: computeEventStatus(now, endAt, now),
      isActivePass: !hasActive,
      notifyOnStart: false,
    });
    return evCtx.id;
  };

  const handleMergeEvents = async (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    await db.transaction('rw', db.events, db.connections, async () => {
      const source = await db.events.get(sourceId);
      const target = await db.events.get(targetId);
      if (!source || !target) return;

      await db.events.update(target.id, computeMergedEventFields(source, target));

      const sourceConns = await db.connections.where('eventId').equals(sourceId).toArray();
      await Promise.all(
        sourceConns.map((c) =>
          db.connections.update(c.id, { eventId: target.id, eventTitle: target.title })
        )
      );

      await db.events.delete(sourceId);
    });
  };

  const profile = useLiveQuery(() => db.profile.get('me'), []);
  const events = useLiveQuery(() => db.events.toArray(), [], []);
  const connections = useLiveQuery(() => db.connections.toArray(), [], []);
  const notifications = useLiveQuery(
    () => db.notifications.orderBy('createdAt').reverse().toArray(),
    [],
    []
  );
  const customBackgrounds = useLiveQuery(() => db.customBackgrounds.toArray(), [], []);

  const activeEvent = useMemo(() => {
    return (
      events.find((e) => e.isActivePass) ||
      events.find((e) => e.status === 'live') ||
      events[0]
    );
  }, [events]);

  const activeEventCard = useMemo(() => {
    if (!profile) return undefined;
    return resolveProfileForEvent(profile, activeEvent);
  }, [profile, activeEvent]);

  const activeCustomBg = customBackgrounds.find((b) => b.id === prefs.customBackgroundId);
  const { isDark: backdropIsDark } = resolveBackdropMeta(prefs, activeCustomBg);

  const adaptivePalette = useMemo(
    () => resolveCardPalette(prefs, activeCustomBg?.isDark),
    [prefs, activeCustomBg?.isDark]
  );

  const cardTheme: 'paper' | 'obsidian' =
    prefs.cardThemeOverride === 'paper'
      ? 'paper'
      : adaptivePalette.isDark
        ? 'obsidian'
        : 'paper';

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
    const local = events.find((e) => e.id === eventId);
    if (local) return { id: local.id, title: local.title };
    if (p?.e?.id === eventId) return { id: eventId, title: p.e.title };
    if (scanContext?.event?.id === eventId) {
      return { id: eventId, title: scanContext.event.title };
    }
    if (activeEvent?.id === eventId) return { id: eventId, title: activeEvent.title };
    return { id: eventId, title: p?.e?.title || activeEvent?.title || 'Event' };
  };

  const handleQueueIncoming = async (
    p: DropPayload,
    handshakeId: string,
    selectedEventId?: string
  ) => {
    const resolvedId = await syncIncomingEvent(p.e, selectedEventId || scanContext?.event?.id, {
      recordAlias: false,
    });
    const existingMatch = findExistingConnection(await db.connections.toArray(), p, handshakeId);
    const existing = existingMatch?.connection;

    const eventId =
      resolvedId || selectedEventId || scanContext?.event?.id || activeEvent?.id || p.e?.id || 'evt-general';
    const { title: eventTitle } = resolveEventMetaForId(eventId, p);
    if (existing) {
      // Never duplicate a known person. Only keep this same handshake's pending
      // record in sync with the chosen event; saved profiles stay untouched.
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
    });
    const eventId =
      resolvedId || selectedEventId || scanContext?.event?.id || activeEvent?.id || p.e?.id || 'evt-general';
    const { title: eventTitle } = resolveEventMetaForId(eventId, p);

    // Reuse an existing profile for the same person instead of creating duplicates.
    const existingMatch = findExistingConnection(await db.connections.toArray(), p, handshakeId);
    const existing = existingMatch?.connection;
    const preserveExistingEvent = existing?.handshakeStatus === 'mutual';
    const finalEventId = preserveExistingEvent && existing ? existing.eventId : eventId;
    const finalEventTitle = preserveExistingEvent && existing ? existing.eventTitle : eventTitle;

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
    try {
      sessionStorage.removeItem('connect_pending_drop');
    } catch {
      // ignore
    }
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

  if (!profile) {
    return (
      <>
        <LiquidGlassDefs />
        <DesktopMobileShell hasProfile={false}>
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
              activeEventTitle="Step 1 · Setup"
              unreadCount={0}
              letterEffect={prefs.navbarLetterEffect}
              isDarkBackdrop={backdropIsDark}
              isSetup
              onOpenEvents={() => {}}
              onOpenNotifications={() => {}}
              onOpenCustomize={() => {}}
            />
            <main className="flex-1 flex flex-col justify-center gap-3 py-4">
              {incomingDrop?.payload && (
                <div className="mx-auto w-full max-w-[360px] px-3">
                  <div
                    style={{
                      backgroundColor: 'var(--ft-accent)',
                      color: 'var(--ft-bg)',
                    }}
                    className="rounded-2xl p-3.5 shadow-lg space-y-1"
                  >
                    <p className="font-mono-tech text-[10px] uppercase tracking-wider opacity-80">
                      Incoming P2P Card
                    </p>
                    <p className="text-sm font-medium">
                      {incomingDrop.payload.e?.title
                        ? `Someone invited you to connect at "${incomingDrop.payload.e.title}".`
                        : 'Someone shared their card with you.'}
                    </p>
                    <p className="text-xs opacity-85">
                      Complete your card below to sync the event &amp; unlock mutual details.
                    </p>
                  </div>
                </div>
              )}
              <OnboardingTicketCard
                onComplete={async () => {
                  if (incomingDrop?.payload.e) {
                    await syncIncomingEvent(incomingDrop.payload.e);
                  }
                  setActiveTab('pass');
                }}
              />
            </main>
          </div>
        </div>
      </DesktopMobileShell>
      </>
    );
  }

  const isDarkApp = cardTheme === 'obsidian';

  return (
    <>
      <LiquidGlassDefs />
      <DesktopMobileShell hasProfile={true}>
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
            activeEventTitle={activeEvent?.title || 'Set Event'}
            unreadCount={unreadCount}
            letterEffect={prefs.navbarLetterEffect}
            isDarkBackdrop={activeTab === 'pass' ? backdropIsDark : isDarkApp}
            showDesignButton={activeTab === 'pass'}
            updateAvailable={updateAvailable}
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
                profile={activeEventCard ?? profile}
                activeEvent={activeEvent}
                sessionId={sessionId}
                mutualCount={mutualCount}
                pendingCount={pendingCount}
                enableTilt={prefs.enableCardTilt}
                showStrap={prefs.showLanyardStrap}
                strapColor={adaptivePalette.strapColor}
                nfcSupported={nfcSupported}
                onScanQr={() => {
                  setScanContext({ event: activeEvent });
                  setScannerOpen(true);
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
                    Loading mindmap...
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
                    const ev = events.find((e) => e.id === eventId);
                    if (ev) {
                      setWrappedEvent(ev);
                      setActiveTab('events');
                    }
                  }}
                />
              </Suspense>
            )}

            {activeTab === 'events' &&
              (wrappedEvent ? (
                <EventWrappedView
                  event={wrappedEvent}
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
                    await db.events.toCollection().modify({ isActivePass: false });
                    await db.events.update(eventId, { isActivePass: true });
                    setActiveTab('pass');
                  }}
                  onEditEventCard={(ev) => setEditingCardEvent(ev)}
                  onCompletePending={handleCompletePending}
                  onSelectConnection={(conn) => setSelectedConnectionId(conn.id)}
                  onMergeEvents={handleMergeEvents}
                  onOpenWrapped={(ev) => setWrappedEvent(ev)}
                  onViewInGraph={(eventId) => {
                    setGraphEventFilter(eventId);
                    setActiveTab('graph');
                  }}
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
          onClose={() => setSelectedConnectionId(null)}
          onDeleted={() => setSelectedConnectionId(null)}
        />

        {scannerOpen && (
          <Suspense fallback={null}>
            <QrScannerModal
              open={scannerOpen}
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

        <EventCardEditorModal
          event={editingCardEvent}
          onClose={() => setEditingCardEvent(null)}
        />

        <MutualDropSheet
          incoming={incomingDrop?.payload ?? null}
          myProfile={profile}
          events={events}
          connections={connections}
          activeEvent={scanContext?.event || activeEvent}
          sessionId={sessionId}
          shareMode={incomingDrop?.mode ?? 'qr'}
          expectedHandshakeId={incomingDrop?.expectedHandshakeId}
          onClose={() => setIncomingDrop(null)}
          onQueueIncoming={handleQueueIncoming}
          onMergeConnection={handleMergeConnection}
          onSetDefaultEvent={async (eventId) => {
            const p = incomingDrop?.payload;
            if (p?.e?.id === eventId) {
              await syncIncomingEvent(p.e, eventId, { recordAlias: true });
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
          profile={profile}
          prefs={prefs}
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
            if (ev) {
              setWrappedEvent(ev);
              setActiveTab('events');
            }
          }}
        />
      </div>
      </DesktopMobileShell>
    </>
  );
}

export default App;

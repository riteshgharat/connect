import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  computeEventStatus,
  db,
  resolveProfileForEvent,
  syncEventLifecycles,
  type ConnectEvent,
  type Connection,
} from './db/database';
import { ensureInitialData } from './lib/seed';
import { loadUiPrefs, saveUiPrefs, type UiPreferences } from './lib/prefs';
import {
  decodeDropInput,
  payloadToSocials,
  type DropPayload,
} from './lib/validation';
import { FixedBackdrop, resolveBackdropMeta } from './components/FixedBackdrop';
import { DesktopMobileShell } from './components/DesktopMobileShell';
import { OnboardingTicketCard } from './components/OnboardingTicketCard';
import { TopNavbar } from './components/TopNavbar';
import { BottomNav, type AppTab } from './components/BottomNav';
import { FieldTicketPass } from './components/FieldTicketPass';
import { MutualDropSheet } from './components/MutualDropSheet';
import { EventConnectModal } from './components/EventConnectModal';
import { EventCardEditorModal } from './components/EventCardEditorModal';
import { ConnectionsView } from './components/ConnectionsView';
import { EventsTimelineView } from './components/EventsTimelineView';
import { EventWrappedView } from './components/EventWrappedView';
import { CustomizeDrawer } from './components/CustomizeDrawer';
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
  const [activeTab, setActiveTab] = useState<AppTab>('pass');
  const [prefs, setPrefs] = useState<UiPreferences>(() => loadUiPrefs());
  const { updateAvailable, applyUpdate } = usePwaUpdate();
  const [sessionId] = useState(() => `s-${Math.random().toString(36).slice(2, 10)}`);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanContext, setScanContext] = useState<{ handshakeId?: string; event?: ConnectEvent } | null>(null);
  const [connectEvent, setConnectEvent] = useState<ConnectEvent | null>(null);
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

  const upsertSyncedEvent = async (evCtx?: DropPayload['e']): Promise<void> => {
    if (!evCtx?.id || !evCtx?.title) return;
    const existing = await db.events.get(evCtx.id);
    if (existing) {
      // Enrich missing description/venue/tags if sender provided them
      const updates: Partial<ConnectEvent> = {};
      if (!existing.description && evCtx.desc) updates.description = evCtx.desc;
      if ((!existing.venue || existing.venue === 'TBD') && evCtx.v) updates.venue = evCtx.v;
      if ((!existing.tags || existing.tags.length === 0) && evCtx.tags?.length) {
        updates.tags = evCtx.tags;
      }
      if (Object.keys(updates).length > 0) {
        await db.events.update(evCtx.id, updates);
      }
      return;
    }
    const now = Date.now();
    const endAt = now + 24 * 3600_000;
    const hasActive = (await db.events.count()) > 0;
    await db.events.put({
      id: evCtx.id,
      title: evCtx.title,
      description: evCtx.desc || '',
      venue: evCtx.v || 'Shared via QR',
      tags: evCtx.tags || [],
      startAt: now,
      endAt,
      status: computeEventStatus(now, endAt, now),
      isActivePass: !hasActive,
      notifyOnStart: false,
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

  const eventCardTheme = activeTab === 'pass' ? activeEvent?.cardOverride?.theme : undefined;
  const cardTheme: 'paper' | 'obsidian' =
    prefs.cardThemeOverride !== 'auto'
      ? prefs.cardThemeOverride
      : eventCardTheme && eventCardTheme !== 'auto'
        ? eventCardTheme
        : backdropIsDark
          ? 'obsidian'
          : 'paper';

  // Sync browser/Android status bar theme-color dynamically with selected design theme
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const color = cardTheme === 'obsidian' ? '#0B0D10' : '#F7F4EE';
    if (meta) meta.setAttribute('content', color);
    document.documentElement.style.backgroundColor = color;
    document.body.style.backgroundColor = color;
  }, [cardTheme]);

  const updatePrefs = (next: UiPreferences) => {
    setPrefs(next);
    saveUiPrefs(next);
  };

  const handleLogPendingSent = async (handshakeId: string, event: ConnectEvent, label: string) => {
    await db.connections.put({
      id: `conn-hs-${handshakeId}`,
      eventId: event.id,
      eventTitle: event.title,
      handshakeId,
      handshakeStatus: 'pending_theirs',
      direction: 'sent',
      name: label || 'Pending Peer',
      headline: '',
      socials: {},
      skills: [],
      note: '',
      shareMode: 'qr',
      followedUp: false,
      createdAt: Date.now(),
    });
  };

  const handleQueueIncoming = async (p: DropPayload, handshakeId: string) => {
    if (p.e) {
      await upsertSyncedEvent(p.e);
    }
    const existing = await db.connections.where('handshakeId').equals(handshakeId).first();
    if (existing?.handshakeStatus === 'mutual') return;

    const eventId = scanContext?.event?.id || p.e?.id || activeEvent?.id || 'evt-general';
    const eventTitle = scanContext?.event?.title || p.e?.title || activeEvent?.title || 'Event';
    await db.connections.put({
      id: existing?.id || `conn-hs-${handshakeId}`,
      eventId,
      eventTitle,
      peerSid: p.sid,
      handshakeId,
      handshakeStatus: existing?.handshakeStatus ?? 'pending_mine',
      direction: existing?.direction ?? 'received',
      name: p.n,
      headline: p.h,
      portfolioUrl: p.u,
      socials: payloadToSocials(p.s),
      skills: p.t || [],
      note: existing?.note || '',
      shareMode: incomingDrop?.mode ?? 'qr',
      followedUp: existing?.followedUp ?? false,
      createdAt: existing?.createdAt ?? Date.now(),
    });
  };

  const handleSaveMutualDrop = async (note: string, quickTags: string[], handshakeId: string) => {
    if (!incomingDrop) return;
    const p = incomingDrop.payload;
    if (p.e) {
      await upsertSyncedEvent(p.e);
    }
    const eventId = scanContext?.event?.id || p.e?.id || activeEvent?.id || 'evt-general';
    const eventTitle = scanContext?.event?.title || p.e?.title || activeEvent?.title || 'Event';
    const skills = Array.from(new Set([...(p.t || []), ...quickTags])).slice(0, 10);

    // Upgrade existing pending handshake record if present
    const existing = await db.connections.where('handshakeId').equals(handshakeId).first();
    const recordId = existing?.id || `conn-${Date.now()}`;
    await db.connections.put({
      id: recordId,
      eventId,
      eventTitle,
      peerSid: p.sid,
      handshakeId,
      handshakeStatus: 'mutual',
      direction: 'both',
      name: p.n,
      headline: p.h,
      portfolioUrl: p.u,
      socials: payloadToSocials(p.s),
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
      body: `Mutual pass unlocked for ${eventTitle}.`,
      eventId,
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
      <Preloader
        effect={prefs.navbarLetterEffect}
        isDark={cardTheme === 'obsidian'}
        onDone={() => setPreloaderDone(true)}
      />
    );
  }

  if (!profile) {
    return (
      <DesktopMobileShell hasProfile={false}>
        <div data-card-theme={cardTheme} className="min-h-dvh relative">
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
                  <div className="rounded-2xl bg-[#1D4ED8] text-white p-3.5 shadow-lg space-y-1">
                    <p className="font-mono-tech text-[10px] uppercase tracking-wider text-white/80">
                      Incoming P2P Pass
                    </p>
                    <p className="text-sm font-medium">
                      {incomingDrop.payload.e?.title
                        ? `Someone invited you to connect at "${incomingDrop.payload.e.title}".`
                        : 'Someone shared their event pass with you.'}
                    </p>
                    <p className="text-xs text-white/85">
                      Complete your card below to sync the event &amp; unlock mutual details.
                    </p>
                  </div>
                </div>
              )}
              <OnboardingTicketCard
                onComplete={async () => {
                  if (incomingDrop?.payload.e) {
                    await upsertSyncedEvent(incomingDrop.payload.e);
                  }
                  setActiveTab('pass');
                }}
              />
            </main>
          </div>
        </div>
      </DesktopMobileShell>
    );
  }

  const isDarkApp = cardTheme === 'obsidian';

  return (
    <DesktopMobileShell hasProfile={true}>
      <div
        data-card-theme={cardTheme}
        style={{ backgroundColor: 'var(--ft-bg)', color: 'var(--ft-fg)' }}
        className="min-h-dvh relative transition-colors duration-200"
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
                events={events}
                activeEvent={activeEvent}
                sessionId={sessionId}
                mutualCount={mutualCount}
                pendingCount={pendingCount}
                enableTilt={prefs.enableCardTilt}
                showStrap={prefs.showLanyardStrap}
                onSelectEvent={async (eventId) => {
                  await db.events.toCollection().modify({ isActivePass: false });
                  await db.events.update(eventId, { isActivePass: true });
                }}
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
                    const ev = events.find((e) => e.id === conn.eventId);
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
                  onMakeConnection={(ev) => setConnectEvent(ev)}
                  onEditEventCard={(ev) => setEditingCardEvent(ev)}
                  onCompletePending={handleCompletePending}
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
              if (tab !== 'events') setWrappedEvent(null);
              if (tab !== 'graph') setGraphEventFilter(null);
              setActiveTab(tab);
            }}
            isDarkBackdrop={activeTab === 'pass' ? backdropIsDark : isDarkApp}
          />
        </div>

        <EventConnectModal
          event={connectEvent}
          profile={profile}
          sessionId={sessionId}
          enableTilt={prefs.enableCardTilt}
          onClose={() => setConnectEvent(null)}
          onScanTheirQr={(hs, ev) => {
            setConnectEvent(null);
            setScanContext({ handshakeId: hs, event: ev });
            setScannerOpen(true);
          }}
          onNfcReceived={(payload, hs, ev) => {
            setConnectEvent(null);
            setScanContext({ handshakeId: hs, event: ev });
            setIncomingDrop({ payload, mode: 'nfc', expectedHandshakeId: hs });
          }}
          onLogPendingSent={handleLogPendingSent}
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
          mainProfile={profile}
          onClose={() => setEditingCardEvent(null)}
        />

        <MutualDropSheet
          incoming={incomingDrop?.payload ?? null}
          myProfile={
            resolveProfileForEvent(profile, scanContext?.event || activeEvent)
          }
          activeEvent={scanContext?.event || activeEvent}
          sessionId={sessionId}
          shareMode={incomingDrop?.mode ?? 'qr'}
          expectedHandshakeId={incomingDrop?.expectedHandshakeId}
          onClose={() => setIncomingDrop(null)}
          onQueueIncoming={handleQueueIncoming}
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
  );
}

export default App;

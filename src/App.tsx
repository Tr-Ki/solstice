import { RotateCcw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CelestialHero } from './components/CelestialHero/CelestialHero';
import { CircadianArc } from './components/CircadianArc/CircadianArc';
import {
  CommandPaletteModal,
  type PaletteCommandItem,
} from './components/CommandPalette/CommandPaletteModal';
import {
  CompletionSealToast,
  type CompletedSessionCelebration,
} from './components/CompletionSeal/CompletionSealToast';
import { EnergyReceiptModal } from './components/EnergyReceipt/EnergyReceiptModal';
import { FloatingMiniController } from './components/FloatingMiniController/FloatingMiniController';
import {
  GuidedTourBanner,
  type GuidedTourStep,
  type TourTargetBay,
} from './components/GuidedTour/GuidedTourBanner';
import { HeaderChassis } from './components/HeaderChassis/HeaderChassis';
import { SoundSynth } from './components/SoundSynth/SoundSynth';
import { SpatialScratchpad } from './components/SpatialScratchpad/SpatialScratchpad';
import { ThoughtCatcherModal } from './components/ThoughtCatcher/ThoughtCatcherModal';
import { ThoughtTray } from './components/ThoughtCatcher/ThoughtTray';
import { SOUND_PRESETS, solsticeAudio } from './lib/audioEngine';
import {
  clampDuration,
  formatSecondsToCountdown,
  getCircadianSnapshot,
  snapToQuarterHour,
} from './lib/circadian';
import { triggerTactileDetent } from './lib/haptics';
import {
  createInitialSolsticeState,
  loadSolsticeState,
  saveSolsticeState,
  validateAndHydrateState,
} from './lib/storage';
import type {
  AudioChannelId,
  AudioMixState,
  CaughtThought,
  LightingMode,
  ScratchCard,
  ScratchCardType,
  SolsticeState,
  WorkSession,
} from './types/solstice';

const TOUR_STORAGE_KEY = 'solstice.tour.dismissed.v1';
const TOUR_BAY_ORDER: readonly TourTargetBay[] = ['hero', 'circadian', 'synth', 'workbench'];

function getCurrentMinutesOfDay(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function loadInitialTourOpen(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) !== '1';
  } catch {
    return true;
  }
}

export default function App() {
  const [state, setState] = useState<SolsticeState>(() => loadSolsticeState());
  const [realMinutes, setRealMinutes] = useState<number>(() => getCurrentMinutesOfDay());
  const [previewMinutes, setPreviewMinutes] = useState<number | null>(null);

  const [isThoughtModalOpen, setIsThoughtModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [isBoardExpanded, setIsBoardExpanded] = useState(false);

  const [isTourOpen, setIsTourOpen] = useState<boolean>(() => loadInitialTourOpen());
  const [tourStepIndex, setTourStepIndex] = useState<number>(0);

  const [celebration, setCelebration] = useState<CompletedSessionCelebration | null>(null);
  const [completionPulseKey, setCompletionPulseKey] = useState<number>(0);

  const [isFloatingOpen, setIsFloatingOpen] = useState(false);
  const [pipWindow, setPipWindow] = useState<Window | null>(null);

  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [isResetArmed, setIsResetArmed] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<SolsticeState | null>(null);

  const bannerTimerRef = useRef<number | null>(null);
  const resetArmTimerRef = useRef<number | null>(null);
  const lastWallTickRef = useRef<number | null>(null);
  const pipOpeningRef = useRef(false);
  const prevCompletedIdsRef = useRef<Set<string>>(
    new Set(state.sessions.filter((s) => s.status === 'completed').map((s) => s.id))
  );
  const userAudioGestureRef = useRef(false);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      if (resetArmTimerRef.current !== null) {
        window.clearTimeout(resetArmTimerRef.current);
      }
    };
  }, []);

  const announceCompletedSession = useCallback((completedSession: WorkSession) => {
    setCompletionPulseKey((k) => k + 1);
    setCelebration({
      session: completedSession,
      stampedAt: new Date().toISOString(),
    });
  }, []);

  const handleDismissCelebration = useCallback(() => {
    setCelebration(null);
  }, []);

  const handleOpenReceipt = useCallback(() => {
    setIsReceiptOpen(true);
  }, []);

  const handleCloseReceipt = useCallback(() => {
    setIsReceiptOpen(false);
  }, []);

  const handleCloseThoughtModal = useCallback(() => {
    setIsThoughtModalOpen(false);
  }, []);

  const handleCloseCommandPalette = useCallback(() => {
    setIsCommandPaletteOpen(false);
  }, []);

  const handleUpdateDailyNote = useCallback((note: string) => {
    setState((prev) => ({ ...prev, dailyNote: note }));
  }, []);

  const flashBanner = useCallback((msg: string, durationMs = 3600) => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    setStatusBanner(msg);
    bannerTimerRef.current = window.setTimeout(() => {
      setStatusBanner((current) => (current === msg ? null : current));
      bannerTimerRef.current = null;
    }, durationMs);
  }, []);

  // Keep real solar clock updated
  useEffect(() => {
    const id = window.setInterval(() => {
      setRealMinutes(getCurrentMinutesOfDay());
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveMinutes = previewMinutes ?? realMinutes;
  const circadian = useMemo(() => getCircadianSnapshot(effectiveMinutes), [effectiveMinutes]);

  // Apply physical ambient lighting theme, color-scheme & meta theme-color to root document
  const resolvedTheme = useMemo<'daylight' | 'studio'>(() => {
    if (state.lightingMode === 'daylight') return 'daylight';
    if (state.lightingMode === 'studio') return 'studio';
    return circadian.isNight ? 'studio' : 'daylight';
  }, [state.lightingMode, circadian.isNight]);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme === 'studio' ? 'dark' : 'light';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolvedTheme === 'studio' ? '#0D0E10' : '#DCD9D0');
    }
  }, [resolvedTheme]);

  // Persist every change locally
  useEffect(() => {
    saveSolsticeState(state);
  }, [state]);

  // Sync audio synthesizer engine purely inside an effect
  useEffect(() => {
    const fromGesture = userAudioGestureRef.current;
    userAudioGestureRef.current = false;
    solsticeAudio.syncMix(state.audio, fromGesture);
  }, [state.audio]);

  const activeSession = useMemo(
    () => state.sessions.find((s) => s.status === 'active') ?? null,
    [state.sessions]
  );

  const primaryMiniSession = useMemo(() => {
    if (activeSession) return activeSession;
    const selected = state.sessions.find((s) => s.id === state.selectedSessionId) ?? null;
    if (selected && selected.status === 'planned') return selected;
    const nextPlanned = state.sessions.find((s) => s.status === 'planned') ?? null;
    return nextPlanned ?? selected ?? state.sessions[0] ?? null;
  }, [activeSession, state.sessions, state.selectedSessionId]);

  // Wall-clock delta countdown timer (immune to background tab throttling)
  const hasRunningSession = Boolean(activeSession?.isRunning);
  useEffect(() => {
    if (!hasRunningSession) {
      lastWallTickRef.current = null;
      return;
    }

    lastWallTickRef.current = Date.now();

    const advanceByWallClock = () => {
      const nowMs = Date.now();
      const prevMs = lastWallTickRef.current ?? nowMs;
      const elapsedSec = Math.floor((nowMs - prevMs) / 1000);
      if (elapsedSec < 1) return;
      lastWallTickRef.current = prevMs + elapsedSec * 1000;

      setState((prev) => {
        let changed = false;
        const nextSessions = prev.sessions.map((s) => {
          if (s.status !== 'active' || !s.isRunning) return s;
          changed = true;
          const appliedSec = Math.min(elapsedSec, s.remainingSeconds);
          const nextRem = s.remainingSeconds - appliedSec;
          if (nextRem <= 0) {
            return {
              ...s,
              status: 'completed' as const,
              remainingSeconds: 0,
              isRunning: false,
              focusedSeconds: s.focusedSeconds + appliedSec,
              completedAt: new Date().toISOString(),
            };
          }
          return {
            ...s,
            remainingSeconds: nextRem,
            focusedSeconds: s.focusedSeconds + appliedSec,
          };
        });

        return changed ? { ...prev, sessions: nextSessions } : prev;
      });
    };

    const timer = window.setInterval(advanceByWallClock, 500);
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        advanceByWallClock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', advanceByWallClock);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', advanceByWallClock);
    };
  }, [hasRunningSession]);

  // Chime & stamp completion seal cleanly via effect whenever any session transitions into completed status
  // (works deterministically under React 19 batching for both natural 00:00 expiry and manual completion)
  useEffect(() => {
    const completedSessions = state.sessions.filter((s) => s.status === 'completed');
    const newlyCompleted = completedSessions.find((s) => !prevCompletedIdsRef.current.has(s.id));
    prevCompletedIdsRef.current = new Set(completedSessions.map((s) => s.id));
    if (newlyCompleted) {
      solsticeAudio.playCompletionChime();
      announceCompletedSession(newlyCompleted);
    }
  }, [state.sessions, announceCompletedSession]);

  // Live window tab title telemetry during locked focus session
  useEffect(() => {
    if (activeSession && activeSession.isRunning) {
      document.title = `[${formatSecondsToCountdown(activeSession.remainingSeconds)}] ${
        activeSession.title || 'Phiên sâu'
      } — SOLSTICE`;
    } else {
      document.title = 'SOLSTICE — Bàn Làm Việc Sâu & Điều Phối Năng Lượng';
    }
  }, [activeSession]);

  // --- Handlers ---
  const handleDismissTour = useCallback(() => {
    setIsTourOpen(false);
    try {
      window.localStorage?.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleToggleTour = useCallback(() => {
    triggerTactileDetent(0.45, 1.08);
    setIsTourOpen((open) => {
      if (!open) {
        setTourStepIndex(0);
        return true;
      }
      try {
        window.localStorage?.setItem(TOUR_STORAGE_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      return false;
    });
  }, []);

  const handleChangeLightingMode = useCallback((mode: LightingMode) => {
    triggerTactileDetent(0.5, 1.05);
    setState((prev) => ({ ...prev, lightingMode: mode }));
  }, []);

  const handleSelectSession = useCallback((id: string) => {
    setState((prev) => ({ ...prev, selectedSessionId: id }));
  }, []);

  const handleUpdateSession = useCallback((id: string, patch: Partial<WorkSession>) => {
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }, []);

  const handleAddSession = useCallback(
    (durationMinutes: number, explicitStart?: number) => {
      triggerTactileDetent(0.55, 1.12);
      const dur = clampDuration(durationMinutes);
      const start =
        explicitStart !== undefined
          ? snapToQuarterHour(explicitStart)
          : snapToQuarterHour(effectiveMinutes + 30);

      const newSess: WorkSession = {
        id: makeId('sess'),
        title: `Phiên tập trung sâu ${dur} phút`,
        startMinutes: start,
        durationMinutes: dur,
        status: 'planned',
        remainingSeconds: dur * 60,
        isRunning: false,
        focusedSeconds: 0,
      };

      setState((prev) => ({
        ...prev,
        selectedSessionId: newSess.id,
        sessions: [...prev.sessions, newSess],
      }));
    },
    [effectiveMinutes]
  );

  const handleDeleteSession = useCallback((id: string) => {
    triggerTactileDetent(0.4, 0.85);
    setState((prev) => {
      const remaining = prev.sessions.filter((s) => s.id !== id);
      const nextSelected =
        prev.selectedSessionId === id ? (remaining[0]?.id ?? null) : prev.selectedSessionId;
      return {
        ...prev,
        selectedSessionId: nextSelected,
        sessions: remaining,
      };
    });
  }, []);

  const handleToggleLockSession = useCallback((id: string) => {
    triggerTactileDetent(0.8, 0.92);
    setState((prev) => ({
      ...prev,
      selectedSessionId: id,
      sessions: prev.sessions.map((s) => {
        if (s.id === id) {
          if (s.status === 'completed') return s;
          if (s.status === 'active') {
            return { ...s, status: 'planned', isRunning: false };
          }
          return {
            ...s,
            status: 'active',
            isRunning: true,
            remainingSeconds:
              s.remainingSeconds > 0 && s.remainingSeconds <= s.durationMinutes * 60
                ? s.remainingSeconds
                : s.durationMinutes * 60,
          };
        }
        if (s.status === 'active') {
          return { ...s, status: 'planned', isRunning: false };
        }
        return s;
      }),
    }));
  }, []);

  const handleToggleRunTimer = useCallback((id: string) => {
    triggerTactileDetent(0.65, 1.04);
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) =>
        s.id === id ? { ...s, isRunning: !s.isRunning } : s
      ),
    }));
  }, []);

  const handleCompleteSession = useCallback(
    (id: string) => {
      const completedAt = new Date().toISOString();

      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === id
            ? {
                ...s,
                status: 'completed',
                isRunning: false,
                remainingSeconds: 0,
                focusedSeconds: Math.max(
                  s.focusedSeconds,
                  Math.round(s.durationMinutes * 60 * 0.5)
                ),
                completedAt,
              }
            : s
        ),
      }));
      setUndoSnapshot(null);
      flashBanner('Đã khắc dấu hoàn tất phiên sâu — dữ liệu đã ghi vào Biên lai năng lượng.');
    },
    [flashBanner]
  );

  const handleExtendSession = useCallback((id: string, deltaMinutes: number) => {
    triggerTactileDetent(0.45, deltaMinutes > 0 ? 1.12 : 0.9);
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => {
        if (s.id !== id) return s;
        const nextDur = clampDuration(s.durationMinutes + deltaMinutes);
        const appliedDelta = nextDur - s.durationMinutes;
        const maxSec = nextDur * 60;
        const floorSec = Math.min(s.remainingSeconds, 60);
        const nextRem =
          s.status === 'planned' && s.focusedSeconds === 0
            ? maxSec
            : Math.max(floorSec, Math.min(maxSec, s.remainingSeconds + appliedDelta * 60));
        return {
          ...s,
          durationMinutes: nextDur,
          remainingSeconds: nextRem,
        };
      }),
    }));
  }, []);

  // --- Audio Handlers ---
  const handleUpdateAudio = useCallback((patch: Partial<AudioMixState>, fromGesture = false) => {
    if (fromGesture) userAudioGestureRef.current = true;
    setState((prev) => ({
      ...prev,
      audio: { ...prev.audio, ...patch },
    }));
  }, []);

  const handleUpdateChannel = useCallback((channel: AudioChannelId, value: number) => {
    userAudioGestureRef.current = true;
    setState((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        activePreset: null,
        channels: {
          ...prev.audio.channels,
          [channel]: value,
        },
      },
    }));
  }, []);

  const handleSelectAudioPreset = useCallback(
    (presetId: string) => {
      const found = SOUND_PRESETS.find((p) => p.id === presetId);
      if (!found) return;
      handleUpdateAudio(
        {
          isPlaying: true,
          binauralMode: found.binauralMode,
          channels: { ...found.channels },
          activePreset: found.id,
        },
        true
      );
      flashBanner(`Đã nạp bối cảnh âm thanh “${found.label}”.`);
    },
    [handleUpdateAudio, flashBanner]
  );

  // --- Thought Catcher Handlers ---
  const handleCaptureThought = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      triggerTactileDetent(0.5, 1.1);
      const newThought: CaughtThought = {
        id: makeId('th'),
        text: trimmed,
        createdAt: new Date().toISOString(),
        sessionContext: activeSession?.title,
        resolved: false,
      };
      setState((prev) => ({
        ...prev,
        thoughts: [newThought, ...prev.thoughts],
      }));
      setUndoSnapshot(null);
      flashBanner('Đã cất ý nghĩ vào hộp tạm — giữ nguyên mạch làm việc chính.');
    },
    [activeSession?.title, flashBanner]
  );

  const handleToggleThought = useCallback((id: string) => {
    triggerTactileDetent(0.35, 1.05);
    setState((prev) => ({
      ...prev,
      thoughts: prev.thoughts.map((t) =>
        t.id === id ? { ...t, resolved: !t.resolved } : t
      ),
    }));
  }, []);

  const handleDeleteThought = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      thoughts: prev.thoughts.filter((t) => t.id !== id),
    }));
  }, []);

  const handleClearResolvedThoughts = useCallback(() => {
    setState((prev) => ({
      ...prev,
      thoughts: prev.thoughts.filter((t) => !t.resolved),
    }));
  }, []);

  const handlePromoteThoughtToBoard = useCallback(
    (thought: CaughtThought) => {
      triggerTactileDetent(0.55, 1.14);
      const offset = (state.cards.length % 5) * 28;
      const isLong = thought.text.length > 46;
      const newCard: ScratchCard = {
        id: makeId('card'),
        type: 'note',
        title: isLong ? `${thought.text.slice(0, 44)}…` : thought.text,
        body: isLong ? thought.text : '',
        items: [],
        x: 48 + offset,
        y: 48 + offset,
        accent: 'ochre',
      };
      setState((prev) => ({
        ...prev,
        cards: [...prev.cards, newCard],
        thoughts: prev.thoughts.filter((t) => t.id !== thought.id),
      }));
      setUndoSnapshot(null);
      flashBanner('Đã chuyển ý nghĩ sang Bảng nháp không gian.');
    },
    [state.cards.length, flashBanner]
  );

  // --- Spatial Scratchpad Handlers ---
  const handleAddCard = useCallback(
    (type: ScratchCardType, parentCardId?: string) => {
      triggerTactileDetent(0.5, 1.08);
      const parent = parentCardId ? state.cards.find((c) => c.id === parentCardId) : undefined;
      const idxOffset = (state.cards.length % 4) * 24;

      const newCard: ScratchCard = {
        id: makeId('card'),
        type,
        title:
          type === 'checklist'
            ? 'Danh sách bước mới'
            : parent
              ? 'Nhánh ý tưởng con'
              : 'Ghi chú mới',
        body: '',
        items:
          type === 'checklist'
            ? [{ id: makeId('chk'), text: 'Bước thực hiện đầu tiên', done: false }]
            : [],
        x: parent ? parent.x + 384 : 48 + idxOffset,
        y: parent ? parent.y + 48 + idxOffset : 48 + idxOffset,
        accent: parent ? 'moss' : type === 'checklist' ? 'cobalt' : 'orange',
      };

      setState((prev) => ({
        ...prev,
        cards: [...prev.cards, newCard],
        links: parent
          ? [
              ...prev.links,
              {
                id: makeId('lnk'),
                fromId: parent.id,
                toId: newCard.id,
                label: 'nhánh',
              },
            ]
          : prev.links,
      }));
    },
    [state.cards]
  );

  const handleUpdateCard = useCallback((id: string, patch: Partial<ScratchCard>) => {
    setState((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  }, []);

  const handleDeleteCard = useCallback((id: string) => {
    triggerTactileDetent(0.4, 0.88);
    setState((prev) => ({
      ...prev,
      cards: prev.cards.filter((c) => c.id !== id),
      links: prev.links.filter((l) => l.fromId !== id && l.toId !== id),
    }));
  }, []);

  const handleAddLink = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return;
    setState((prev) => {
      const hasFrom = prev.cards.some((c) => c.id === fromId);
      const hasTo = prev.cards.some((c) => c.id === toId);
      if (!hasFrom || !hasTo) return prev;
      const exists = prev.links.some(
        (l) =>
          (l.fromId === fromId && l.toId === toId) ||
          (l.fromId === toId && l.toId === fromId)
      );
      if (exists) return prev;
      return {
        ...prev,
        links: [
          ...prev.links,
          { id: makeId('lnk'), fromId, toId, label: 'liên kết' },
        ],
      };
    });
  }, []);

  const handleUpdateLinkLabel = useCallback((linkId: string, label: string) => {
    setState((prev) => ({
      ...prev,
      links: prev.links.map((l) => (l.id === linkId ? { ...l, label } : l)),
    }));
  }, []);

  const handleDeleteLink = useCallback((linkId: string) => {
    setState((prev) => ({
      ...prev,
      links: prev.links.filter((l) => l.id !== linkId),
    }));
  }, []);

  const handleAutoArrangeCards = useCallback(() => {
    triggerTactileDetent(0.5, 1.12);
    setState((prev) => {
      if (prev.links.length === 0) {
        return {
          ...prev,
          cards: prev.cards.map((c, idx) => ({
            ...c,
            x: 32 + (idx % 2) * 400,
            y: 32 + Math.floor(idx / 2) * 316,
          })),
        };
      }

      // Mind-map topological column layout so patch cables route cleanly across open 132px channels
      const cardIds = new Set(prev.cards.map((c) => c.id));
      const outgoing = new Map<string, string[]>();
      const inDegree = new Map<string, number>();
      for (const c of prev.cards) {
        outgoing.set(c.id, []);
        inDegree.set(c.id, 0);
      }
      for (const l of prev.links) {
        if (cardIds.has(l.fromId) && cardIds.has(l.toId)) {
          outgoing.get(l.fromId)!.push(l.toId);
          inDegree.set(l.toId, (inDegree.get(l.toId) ?? 0) + 1);
        }
      }

      const depth = new Map<string, number>();
      const queue: string[] = [];
      for (const c of prev.cards) {
        if ((inDegree.get(c.id) ?? 0) === 0) {
          depth.set(c.id, 0);
          queue.push(c.id);
        }
      }
      // Handle pure cycles gracefully by seeding first unvisited card at col 0
      if (queue.length === 0 && prev.cards[0]) {
        depth.set(prev.cards[0].id, 0);
        queue.push(prev.cards[0].id);
      }

      while (queue.length > 0) {
        const cur = queue.shift()!;
        const curDepth = depth.get(cur) ?? 0;
        for (const nxt of outgoing.get(cur) ?? []) {
          if (!depth.has(nxt)) {
            depth.set(nxt, Math.min(3, curDepth + 1));
            queue.push(nxt);
          }
        }
      }

      const colRows = new Map<number, number>();
      return {
        ...prev,
        cards: prev.cards.map((c) => {
          const col = depth.get(c.id) ?? 0;
          const row = colRows.get(col) ?? 0;
          colRows.set(col, row + 1);
          return {
            ...c,
            x: 32 + col * 400,
            y: 32 + row * 316,
          };
        }),
      };
    });
  }, []);

  const handleExportBackup = useCallback(() => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `solstice-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setUndoSnapshot(null);
    flashBanner('Đã xuất tệp sao lưu cục bộ (.json).');
  }, [state, flashBanner]);

  const handleImportBackup = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed: unknown = JSON.parse(String(reader.result ?? ''));
          if (
            typeof parsed !== 'object' ||
            parsed === null ||
            (parsed as Record<string, unknown>).schemaVersion !== 1
          ) {
            flashBanner('Tệp JSON không đúng định dạng sao lưu của SOLSTICE.');
            return;
          }
          const hydrated = validateAndHydrateState(parsed);
          prevCompletedIdsRef.current = new Set(
            hydrated.sessions.filter((s) => s.status === 'completed').map((s) => s.id)
          );
          setUndoSnapshot(state);
          setState(hydrated);
          setCelebration(null);
          flashBanner('Đã khôi phục toàn bộ bàn làm việc từ tệp sao lưu.', 6000);
        } catch {
          flashBanner('Không thể đọc tệp JSON — vui lòng kiểm tra lại định dạng tệp.');
        }
      };
      reader.readAsText(file);
    },
    [state, flashBanner]
  );

  const handleResetWorkspace = () => {
    triggerTactileDetent(0.6, 0.9);
    if (!isResetArmed) {
      setIsResetArmed(true);
      if (resetArmTimerRef.current !== null) {
        window.clearTimeout(resetArmTimerRef.current);
      }
      resetArmTimerRef.current = window.setTimeout(() => {
        setIsResetArmed(false);
        resetArmTimerRef.current = null;
      }, 4000);
      return;
    }

    if (resetArmTimerRef.current !== null) {
      window.clearTimeout(resetArmTimerRef.current);
      resetArmTimerRef.current = null;
    }
    setIsResetArmed(false);
    setUndoSnapshot(state);
    const fresh = createInitialSolsticeState();
    prevCompletedIdsRef.current = new Set(
      fresh.sessions.filter((s) => s.status === 'completed').map((s) => s.id)
    );
    setState(fresh);
    setPreviewMinutes(null);
    setCelebration(null);
    flashBanner('Đã đặt lại bàn làm việc về cấu hình mẫu ban đầu.', 8000);
  };

  const handleUndoReset = () => {
    if (!undoSnapshot) return;
    triggerTactileDetent(0.55, 1.15);
    prevCompletedIdsRef.current = new Set(
      undoSnapshot.sessions.filter((s) => s.status === 'completed').map((s) => s.id)
    );
    setState(undoSnapshot);
    setUndoSnapshot(null);
    flashBanner('Đã hoàn tác — khôi phục nguyên vẹn dữ liệu trước đó.');
  };

  // --- Floating Mini Window ---
  const handleCloseFloating = useCallback(() => {
    const activePip = pipWindow ?? window.documentPictureInPicture?.window ?? null;
    if (activePip && !activePip.closed) {
      activePip.close();
    }
    setPipWindow(null);
    setIsFloatingOpen(false);
  }, [pipWindow]);

  const handleToggleFloating = useCallback(async () => {
    if (pipOpeningRef.current) return;
    triggerTactileDetent(0.55, 1.05);
    if (isFloatingOpen || window.documentPictureInPicture?.window) {
      handleCloseFloating();
      return;
    }

    if (window.documentPictureInPicture) {
      pipOpeningRef.current = true;
      try {
        const win = await window.documentPictureInPicture.requestWindow({
          width: 344,
          height: 224,
        });
        win.document.title = 'SOLSTICE Mini';
        win.document.documentElement.lang = 'vi';
        win.document.documentElement.dataset.theme = 'studio';
        win.document.body.style.margin = '0';
        win.document.body.style.background = '#101214';

        Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).forEach(
          (node) => {
            if (node instanceof HTMLLinkElement && node.href) {
              const link = win.document.createElement('link');
              link.rel = 'stylesheet';
              link.href = node.href;
              win.document.head.appendChild(link);
            } else {
              win.document.head.appendChild(node.cloneNode(true));
            }
          }
        );

        setPipWindow(win);
        setIsFloatingOpen(true);
        return;
      } catch {
        // Fallback smoothly to in-page floating mini HUD
      } finally {
        pipOpeningRef.current = false;
      }
    }

    setPipWindow(null);
    setIsFloatingOpen(true);
  }, [isFloatingOpen, handleCloseFloating]);

  // Global Keyboard Shortcuts:
  // - Ctrl+K / Cmd+K / Alt+N -> Instant Thought Catcher (preserves muscle memory & tests)
  // - Ctrl+J / Cmd+J / Ctrl+Shift+K / '/' -> Command Palette
  // - '?' -> Interactive Guided Tour
  // - Alt+S -> Toggle Audio Engine
  // - Alt+L -> Lock or Pause/Resume Primary Session
  // - Alt+R -> Energy Receipt
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;

      if (isCtrlOrMeta && e.shiftKey && key === 'k') {
        e.preventDefault();
        setIsThoughtModalOpen(false);
        setIsReceiptOpen(false);
        setIsCommandPaletteOpen((open) => !open);
        return;
      }

      if ((isCtrlOrMeta && key === 'k') || (e.altKey && key === 'n')) {
        e.preventDefault();
        setIsCommandPaletteOpen(false);
        setIsReceiptOpen(false);
        setIsThoughtModalOpen((open) => !open);
        return;
      }

      if (isCtrlOrMeta && key === 'j') {
        e.preventDefault();
        setIsThoughtModalOpen(false);
        setIsReceiptOpen(false);
        setIsCommandPaletteOpen((open) => !open);
        return;
      }

      if (e.altKey && key === 's') {
        e.preventDefault();
        handleUpdateAudio({ isPlaying: !state.audio.isPlaying }, true);
        return;
      }

      if (e.altKey && key === 'r') {
        e.preventDefault();
        setIsThoughtModalOpen(false);
        setIsCommandPaletteOpen(false);
        setIsReceiptOpen((open) => !open);
        return;
      }

      if (e.altKey && key === 'l') {
        e.preventDefault();
        if (primaryMiniSession && primaryMiniSession.status !== 'completed') {
          if (primaryMiniSession.status === 'active') {
            handleToggleRunTimer(primaryMiniSession.id);
          } else {
            handleToggleLockSession(primaryMiniSession.id);
          }
        }
        return;
      }

      // Single-key shortcuts only fire when not typing inside inputs or when no modal is open
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable || isThoughtModalOpen || isCommandPaletteOpen || isReceiptOpen) {
        return;
      }

      if (e.key === '/' && !isCtrlOrMeta && !e.altKey) {
        e.preventDefault();
        setIsCommandPaletteOpen(true);
      } else if (e.key === '?' && !isCtrlOrMeta && !e.altKey) {
        e.preventDefault();
        handleToggleTour();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    state.audio.isPlaying,
    primaryMiniSession,
    isThoughtModalOpen,
    isCommandPaletteOpen,
    isReceiptOpen,
    handleUpdateAudio,
    handleToggleRunTimer,
    handleToggleLockSession,
    handleToggleTour,
  ]);

  // Guided Tour Steps
  const tourSteps: GuidedTourStep[] = [
    {
      id: 'hero',
      title: 'Vòm quang học mặt trời & khí quyển sống',
      description:
        'Kéo ngang trực tiếp trên bầu trời 24h hoặc chạm các mốc Bình minh / Đỉnh sáng / Đêm sâu để biến đổi ánh sáng toàn bộ bàn làm việc.',
      actionLabel: 'Thử bình minh 06:30',
      onTriggerDemo: () => setPreviewMinutes(390),
    },
    {
      id: 'circadian',
      title: 'Đồng hồ Heliodon 24h & khóa đơn nhiệm',
      description:
        'Kéo cung phiên khớp vào giờ vàng sinh học, nháy đúp lên vành đồng hồ để tạo phiên mới, và khóa cứng 1 mục tiêu duy nhất.',
      actionLabel: 'Soi đỉnh sáng 09:45',
      onTriggerDemo: () => setPreviewMinutes(585),
    },
    {
      id: 'synth',
      title: 'Bàn cảm ứng phối âm 2D & sóng giao thoa XY',
      description:
        'Kéo hạt từ tính trên bàn 2D để xoay đồng loạt 4 núm cơ học; chạm màn hình OLED để chuyển sang phổ tần hoặc giao thoa Lissajous.',
      actionLabel: 'Kích hoạt mẫu âm',
      onTriggerDemo: () => handleSelectAudioPreset('night-rain'),
    },
    {
      id: 'workbench',
      title: 'Dây nối sơ đồ tư duy có quán tính & Bảng lệnh nhanh',
      description:
        'Kéo thẻ với lực quán tính và vạch căn từ tính, nối dây tư duy trực tiếp, bấm Ctrl+K bắt ý nghĩ hoặc phím / mở Bảng lệnh.',
      actionLabel: 'Mở bảng lệnh',
      onTriggerDemo: () => setIsCommandPaletteOpen(true),
    },
  ];

  const activeTourBay: TourTargetBay | null = isTourOpen
    ? (TOUR_BAY_ORDER[tourStepIndex] ?? null)
    : null;

  // Command Palette Items
  const paletteCommands = useMemo<PaletteCommandItem[]>(
    () => [
      {
        id: 'thought-catcher',
        group: 'TẬP TRUNG',
        label: 'Mở Hộp bắt ý nghĩ tức thời',
        keywords: 'bat y nghi thought catcher viec vat xao nhang',
        shortcut: 'Ctrl+K',
        onSelect: () => setIsThoughtModalOpen(true),
      },
      {
        id: 'lock-or-toggle-session',
        group: 'PHIÊN SÂU',
        label: activeSession
          ? activeSession.isRunning
            ? 'Tạm dừng đồng hồ phiên đang khóa'
            : 'Tiếp tục đếm phiên đang khóa'
          : 'Khóa mục tiêu & bắt đầu phiên đang chọn',
        keywords: 'khoa muc tieu bat dau tam dung focus lock timer',
        shortcut: 'Alt+L',
        onSelect: () => {
          if (!primaryMiniSession || primaryMiniSession.status === 'completed') return;
          if (primaryMiniSession.status === 'active') {
            handleToggleRunTimer(primaryMiniSession.id);
          } else {
            handleToggleLockSession(primaryMiniSession.id);
          }
        },
      },
      {
        id: 'complete-active-session',
        group: 'PHIÊN SÂU',
        label: 'Khắc dấu hoàn thành phiên đang chọn',
        keywords: 'hoan thanh xong phien complete stamp',
        onSelect: () => {
          const target = activeSession ?? primaryMiniSession;
          if (target && target.status !== 'completed') {
            handleCompleteSession(target.id);
          }
        },
      },
      {
        id: 'add-golden-session',
        group: 'PHIÊN SÂU',
        label: 'Thêm phiên 90 phút vào Đỉnh tỉnh táo sáng (09:00)',
        keywords: 'them phien moi 90 phut dinh sang gio vang',
        onSelect: () => handleAddSession(90, 540),
      },
      {
        id: 'theme-auto',
        group: 'ÁNH SÁNG',
        label: 'Chuyển chế độ ánh sáng: Theo nắng tự nhiên',
        keywords: 'theo nang tu dong auto circadian',
        onSelect: () => handleChangeLightingMode('auto'),
      },
      {
        id: 'theme-daylight',
        group: 'ÁNH SÁNG',
        label: 'Chuyển chế độ ánh sáng: Bàn sáng Braun',
        keywords: 'ban sang daylight light braun',
        onSelect: () => handleChangeLightingMode('daylight'),
      },
      {
        id: 'theme-studio',
        group: 'ÁNH SÁNG',
        label: 'Chuyển chế độ ánh sáng: Phòng tối OLED',
        keywords: 'phong toi studio dark night oled',
        onSelect: () => handleChangeLightingMode('studio'),
      },
      {
        id: 'sky-dawn',
        group: 'BẦU TRỜI 24H',
        label: 'Quét bầu trời tới Bình minh (06:30)',
        keywords: 'binh minh dawn mat troi moc 06:30',
        onSelect: () => setPreviewMinutes(390),
      },
      {
        id: 'sky-afternoon',
        group: 'BẦU TRỜI 24H',
        label: 'Quét bầu trời tới Hoàng hôn tổng hợp (17:30)',
        keywords: 'hoang hon chieu muon sunset 17:30',
        onSelect: () => setPreviewMinutes(1050),
      },
      {
        id: 'sky-night',
        group: 'BẦU TRỜI 24H',
        label: 'Quét bầu trời tới Đêm sao tĩnh lặng (22:30)',
        keywords: 'dem sau sao trang midnight night 22:30',
        onSelect: () => setPreviewMinutes(1350),
      },
      {
        id: 'sky-realtime',
        group: 'BẦU TRỜI 24H',
        label: 'Đồng bộ lại đúng giờ mặt trời thực tế',
        keywords: 've gio thuc real time reset sun',
        onSelect: () => setPreviewMinutes(null),
      },
      {
        id: 'audio-toggle',
        group: 'ÂM THANH DSP',
        label: state.audio.isPlaying ? 'Tắt bàn tổng hợp âm thanh' : 'Kích hoạt bàn tổng hợp âm thanh',
        keywords: 'bat tat am thanh sound audio mute play',
        shortcut: 'Alt+S',
        onSelect: () => handleUpdateAudio({ isPlaying: !state.audio.isPlaying }, true),
      },
      {
        id: 'preset-night-rain',
        group: 'ÂM THANH DSP',
        label: 'Nạp bối cảnh âm: Mưa đêm & đĩa than ấm',
        keywords: 'mua dem rain vinyl',
        onSelect: () => handleSelectAudioPreset('night-rain'),
      },
      {
        id: 'preset-deep-lock',
        group: 'ÂM THANH DSP',
        label: 'Nạp bối cảnh âm: Tập trung sâu (Sóng Beta 14Hz)',
        keywords: 'tap trung sau beta binaural',
        onSelect: () => handleSelectAudioPreset('deep-lock'),
      },
      {
        id: 'preset-morning-cafe',
        group: 'ÂM THANH DSP',
        label: 'Nạp bối cảnh âm: Quán sáng & không gian ấm',
        keywords: 'quan sang ca phe cafe',
        onSelect: () => handleSelectAudioPreset('morning-cafe'),
      },
      {
        id: 'board-add-note',
        group: 'BẢNG NHÁP',
        label: 'Tạo thẻ ghi chú mới trên Bảng nháp không gian',
        keywords: 'them the ghi chu note scratchpad',
        onSelect: () => handleAddCard('note'),
      },
      {
        id: 'board-arrange',
        group: 'BẢNG NHÁP',
        label: 'Sắp xếp gọn toàn bộ thẻ trên lưới tọa độ',
        keywords: 'sap xep gon can chinh auto arrange grid',
        onSelect: handleAutoArrangeCards,
      },
      {
        id: 'open-receipt',
        group: 'TỔNG KẾT',
        label: 'Mở Biên lai năng lượng & tải ảnh PNG sắc nét',
        keywords: 'bien lai ngay phieu tong ket png in receipt',
        shortcut: 'Alt+R',
        onSelect: () => setIsReceiptOpen(true),
      },
      {
        id: 'replay-tour',
        group: 'TRỢ GIÚP',
        label: 'Mở lại Hướng dẫn tương tác 4 bước',
        keywords: 'huong dan tour tro giup',
        shortcut: '?',
        onSelect: () => {
          setTourStepIndex(0);
          setIsTourOpen(true);
        },
      },
    ],
    [
      activeSession,
      primaryMiniSession,
      state.audio.isPlaying,
      handleToggleRunTimer,
      handleToggleLockSession,
      handleCompleteSession,
      handleAddSession,
      handleChangeLightingMode,
      handleUpdateAudio,
      handleSelectAudioPreset,
      handleAddCard,
      handleAutoArrangeCards,
    ]
  );

  const unresolvedThoughtsCount = state.thoughts.filter((t) => !t.resolved).length;

  return (
    <div
      className="solstice-desk-shell"
      style={
        {
          '--solar-ambient': circadian.ambientGlow,
          ...(state.lightingMode === 'auto' && resolvedTheme === 'daylight'
            ? { '--chassis-bg': circadian.chassisTint }
            : {}),
        } as React.CSSProperties
      }
    >
      <a href="#solstice-main" className="skip-link no-print">
        Chuyển thẳng tới bàn điều phối chính
      </a>

      <div className="solstice-chassis">
        <HeaderChassis
          circadian={circadian}
          isPreviewTime={previewMinutes !== null}
          onResetPreviewTime={() => setPreviewMinutes(null)}
          lightingMode={state.lightingMode}
          onChangeLightingMode={handleChangeLightingMode}
          unresolvedThoughtsCount={unresolvedThoughtsCount}
          onOpenThoughtCatcher={() => setIsThoughtModalOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          isTourOpen={isTourOpen}
          onToggleTour={handleToggleTour}
          isFloatingOpen={isFloatingOpen}
          onToggleFloating={() => void handleToggleFloating()}
          onOpenReceipt={() => setIsReceiptOpen(true)}
        />

        <GuidedTourBanner
          isOpen={isTourOpen}
          stepIndex={tourStepIndex}
          steps={tourSteps}
          onStepChange={setTourStepIndex}
          onDismiss={handleDismissTour}
        />

        {statusBanner && (
          <div
            role="status"
            aria-live="polite"
            className="status-telemetry-bar no-print"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="status-telemetry-dot" aria-hidden="true" />
              <span>{statusBanner}</span>
            </div>

            {undoSnapshot && (
              <button
                type="button"
                onClick={handleUndoReset}
                className="status-undo-btn"
              >
                <Undo2 size={12} aria-hidden="true" />
                <span>Hoàn tác</span>
              </button>
            )}
          </div>
        )}

        {/* Signature Interactive Hero Stage: 24h Celestial Horizon & Audio-Reactive Sky */}
        <CelestialHero
          circadian={circadian}
          lightingMode={state.lightingMode}
          previewMinutes={previewMinutes}
          onChangePreviewMinutes={setPreviewMinutes}
          sessions={state.sessions}
          selectedSessionId={state.selectedSessionId}
          onSelectSession={handleSelectSession}
          audio={state.audio}
          onQuickToggleAudio={() =>
            handleUpdateAudio({ isPlaying: !state.audio.isPlaying }, true)
          }
          isTourSpotlight={activeTourBay === 'hero'}
        />

        <main id="solstice-main" className="chassis-grid no-print">
          <CircadianArc
            circadian={circadian}
            previewMinutes={previewMinutes}
            onChangePreviewMinutes={setPreviewMinutes}
            sessions={state.sessions}
            selectedSessionId={state.selectedSessionId}
            onSelectSession={handleSelectSession}
            onUpdateSession={handleUpdateSession}
            onAddSession={handleAddSession}
            onDeleteSession={handleDeleteSession}
            onToggleLockSession={handleToggleLockSession}
            onToggleRunTimer={handleToggleRunTimer}
            onCompleteSession={handleCompleteSession}
            onExtendSession={handleExtendSession}
            completionPulseKey={completionPulseKey}
            isTourSpotlight={activeTourBay === 'circadian'}
          />

          <SoundSynth
            audio={state.audio}
            onUpdateAudio={handleUpdateAudio}
            onUpdateChannel={handleUpdateChannel}
            isTourSpotlight={activeTourBay === 'synth'}
          />

          <section
            className={`module-bay module-bay--workbench ${
              activeTourBay === 'workbench' ? 'is-tour-spotlight' : ''
            }`}
            aria-labelledby="bay-workbench-heading"
          >
            <div className="bay-header">
              <div className="bay-title-group">
                <h2 id="bay-workbench-heading" className="bay-title">
                  Hộp bắt ý nghĩ &amp; bảng nháp sơ đồ tư duy
                </h2>
                <p className="bay-caption">
                  Mọi thẻ ghi chú, bước triển khai và dây nối tư duy lưu tự động 100% trên thiết bị — kéo thẻ với quán tính mượt, tự bắt vạch căn hàng.
                </p>
              </div>

              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {isResetArmed && (
                  <button
                    type="button"
                    className="hw-key hw-key--compact"
                    onClick={() => setIsResetArmed(false)}
                  >
                    <span>Hủy</span>
                  </button>
                )}
                <button
                  type="button"
                  className={`hw-key hw-key--compact ${isResetArmed ? 'hw-key--orange' : ''}`}
                  onClick={handleResetWorkspace}
                  title="Khôi phục dữ liệu mẫu ban đầu của bàn làm việc"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>{isResetArmed ? 'Xác nhận đặt lại?' : 'Đặt lại bàn mẫu'}</span>
                </button>
              </div>
            </div>

            <div className={`workbench-split ${isBoardExpanded ? 'is-expanded' : ''}`}>
              <ThoughtTray
                thoughts={state.thoughts}
                onAddThought={handleCaptureThought}
                onToggleThought={handleToggleThought}
                onDeleteThought={handleDeleteThought}
                onPromoteToBoard={handlePromoteThoughtToBoard}
                onClearResolved={handleClearResolvedThoughts}
              />

              <SpatialScratchpad
                cards={state.cards}
                links={state.links}
                isExpanded={isBoardExpanded}
                onToggleExpand={() => setIsBoardExpanded((v) => !v)}
                onAddCard={handleAddCard}
                onUpdateCard={handleUpdateCard}
                onDeleteCard={handleDeleteCard}
                onAddLink={handleAddLink}
                onUpdateLinkLabel={handleUpdateLinkLabel}
                onDeleteLink={handleDeleteLink}
                onAutoArrange={handleAutoArrangeCards}
                onExportBackup={handleExportBackup}
                onImportBackup={handleImportBackup}
              />
            </div>
          </section>
        </main>
      </div>

      <ThoughtCatcherModal
        isOpen={isThoughtModalOpen}
        activeSessionTitle={activeSession?.title}
        onClose={handleCloseThoughtModal}
        onCaptureThought={handleCaptureThought}
      />

      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        commands={paletteCommands}
        onClose={handleCloseCommandPalette}
      />

      <EnergyReceiptModal
        isOpen={isReceiptOpen}
        state={state}
        onUpdateDailyNote={handleUpdateDailyNote}
        onClose={handleCloseReceipt}
      />

      <CompletionSealToast
        celebration={celebration}
        offsetAboveMini={isFloatingOpen && !pipWindow}
        onOpenReceipt={handleOpenReceipt}
        onDismiss={handleDismissCelebration}
      />

      <FloatingMiniController
        isOpen={isFloatingOpen}
        pipWindow={pipWindow}
        onClose={handleCloseFloating}
        session={primaryMiniSession}
        onToggleSessionPlay={() => {
          if (!primaryMiniSession || primaryMiniSession.status === 'completed') return;
          if (primaryMiniSession.status === 'active') {
            handleToggleRunTimer(primaryMiniSession.id);
          } else {
            handleToggleLockSession(primaryMiniSession.id);
          }
        }}
        onCompleteSession={() => {
          if (!primaryMiniSession || primaryMiniSession.status !== 'active') return;
          handleCompleteSession(primaryMiniSession.id);
        }}
        audio={state.audio}
        onToggleAudio={() =>
          handleUpdateAudio({ isPlaying: !state.audio.isPlaying }, true)
        }
        onQuickThought={handleCaptureThought}
      />
    </div>
  );
}

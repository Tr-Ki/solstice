import type { CardAccent, ScratchCard, SessionStatus, SolsticeState, WorkSession } from '../types/solstice';
import { snapToQuarterHour } from './circadian';

export const STORAGE_KEY = 'solstice.field-desk.v1';

export function createInitialSolsticeState(now = new Date()): SolsticeState {
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const nextSlot = snapToQuarterHour(currentMinutes + 15);

  // Place default sessions intelligently: morning peak, an upcoming or current slot, and afternoon synthesis slot
  const morningSlot = 540; // 09:00
  const afternoonSlot = 990; // 16:30
  const primaryStart =
    Math.abs(nextSlot - morningSlot) > 120 && Math.abs(nextSlot - afternoonSlot) > 120
      ? nextSlot
      : 540;

  const secondaryStart = primaryStart === 540 ? 990 : 540;

  return {
    schemaVersion: 1,
    lightingMode: 'auto',
    selectedSessionId: 'sess-primary',
    sessions: [
      {
        id: 'sess-primary',
        title: 'Hoàn thiện kiến trúc cốt lõi & kiểm thử luồng chính',
        startMinutes: primaryStart,
        durationMinutes: 90,
        status: 'planned',
        remainingSeconds: 90 * 60,
        isRunning: false,
        focusedSeconds: 0,
      },
      {
        id: 'sess-secondary',
        title: 'Tổng hợp tài liệu thiết kế & rà soát biên bản kỹ thuật',
        startMinutes: secondaryStart,
        durationMinutes: 60,
        status: 'planned',
        remainingSeconds: 60 * 60,
        isRunning: false,
        focusedSeconds: 0,
      },
      {
        id: 'sess-review',
        title: 'Đọc sâu nghiên cứu & phác thảo sơ đồ tuần mới',
        startMinutes: 810, // 13:30
        durationMinutes: 45,
        status: 'completed',
        remainingSeconds: 0,
        isRunning: false,
        focusedSeconds: 45 * 60,
        completedAt: new Date(now.getTime() - 3600 * 1000).toISOString(),
      },
    ],
    audio: {
      isPlaying: false,
      masterVolume: 76,
      tactileClicks: true,
      binauralMode: 'beta',
      channels: {
        rain: 42,
        binaural: 58,
        cafe: 18,
        vinyl: 26,
      },
      activePreset: 'deep-lock',
    },
    thoughts: [
      {
        id: 'th-1',
        text: 'Phản hồi email xác nhận lịch họp sản phẩm chiều thứ Năm',
        createdAt: new Date(now.getTime() - 25 * 60 * 1000).toISOString(),
        sessionContext: 'Kiến trúc cốt lõi',
        resolved: false,
      },
      {
        id: 'th-2',
        text: 'Kiểm tra dung lượng sao lưu ổ cứng cục bộ cuối tuần',
        createdAt: new Date(now.getTime() - 55 * 60 * 1000).toISOString(),
        resolved: false,
      },
    ],
    cards: [
      {
        id: 'card-root',
        type: 'note',
        title: 'Trục mục tiêu hôm nay',
        body: 'Giữ toàn bộ sự chú ý vào một đầu việc duy nhất trong mỗi phiên 90 phút. Mọi việc vặt phát sinh đẩy hết sang Hộp bắt ý nghĩ (Ctrl+K).',
        items: [],
        x: 32,
        y: 64,
        accent: 'orange',
      },
      {
        id: 'card-steps',
        type: 'checklist',
        title: 'Danh sách bước triển khai',
        body: '',
        items: [
          { id: 'chk-1', text: 'Khóa mục tiêu phiên sáng trên vòng cung 24h', done: true },
          { id: 'chk-2', text: 'Cân chỉnh sóng tập trung Beta 14Hz vừa ngưỡng nghe', done: true },
          { id: 'chk-3', text: 'Hoàn tất bản dựng đầu tiên không mở tab mạng xã hội', done: false },
          { id: 'chk-4', text: 'Kết xuất Biên lai năng lượng cuối ngày', done: false },
        ],
        x: 432,
        y: 24,
        accent: 'cobalt',
      },
      {
        id: 'card-branch',
        type: 'note',
        title: 'Nguyên tắc chống phân mảnh',
        body: 'Chỉ xử lý các mục trong hộp tạm vào vùng trũng sinh học đầu giờ chiều (13:30–14:45).',
        items: [],
        x: 432,
        y: 348,
        accent: 'moss',
      },
    ],
    links: [
      {
        id: 'lnk-1',
        fromId: 'card-root',
        toId: 'card-steps',
        label: 'triển khai',
      },
      {
        id: 'lnk-2',
        fromId: 'card-root',
        toId: 'card-branch',
        label: 'bảo vệ nhịp',
      },
    ],
    dailyNote: 'Ưu tiên chiều sâu hơn số lượng đầu việc.',
  };
}

function isValidObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function validateAndHydrateState(raw: unknown, fallbackNow = new Date()): SolsticeState {
  const fallback = createInitialSolsticeState(fallbackNow);
  if (!isValidObject(raw) || raw.schemaVersion !== 1) {
    return fallback;
  }

  try {
    const lightingMode =
      raw.lightingMode === 'auto' || raw.lightingMode === 'daylight' || raw.lightingMode === 'studio'
        ? raw.lightingMode
        : fallback.lightingMode;

    let seenActive = false;
    const sessions: WorkSession[] = Array.isArray(raw.sessions)
      ? raw.sessions
          .filter(isValidObject)
          .map((s, index) => {
            const durationMinutes =
              typeof s.durationMinutes === 'number' && Number.isFinite(s.durationMinutes)
                ? Math.max(15, Math.min(240, Math.round(s.durationMinutes)))
                : 45;
            let status: SessionStatus =
              s.status === 'planned' || s.status === 'active' || s.status === 'completed'
                ? s.status
                : 'planned';
            if (status === 'active') {
              if (seenActive) {
                status = 'planned';
              } else {
                seenActive = true;
              }
            }
            const maxSeconds = durationMinutes * 60;
            const rawRem =
              typeof s.remainingSeconds === 'number' && Number.isFinite(s.remainingSeconds)
                ? Math.max(0, Math.floor(s.remainingSeconds))
                : maxSeconds;
            const remainingSeconds =
              status === 'completed'
                ? 0
                : rawRem > 0
                  ? Math.min(maxSeconds, rawRem)
                  : maxSeconds;

            return {
              id: typeof s.id === 'string' && s.id ? s.id : `sess-${index}`,
              title: typeof s.title === 'string' ? s.title : 'Phiên làm việc sâu',
              startMinutes:
                typeof s.startMinutes === 'number' && Number.isFinite(s.startMinutes)
                  ? ((Math.round(s.startMinutes) % 1440) + 1440) % 1440
                  : 540,
              durationMinutes,
              status,
              remainingSeconds,
              // Always resume paused after reload so timers never silently drain offline
              isRunning: false,
              focusedSeconds:
                typeof s.focusedSeconds === 'number' && Number.isFinite(s.focusedSeconds)
                  ? Math.max(0, Math.floor(s.focusedSeconds))
                  : 0,
              completedAt:
                status === 'completed' && typeof s.completedAt === 'string'
                  ? s.completedAt
                  : undefined,
            };
          })
      : fallback.sessions;

    const rawAudio = isValidObject(raw.audio) ? raw.audio : {};
    const rawChannels = isValidObject(rawAudio.channels) ? rawAudio.channels : {};
    const clampPct = (v: unknown, def: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : def;

    const audio = {
      // Never auto-blast audio on reload without explicit user click
      isPlaying: false,
      masterVolume: clampPct(rawAudio.masterVolume, fallback.audio.masterVolume),
      tactileClicks:
        typeof rawAudio.tactileClicks === 'boolean' ? rawAudio.tactileClicks : fallback.audio.tactileClicks,
      binauralMode:
        rawAudio.binauralMode === 'alpha' || rawAudio.binauralMode === 'beta' || rawAudio.binauralMode === 'theta'
          ? rawAudio.binauralMode
          : fallback.audio.binauralMode,
      channels: {
        rain: clampPct(rawChannels.rain, fallback.audio.channels.rain),
        binaural: clampPct(rawChannels.binaural, fallback.audio.channels.binaural),
        cafe: clampPct(rawChannels.cafe, fallback.audio.channels.cafe),
        vinyl: clampPct(rawChannels.vinyl, fallback.audio.channels.vinyl),
      },
      activePreset:
        typeof rawAudio.activePreset === 'string' || rawAudio.activePreset === null
          ? rawAudio.activePreset
          : fallback.audio.activePreset,
    };

    const thoughts = Array.isArray(raw.thoughts)
      ? raw.thoughts.filter(isValidObject).map((t, idx) => ({
          id: typeof t.id === 'string' && t.id ? t.id : `th-${idx}`,
          text: typeof t.text === 'string' ? t.text : '',
          createdAt: typeof t.createdAt === 'string' ? t.createdAt : fallbackNow.toISOString(),
          sessionContext: typeof t.sessionContext === 'string' ? t.sessionContext : undefined,
          resolved: Boolean(t.resolved),
        }))
      : fallback.thoughts;

    const cards: ScratchCard[] = Array.isArray(raw.cards)
      ? raw.cards.filter(isValidObject).map((c, idx) => {
          const accent: CardAccent =
            c.accent === 'orange' || c.accent === 'ochre' || c.accent === 'cobalt' || c.accent === 'moss'
              ? c.accent
              : 'orange';
          return {
            id: typeof c.id === 'string' && c.id ? c.id : `card-${idx}`,
            type: c.type === 'checklist' ? 'checklist' : 'note',
            title: typeof c.title === 'string' ? c.title : 'Ghi chú',
            body: typeof c.body === 'string' ? c.body : '',
            items: Array.isArray(c.items)
              ? c.items.filter(isValidObject).map((it, j) => ({
                  id: typeof it.id === 'string' && it.id ? it.id : `item-${idx}-${j}`,
                  text: typeof it.text === 'string' ? it.text : '',
                  done: Boolean(it.done),
                }))
              : [],
            x: typeof c.x === 'number' && Number.isFinite(c.x) ? Math.max(0, Math.round(c.x)) : 24,
            y: typeof c.y === 'number' && Number.isFinite(c.y) ? Math.max(0, Math.round(c.y)) : 24,
            accent,
          };
        })
      : fallback.cards;

    const cardIds = new Set(cards.map((c) => c.id));
    const links = Array.isArray(raw.links)
      ? raw.links
          .filter(isValidObject)
          .map((l, idx) => ({
            id: typeof l.id === 'string' && l.id ? l.id : `lnk-${idx}`,
            fromId: typeof l.fromId === 'string' ? l.fromId : '',
            toId: typeof l.toId === 'string' ? l.toId : '',
            label: typeof l.label === 'string' ? l.label : '',
          }))
          .filter((l) => l.fromId !== l.toId && cardIds.has(l.fromId) && cardIds.has(l.toId))
      : fallback.links;

    const selectedSessionId =
      typeof raw.selectedSessionId === 'string' && sessions.some((s) => s.id === raw.selectedSessionId)
        ? raw.selectedSessionId
        : (sessions[0]?.id ?? null);

    return {
      schemaVersion: 1,
      lightingMode,
      selectedSessionId,
      sessions,
      audio,
      thoughts,
      cards,
      links,
      dailyNote: typeof raw.dailyNote === 'string' ? raw.dailyNote : fallback.dailyNote,
    };
  } catch {
    return fallback;
  }
}

export function loadSolsticeState(now = new Date()): SolsticeState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialSolsticeState(now);
  }
  try {
    const rawText = window.localStorage.getItem(STORAGE_KEY);
    if (!rawText) return createInitialSolsticeState(now);
    const parsed: unknown = JSON.parse(rawText);
    return validateAndHydrateState(parsed, now);
  } catch {
    return createInitialSolsticeState(now);
  }
}

export function saveSolsticeState(state: SolsticeState): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

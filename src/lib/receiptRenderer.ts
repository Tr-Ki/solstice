import type { SolsticeState } from '../types/solstice';
import {
  computeCircadianEnergy,
  computeSessionAlignment,
  formatMinutesToClock,
  isMinuteWithinSession,
} from './circadian';

export interface EnergyReceiptSummary {
  serialCode: string;
  dateFormatted: string;
  totalFocusedMinutes: number;
  plannedMinutes: number;
  completedSessionsCount: number;
  totalSessionsCount: number;
  averageAlignment: number;
  deflectedThoughtsCount: number;
  resolvedThoughtsCount: number;
  completedChecklistSteps: number;
  totalChecklistSteps: number;
  dominantSoundProfile: string;
}

export function buildReceiptSummary(state: SolsticeState, now = new Date()): EnergyReceiptSummary {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const checksum = String(((state.sessions.length * 137 + state.thoughts.length * 43 + 819) % 9000) + 1000);
  const serialCode = `SOL-${yyyy}${mm}${dd}-${checksum}`;

  const dateFormatted = new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(now);

  const totalFocusedSeconds = state.sessions.reduce((acc, s) => {
    if (s.status === 'completed' && s.focusedSeconds === 0) {
      return acc + s.durationMinutes * 60;
    }
    return acc + s.focusedSeconds;
  }, 0);

  const totalFocusedMinutes = Math.round(totalFocusedSeconds / 60);
  const plannedMinutes = state.sessions.reduce((acc, s) => acc + s.durationMinutes, 0);
  const completedSessionsCount = state.sessions.filter((s) => s.status === 'completed').length;

  const averageAlignment =
    state.sessions.length > 0
      ? Math.round(
          state.sessions.reduce(
            (acc, s) => acc + computeSessionAlignment(s.startMinutes, s.durationMinutes),
            0
          ) / state.sessions.length
        )
      : 0;

  let completedChecklistSteps = 0;
  let totalChecklistSteps = 0;
  for (const card of state.cards) {
    for (const item of card.items) {
      totalChecklistSteps += 1;
      if (item.done) completedChecklistSteps += 1;
    }
  }

  const channelNames: Record<string, string> = {
    rain: 'Mưa trên kính',
    binaural: `Sóng ${state.audio.binauralMode.toUpperCase()}`,
    cafe: 'Quán cà phê',
    vinyl: 'Đĩa than analog',
  };
  const sortedChannels = Object.entries(state.audio.channels).sort((a, b) => b[1] - a[1]);
  const topChannel = sortedChannels[0];
  const dominantSoundProfile =
    topChannel && topChannel[1] > 0
      ? `${channelNames[topChannel[0]]} (${topChannel[1]}%)`
      : 'Im lặng tuyệt đối';

  return {
    serialCode,
    dateFormatted,
    totalFocusedMinutes,
    plannedMinutes,
    completedSessionsCount,
    totalSessionsCount: state.sessions.length,
    averageAlignment,
    deflectedThoughtsCount: state.thoughts.length,
    resolvedThoughtsCount: state.thoughts.filter((t) => t.resolved).length,
    completedChecklistSteps,
    totalChecklistSteps,
    dominantSoundProfile,
  };
}

function splitLongToken(
  ctx: CanvasRenderingContext2D,
  token: string,
  maxWidth: number
): string[] {
  if (ctx.measureText(token).width <= maxWidth) return [token];
  const chunks: string[] = [];
  let slice = '';
  for (const ch of token) {
    const next = slice + ch;
    if (slice && ctx.measureText(next).width > maxWidth) {
      chunks.push(slice);
      slice = ch;
    } else {
      slice = next;
    }
  }
  if (slice) chunks.push(slice);
  return chunks;
}

export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return ['—'];

  const words: string[] = [];
  for (const w of rawWords) {
    words.push(...splitLongToken(ctx, w, maxWidth));
  }

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

/**
 * Renders a crisp 1080px-wide editorial print receipt onto an HTML5 Canvas
 * for instant offline PNG export without external DOM-to-image CORS hazards.
 */
export function renderEnergyReceiptToCanvas(
  state: SolsticeState,
  now = new Date()
): HTMLCanvasElement {
  const summary = buildReceiptSummary(state, now);
  const width = 1080;
  const fallbackHeight = 1480 + Math.max(0, state.sessions.length - 3) * 136;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = fallbackHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const monoFont = '"IBM Plex Mono", "Cascadia Mono", Consolas, monospace';
  const sansFont = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
  const sortedSessions = [...state.sessions].sort((a, b) => a.startMinutes - b.startMinutes);

  // Pre-measure wrapped lines so canvas height never overflows or collides with footer barcode
  ctx.font = `600 24px ${sansFont}`;
  const sessionTitleLines = sortedSessions.map((sess) =>
    wrapCanvasText(ctx, sess.title || 'Phiên không tên', width - 176).slice(0, 2)
  );

  ctx.font = `italic 400 23px ${sansFont}`;
  const rawNote = state.dailyNote.trim() || 'Giữ nhịp độ bền bỉ, ưu tiên sự tĩnh lặng và độ sâu.';
  const noteLines = wrapCanvasText(ctx, rawNote, width - 196).slice(0, 3);

  let measuredCursorY = 748;
  if (sortedSessions.length === 0) {
    measuredCursorY += 56;
  } else {
    sessionTitleLines.forEach((lines) => {
      measuredCursorY += 46 + lines.length * 30 + 26;
    });
  }
  const reflectionEndY = measuredCursorY + 56 + 52 + noteLines.length * 32 + 44;
  const totalHeight = Math.max(1480, reflectionEndY + 156);
  canvas.height = totalHeight;

  // Warm tactile cotton print paper background
  ctx.fillStyle = '#F5F3EC';
  ctx.fillRect(0, 0, width, totalHeight);

  // Subtle registration frame
  ctx.strokeStyle = '#181817';
  ctx.lineWidth = 3;
  ctx.strokeRect(44, 44, width - 88, totalHeight - 88);

  ctx.strokeStyle = '#C9C5B9';
  ctx.lineWidth = 1;
  ctx.strokeRect(56, 56, width - 112, totalHeight - 112);

  // Top orange Braun signal registration bar
  ctx.fillStyle = '#EA4C1D';
  ctx.fillRect(88, 92, 112, 12);

  // Header brand & serial
  ctx.fillStyle = '#181817';
  ctx.font = `700 44px ${sansFont}`;
  ctx.fillText('SOLSTICE // BIÊN LAI NĂNG LƯỢNG', 88, 158);

  ctx.fillStyle = '#57554F';
  ctx.font = `500 22px ${monoFont}`;
  ctx.fillText(`MÃ PHIẾU: ${summary.serialCode}`, 88, 198);
  ctx.textAlign = 'right';
  ctx.fillText(summary.dateFormatted.toUpperCase(), width - 88, 198);
  ctx.textAlign = 'left';

  const drawRule = (y: number, dashed = false) => {
    ctx.save();
    ctx.strokeStyle = dashed ? '#A8A396' : '#181817';
    ctx.lineWidth = dashed ? 1.5 : 2;
    if (dashed) ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(88, y);
    ctx.lineTo(width - 88, y);
    ctx.stroke();
    ctx.restore();
  };

  drawRule(228);

  // 3 Primary KPI columns
  const kpis = [
    {
      label: 'TỔNG THỜI GIAN SÂU',
      value: `${summary.totalFocusedMinutes} PHÚT`,
      sub: `Kế hoạch: ${summary.plannedMinutes} phút`,
    },
    {
      label: 'ĐỘ KHỚP NHỊP SINH HỌC',
      value: `${summary.averageAlignment}%`,
      sub: `${summary.completedSessionsCount}/${summary.totalSessionsCount} phiên hoàn tất`,
    },
    {
      label: 'XAO NHÃNG ĐÃ CHẶN',
      value: `${summary.deflectedThoughtsCount} Ý NGHĨ`,
      sub: `Bước hoàn thành: ${summary.completedChecklistSteps}/${summary.totalChecklistSteps}`,
    },
  ];

  const colW = (width - 176) / 3;
  kpis.forEach((kpi, idx) => {
    const x = 88 + idx * colW;
    ctx.fillStyle = '#57554F';
    ctx.font = `500 18px ${monoFont}`;
    ctx.fillText(kpi.label, x, 272);

    ctx.fillStyle = idx === 0 ? '#B32E06' : '#181817';
    ctx.font = `700 42px ${monoFont}`;
    ctx.fillText(kpi.value, x, 326);

    ctx.fillStyle = '#57554F';
    ctx.font = `400 19px ${sansFont}`;
    ctx.fillText(kpi.sub, x, 358);
  });

  drawRule(392);

  // 24-Hour Circadian Energy Histogram + Truthful Session Status Overlay
  ctx.fillStyle = '#181817';
  ctx.font = `600 21px ${monoFont}`;
  ctx.fillText('BIỂU ĐỒ PHÂN BỔ NĂNG LƯỢNG SINH HỌC 24 GIỜ', 88, 434);

  // Compact status legend (measured dynamically right-to-left for exact spacing)
  ctx.textAlign = 'right';
  ctx.font = `600 15px ${monoFont}`;
  let legendRightX = width - 88;
  const legendItems = [
    { text: '■ KẾ HOẠCH', color: '#875200' },
    { text: '■ ĐANG KHÓA', color: '#B32E06' },
    { text: '■ ĐÃ XONG', color: '#1D6346' },
  ];
  for (const item of legendItems) {
    ctx.fillStyle = item.color;
    ctx.fillText(item.text, legendRightX, 434);
    legendRightX -= ctx.measureText(item.text).width + 22;
  }
  ctx.textAlign = 'left';

  const chartX = 88;
  const chartY = 462;
  const chartW = width - 176;
  const chartH = 148;

  ctx.fillStyle = '#ECE9E0';
  ctx.fillRect(chartX, chartY, chartW, chartH);

  const bars = 48;
  const barStep = chartW / bars;
  for (let i = 0; i < bars; i++) {
    const minute = i * 30;
    const energy = computeCircadianEnergy(minute);
    const barH = (energy / 100) * (chartH - 28);
    const bx = chartX + i * barStep + 2;
    const by = chartY + chartH - barH - 6;

    const hasCompleted = state.sessions.some(
      (s) => s.status === 'completed' && isMinuteWithinSession(minute, s.startMinutes, s.durationMinutes)
    );
    const hasActive = state.sessions.some(
      (s) => s.status === 'active' && isMinuteWithinSession(minute, s.startMinutes, s.durationMinutes)
    );
    const hasPlanned = state.sessions.some(
      (s) => s.status === 'planned' && isMinuteWithinSession(minute, s.startMinutes, s.durationMinutes)
    );

    ctx.fillStyle = hasCompleted
      ? '#267353'
      : hasActive
        ? '#EA4C1D'
        : hasPlanned
          ? '#D4941A'
          : '#B9B4A7';
    ctx.fillRect(bx, by, Math.max(4, barStep - 5), barH);
  }

  ctx.fillStyle = '#57554F';
  ctx.font = `500 16px ${monoFont}`;
  ['00:00', '06:00', '12:00', '18:00', '24:00'].forEach((tick, idx) => {
    const tx = chartX + (idx / 4) * chartW;
    ctx.textAlign = idx === 0 ? 'left' : idx === 4 ? 'right' : 'center';
    ctx.fillText(tick, tx, chartY + chartH + 24);
  });
  ctx.textAlign = 'left';

  drawRule(660);

  // Sessions Ledger
  ctx.fillStyle = '#181817';
  ctx.font = `600 21px ${monoFont}`;
  ctx.fillText('NHẬT KÝ PHIÊN LÀM VIỆC SÂU', 88, 702);

  let cursorY = 748;

  if (sortedSessions.length === 0) {
    ctx.fillStyle = '#57554F';
    ctx.font = `400 22px ${sansFont}`;
    ctx.fillText('Chưa ghi nhận phiên làm việc nào trong ngày.', 88, cursorY);
    cursorY += 56;
  } else {
    sortedSessions.forEach((sess, index) => {
      const endClock = formatMinutesToClock(sess.startMinutes + sess.durationMinutes);
      const timeRange = `${formatMinutesToClock(sess.startMinutes)}–${endClock}`;
      const align = computeSessionAlignment(sess.startMinutes, sess.durationMinutes);
      const badge =
        sess.status === 'completed'
          ? '[HOÀN TẤT]'
          : sess.status === 'active'
            ? '[ĐANG KHÓA]'
            : '[KẾ HOẠCH]';

      ctx.fillStyle =
        sess.status === 'completed'
          ? '#1D6346'
          : sess.status === 'active'
            ? '#B32E06'
            : '#875200';
      ctx.font = `600 20px ${monoFont}`;
      ctx.fillText(`${String(index + 1).padStart(2, '0')}. ${timeRange}  ${badge}`, 88, cursorY);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#57554F';
      ctx.fillText(`${sess.durationMinutes}p · Khớp ${align}%`, width - 88, cursorY);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#181817';
      ctx.font = `600 24px ${sansFont}`;
      const lines = sessionTitleLines[index];
      lines.forEach((line, lineIdx) => {
        ctx.fillText(line, 88, cursorY + 34 + lineIdx * 30);
      });

      cursorY += 46 + lines.length * 30;
      drawRule(cursorY - 12, true);
      cursorY += 26;
    });
  }

  // Acoustic & Reflection Metadata
  ctx.fillStyle = '#57554F';
  ctx.font = `500 19px ${monoFont}`;
  ctx.fillText('BỐI CẢNH ÂM THANH CHỦ ĐẠO:', 88, cursorY + 14);
  ctx.fillStyle = '#181817';
  ctx.font = `600 22px ${sansFont}`;
  ctx.fillText(summary.dominantSoundProfile, 430, cursorY + 14);

  cursorY += 56;
  ctx.fillStyle = '#57554F';
  ctx.font = `500 19px ${monoFont}`;
  ctx.fillText('GHI CHÚ TỔNG KẾT CÁ NHÂN:', 88, cursorY + 14);

  ctx.fillStyle = '#181817';
  ctx.font = `italic 400 23px ${sansFont}`;
  const lastNoteIdx = noteLines.length - 1;
  noteLines.forEach((line, idx) => {
    const prefix = idx === 0 ? '“' : '';
    const suffix = idx === lastNoteIdx ? '”' : '';
    ctx.fillText(`${prefix}${line}${suffix}`, 88, cursorY + 52 + idx * 32);
  });

  // Footer barcode & verification stamp
  const footerY = totalHeight - 148;
  drawRule(footerY);

  let bx = 88;
  for (let i = 0; i < 54; i++) {
    const w = ((i * 7 + summary.totalFocusedMinutes + 3) % 3) * 2 + 2;
    ctx.fillStyle = '#181817';
    ctx.fillRect(bx, footerY + 24, w, 44);
    bx += w + (((i * 11 + 5) % 2) * 3 + 3);
    if (bx > 390) break;
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#181817';
  ctx.font = `600 19px ${monoFont}`;
  ctx.fillText('LƯU TRỮ CỤC BỘ 100% // KHÔNG ĐÁM MÂY', width - 88, footerY + 42);
  ctx.fillStyle = '#57554F';
  ctx.font = `400 17px ${monoFont}`;
  ctx.fillText('SOLSTICE FIELD INSTRUMENT · DESIGNED FOR DEEP WORK', width - 88, footerY + 68);
  ctx.textAlign = 'left';

  return canvas;
}

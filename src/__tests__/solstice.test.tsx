import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { computeChannelsFromXY, derivePuckFromChannels } from '../lib/acousticPadMath';
import {
  clampDuration,
  computeCircadianEnergy,
  computeResizedDuration,
  computeSessionAlignment,
  doSessionsOverlap,
  formatMinutesToClock,
  formatSecondsToCountdown,
  getCircadianSnapshot,
  getContinuousSkyPalette,
  isMinuteWithinSession,
  minutesToAngleDeg,
  normalizeMinutes,
  pointerToMinutes,
  polarToCartesian,
  snapToQuarterHour,
} from '../lib/circadian';
import { normalizeVietnameseSearch } from '../lib/haptics';
import {
  buildReceiptSummary,
  renderEnergyReceiptToCanvas,
  wrapCanvasText,
} from '../lib/receiptRenderer';
import {
  STORAGE_KEY,
  createInitialSolsticeState,
  loadSolsticeState,
  validateAndHydrateState,
} from '../lib/storage';

describe('Circadian Heliodon & Boundary Math', () => {
  it('normalizes negative, overflow, and non-finite minutes safely', () => {
    expect(normalizeMinutes(0)).toBe(0);
    expect(normalizeMinutes(1440)).toBe(0);
    expect(normalizeMinutes(-15)).toBe(1425);
    expect(normalizeMinutes(1500)).toBe(60);
    expect(normalizeMinutes(Number.NaN)).toBe(0);
    expect(normalizeMinutes(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('snaps quarter hours including midnight wrap-around at 23:55 -> 00:00', () => {
    expect(snapToQuarterHour(1438)).toBe(0);
    expect(snapToQuarterHour(7)).toBe(0);
    expect(snapToQuarterHour(8)).toBe(15);
    expect(snapToQuarterHour(-7)).toBe(0);
    expect(snapToQuarterHour(-8)).toBe(1425);
  });

  it('clamps session duration strictly between 15 and 240 minutes and prevents counter-clockwise overshoot explosion', () => {
    expect(clampDuration(0)).toBe(15);
    expect(clampDuration(-50)).toBe(15);
    expect(clampDuration(43)).toBe(45);
    expect(clampDuration(999)).toBe(240);
    expect(clampDuration(Number.NaN)).toBe(45);

    // Regression: dragging resize handle counter-clockwise past startMinutes (09:00 -> 08:56, or 00:15 -> 23:50)
    expect(computeResizedDuration(540, 536)).toBe(15);
    expect(computeResizedDuration(15, 1430)).toBe(15);
    expect(computeResizedDuration(540, 615)).toBe(75);
    expect(computeResizedDuration(1380, 30)).toBe(90);
  });

  it('detects overlapping sessions accurately including midnight-wrapping arcs', () => {
    expect(doSessionsOverlap(540, 90, 600, 60)).toBe(true);
    expect(doSessionsOverlap(540, 60, 600, 60)).toBe(false);
    expect(doSessionsOverlap(1380, 120, 30, 45)).toBe(true);
    expect(doSessionsOverlap(1380, 45, 30, 45)).toBe(false);
  });

  it('formats 24h clock and countdown timers accurately across boundaries', () => {
    expect(formatMinutesToClock(0)).toBe('00:00');
    expect(formatMinutesToClock(545)).toBe('09:05');
    expect(formatMinutesToClock(1440)).toBe('00:00');
    expect(formatSecondsToCountdown(0)).toBe('00:00');
    expect(formatSecondsToCountdown(-12)).toBe('00:00');
    expect(formatSecondsToCountdown(90)).toBe('01:30');
    expect(formatSecondsToCountdown(3665)).toBe('01:01:05');
  });

  it('inverts polar coordinates back to minutes around the 24h Heliodon dial', () => {
    const cx = 210;
    const cy = 210;
    for (const testMinute of [0, 360, 540, 720, 1080, 1350]) {
      const angle = minutesToAngleDeg(testMinute);
      const pt = polarToCartesian(cx, cy, 160, angle);
      const recovered = pointerToMinutes(cx, cy, pt.x, pt.y);
      expect(Math.abs(recovered - testMinute)).toBeLessThanOrEqual(1);
    }
  });

  it('models higher biological alertness during morning peak (09:45) than deep night (03:15)', () => {
    const morningPeak = computeCircadianEnergy(9 * 60 + 45);
    const afternoonDip = computeCircadianEnergy(14 * 60);
    const lateRebound = computeCircadianEnergy(17 * 60 + 15);
    const deepNight = computeCircadianEnergy(3 * 60 + 15);

    expect(morningPeak).toBeGreaterThan(85);
    expect(morningPeak).toBeGreaterThan(afternoonDip);
    expect(lateRebound).toBeGreaterThan(afternoonDip);
    expect(deepNight).toBeLessThan(35);

    const goldAlign = computeSessionAlignment(540, 90);
    const nightAlign = computeSessionAlignment(180, 90);
    expect(goldAlign).toBeGreaterThan(nightAlign);

    expect(getCircadianSnapshot(720).isNight).toBe(false);
    expect(getCircadianSnapshot(60).isNight).toBe(true);
  });

  it('detects midnight-spanning sessions accurately in 24h histograms', () => {
    expect(isMinuteWithinSession(1380, 1380, 120)).toBe(true);
    expect(isMinuteWithinSession(1410, 1380, 120)).toBe(true);
    expect(isMinuteWithinSession(0, 1380, 120)).toBe(true);
    expect(isMinuteWithinSession(30, 1380, 120)).toBe(true);
    expect(isMinuteWithinSession(60, 1380, 120)).toBe(false);
    expect(isMinuteWithinSession(1365, 1380, 120)).toBe(false);
  });

  it('interpolates continuous 24h atmospheric sky palettes across boundaries and theme overrides', () => {
    const midnight = getContinuousSkyPalette(0, 'auto');
    const dawn = getContinuousSkyPalette(390, 'auto');
    const noon = getContinuousSkyPalette(720, 'auto');
    const studioNoon = getContinuousSkyPalette(720, 'studio');
    const wrapMidnight = getContinuousSkyPalette(1440, 'auto');

    expect(midnight.zenithHex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(dawn.horizonHex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(noon.orbCoreHex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(midnight.zenithHex).toBe(wrapMidnight.zenithHex);
    expect(midnight.starOpacity).toBeGreaterThan(0.75);
    expect(noon.starOpacity).toBe(0);
    expect(noon.daylightFactor).toBeGreaterThan(0.85);
    expect(studioNoon.starOpacity).toBeGreaterThan(noon.starOpacity);
  });

  it('normalizes Vietnamese diacritics for forgiving command palette search', () => {
    expect(normalizeVietnameseSearch('  Mưa Đêm & Đĩa Than Ấm  ')).toBe('mua dem & dia than am');
    expect(normalizeVietnameseSearch('Đỉnh Tỉnh Táo Buổi Sáng')).toBe('dinh tinh tao buoi sang');
    expect(normalizeVietnameseSearch('')).toBe('');
  });

  it('computes and inverts 2D XY Acoustic Pad perceptual power curves safely across corners, zero-mix, and interior points', () => {
    // 4 quadrant corners + out-of-bounds clamping
    expect(computeChannelsFromXY(0, 0)).toEqual({ rain: 96, binaural: 0, cafe: 0, vinyl: 0 });
    expect(computeChannelsFromXY(1, 0)).toEqual({ rain: 0, binaural: 96, cafe: 0, vinyl: 0 });
    expect(computeChannelsFromXY(0, 1)).toEqual({ rain: 0, binaural: 0, cafe: 96, vinyl: 0 });
    expect(computeChannelsFromXY(1, 1)).toEqual({ rain: 0, binaural: 0, cafe: 0, vinyl: 96 });
    expect(computeChannelsFromXY(-3, 5)).toEqual({ rain: 0, binaural: 0, cafe: 96, vinyl: 0 });

    // Zero-mix safe fallback (no division-by-zero NaN)
    expect(derivePuckFromChannels({ rain: 0, binaural: 0, cafe: 0, vinyl: 0 })).toEqual({
      x: 0.5,
      y: 0.5,
    });

    // Interior round-trip accuracy within 1.5% across bilinear power curve
    for (const pt of [
      { x: 0.22, y: 0.28 },
      { x: 0.5, y: 0.5 },
      { x: 0.76, y: 0.34 },
      { x: 0.31, y: 0.82 },
    ]) {
      const channels = computeChannelsFromXY(pt.x, pt.y);
      const recovered = derivePuckFromChannels(channels);
      expect(Math.abs(recovered.x - pt.x)).toBeLessThan(0.02);
      expect(Math.abs(recovered.y - pt.y)).toBeLessThan(0.02);
    }
  });
});

describe('Local-First Storage & Corrupt Data Resilience', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('recovers gracefully when localStorage contains malformed JSON or wrong schema', () => {
    window.localStorage.setItem(STORAGE_KEY, '{corrupt-json');
    const state1 = loadSolsticeState();
    expect(state1.schemaVersion).toBe(1);
    expect(state1.sessions.length).toBeGreaterThan(0);

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 999 }));
    const state2 = loadSolsticeState();
    expect(state2.schemaVersion).toBe(1);
  });

  it('sanitizes out-of-range values, enforces at most one active session, clamps remainingSeconds, and prunes invalid links', () => {
    const dirty = {
      schemaVersion: 1,
      lightingMode: 'invalid-mode',
      selectedSessionId: 'missing-id',
      sessions: [
        {
          id: 's1',
          title: 'Deep Focus 1',
          startMinutes: -30,
          durationMinutes: 900,
          status: 'active',
          remainingSeconds: 999999,
          isRunning: true,
          focusedSeconds: 300,
        },
        {
          id: 's2',
          title: 'Duplicate Active Should Demote',
          startMinutes: 600,
          durationMinutes: 45,
          status: 'active',
          remainingSeconds: 0,
          isRunning: true,
          focusedSeconds: 0,
        },
      ],
      audio: {
        isPlaying: true,
        masterVolume: 250,
        channels: { rain: -40, binaural: 55, cafe: 10, vinyl: 20 },
      },
      cards: [
        { id: 'c1', type: 'note', title: 'A', body: '', items: [], x: -20, y: 10, accent: 'unknown' },
        { id: 'c2', type: 'checklist', title: 'B', body: '', items: [], x: 40, y: 50, accent: 'cobalt' },
      ],
      links: [
        { id: 'l-self', fromId: 'c1', toId: 'c1', label: 'self' },
        { id: 'l-dangling', fromId: 'c1', toId: 'ghost', label: 'ghost' },
        { id: 'l-valid', fromId: 'c1', toId: 'c2', label: 'ok' },
      ],
    };

    const clean = validateAndHydrateState(dirty);
    expect(clean.lightingMode).toBe('auto');
    expect(clean.selectedSessionId).toBe('s1');
    expect(clean.sessions[0].startMinutes).toBe(1410);
    expect(clean.sessions[0].durationMinutes).toBe(240);
    expect(clean.sessions[0].remainingSeconds).toBe(240 * 60);
    expect(clean.sessions[0].status).toBe('active');
    expect(clean.sessions[0].isRunning).toBe(false);
    // Second active session must be demoted to planned with valid remainingSeconds
    expect(clean.sessions[1].status).toBe('planned');
    expect(clean.sessions[1].remainingSeconds).toBe(45 * 60);
    expect(clean.audio.isPlaying).toBe(false);
    expect(clean.audio.masterVolume).toBe(100);
    expect(clean.audio.channels.rain).toBe(0);
    expect(clean.cards[0].x).toBe(0);
    expect(clean.cards[0].accent).toBe('orange');
    expect(clean.links).toHaveLength(1);
    expect(clean.links[0].id).toBe('l-valid');
  });
});

describe('Energy Receipt Summary & Canvas Renderer', () => {
  it('computes accurate daily focus totals, wraps long unbroken tokens, and scales canvas height dynamically', () => {
    const state = createInitialSolsticeState(new Date('2026-12-27T10:30:00'));
    const summary = buildReceiptSummary(state, new Date('2026-12-27T18:00:00'));
    expect(summary.serialCode).toMatch(/^SOL-20261227-\d{4}$/);
    expect(summary.totalFocusedMinutes).toBe(45);
    expect(summary.completedSessionsCount).toBe(1);
    expect(summary.totalChecklistSteps).toBe(4);
    expect(summary.completedChecklistSteps).toBe(2);

    const canvas = renderEnergyReceiptToCanvas(state, new Date('2026-12-27T18:00:00'));
    expect(canvas.width).toBe(1080);
    expect(canvas.height).toBeGreaterThanOrEqual(1480);

    // Mock 2D measureText to verify long unbroken token splitting
    const fakeCtx = {
      measureText: (str: string) => ({ width: str.length * 14 }),
    } as unknown as CanvasRenderingContext2D;
    const wrapped = wrapCanvasText(fakeCtx, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890', 140);
    expect(wrapped.length).toBeGreaterThan(3);
    for (const line of wrapped) {
      expect(line.length).toBeLessThanOrEqual(10);
    }
  });
});

describe('SOLSTICE Full Desk UI Integration & Regression Tests', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens immediately into the live workspace and truly locks the single target goal when Focus Lock engages', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'SOLSTICE' })).toBeInTheDocument();
    const goalInput = screen.getByLabelText(/Mục tiêu duy nhất của phiên/i);
    expect(goalInput).not.toHaveAttribute('readonly');

    fireEvent.change(goalInput, { target: { value: 'Viết bộ kiểm thử tự động toàn diện' } });
    fireEvent.click(screen.getByRole('button', { name: /Khóa mục tiêu & bắt đầu phiên/i }));

    expect(screen.getByRole('button', { name: /Tạm dừng/i })).toBeInTheDocument();
    expect(screen.getByText(/ĐANG KHÓA MỤC TIÊU/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Mục tiêu duy nhất của phiên/i)).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: /Xóa phiên làm việc này/i })).toBeDisabled();

    // Unlock restores editability
    fireEvent.click(screen.getByRole('button', { name: /Mở khóa phiên/i }));
    expect(screen.getByLabelText(/Mục tiêu duy nhất của phiên/i)).not.toHaveAttribute('readonly');
  });

  it('tracks active session countdown via real wall-clock delta so background tab throttling never lags', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T09:00:00Z'));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Khóa mục tiêu & bắt đầu phiên/i }));
    expect(screen.getByText('01:30:00')).toBeInTheDocument();

    // Simulate a backgrounded tab where wall-clock jumps 3 full minutes (180s) before focus returns
    act(() => {
      vi.setSystemTime(new Date('2026-12-27T09:03:00Z'));
      window.dispatchEvent(new Event('focus'));
    });

    // Must deduct all 180 wall-clock seconds (01:30:00 -> 01:27:00), not just 1 second!
    expect(screen.getByText('01:27:00')).toBeInTheDocument();
  });

  it('captures stray thoughts via Ctrl+K shortcut, ignores empty input, and promotes thought to spatial board', () => {
    render(<App />);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = screen.getByRole('dialog', { name: /Hộp bắt ý nghĩ tức thời/i });
    expect(dialog).toBeInTheDocument();

    const input = within(dialog).getByLabelText(/Ghi nhanh việc vặt/i);
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog2 = screen.getByRole('dialog', { name: /Hộp bắt ý nghĩ tức thời/i });
    const input2 = within(dialog2).getByLabelText(/Ghi nhanh việc vặt/i);
    fireEvent.change(input2, { target: { value: 'Đặt lịch bảo dưỡng bàn phím cơ' } });
    fireEvent.keyDown(input2, { key: 'Enter' });

    expect(screen.getByText('Đặt lịch bảo dưỡng bàn phím cơ')).toBeInTheDocument();

    const promoteBtns = screen.getAllByRole('button', { name: /Ra bảng/i });
    fireEvent.click(promoteBtns[0]);

    expect(screen.getByDisplayValue('Đặt lịch bảo dưỡng bàn phím cơ')).toBeInTheDocument();
  });

  it('supports keyboard rotary knob detents, oscilloscope dB reset on power-off, and lighting theme switching', () => {
    render(<App />);

    const rainKnob = screen.getByRole('slider', { name: /Mưa trên kính/i });
    const initialVal = Number(rainKnob.getAttribute('aria-valuenow'));

    fireEvent.keyDown(rainKnob, { key: 'ArrowUp' });
    expect(Number(rainKnob.getAttribute('aria-valuenow'))).toBe(Math.min(100, initialVal + 5));

    fireEvent.keyDown(rainKnob, { key: 'End' });
    expect(Number(rainKnob.getAttribute('aria-valuenow'))).toBe(100);

    fireEvent.keyDown(rainKnob, { key: 'Home' });
    expect(Number(rainKnob.getAttribute('aria-valuenow'))).toBe(0);

    const studioRadio = screen.getByRole('radio', { name: /Phòng tối/i });
    fireEvent.click(studioRadio);
    expect(document.documentElement.dataset.theme).toBe('studio');

    const daylightRadio = screen.getByRole('radio', { name: /Bàn sáng/i });
    fireEvent.click(daylightRadio);
    expect(document.documentElement.dataset.theme).toBe('daylight');
  });

  it('closes Energy Receipt modal immediately on Escape key and guards workspace reset with 2-step confirm + Undo', () => {
    render(<App />);

    // Open Energy Receipt Modal and press Escape immediately without clicking inside
    fireEvent.click(screen.getByRole('button', { name: /Biên lai ngày/i }));
    expect(
      screen.getByRole('dialog', { name: /Phiếu tổng kết ngày — Biên lai năng lượng/i })
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: /Phiếu tổng kết ngày — Biên lai năng lượng/i })
    ).not.toBeInTheDocument();

    // Custom goal edit before reset
    const goalInput = screen.getByLabelText(/Mục tiêu duy nhất của phiên/i);
    fireEvent.change(goalInput, { target: { value: 'Mục tiêu quan trọng không được mất' } });

    // First click on Reset only arms confirmation without destroying data
    fireEvent.click(screen.getByRole('button', { name: /Đặt lại bàn mẫu/i }));
    expect(screen.getByDisplayValue('Mục tiêu quan trọng không được mất')).toBeInTheDocument();

    // Second click confirms reset, and Undo restores user work immediately
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận đặt lại\?/i }));
    expect(
      screen.queryByDisplayValue('Mục tiêu quan trọng không được mất')
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Hoàn tác/i }));
    expect(screen.getByDisplayValue('Mục tiêu quan trọng không được mất')).toBeInTheDocument();
  });

  it('creates mind-map child branches, deletes cards cleanly removing connected links, and guards completed sessions in Mini HUD', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /\+ Nhánh tư duy/i }));
    expect(screen.getByDisplayValue('Nhánh ý tưởng con')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Xóa thẻ Trục mục tiêu hôm nay/i }));
    expect(screen.queryByDisplayValue('Trục mục tiêu hôm nay')).not.toBeInTheDocument();

    // Select completed session (13:30) and open Floating Mini Controller: must NOT show completed session as 00:00 runnable
    fireEvent.click(screen.getByRole('tab', { name: /13:30/i }));
    fireEvent.click(screen.getByRole('button', { name: /Cửa sổ nổi/i }));
    const miniHud = screen.getByRole('region', { name: /Bảng điều khiển mini nổi/i });
    expect(miniHud).toBeInTheDocument();
    expect(within(miniHud).queryByText('00:00')).not.toBeInTheDocument();
  });

  it('handles zero-session empty state gracefully and recovers when creating a new session', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...createInitialSolsticeState(),
        selectedSessionId: null,
        sessions: [],
      })
    );

    render(<App />);
    expect(
      screen.getByText(/Chưa có phiên làm việc nào trên vòng cung 24 giờ/i)
    ).toBeInTheDocument();

    const summary = buildReceiptSummary(loadSolsticeState());
    expect(summary.averageAlignment).toBe(0);
    expect(summary.totalFocusedMinutes).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: /Tạo phiên 60 phút đầu tiên/i }));
    expect(screen.getByDisplayValue('Phiên tập trung sâu 60 phút')).toBeInTheDocument();
  });

  it('scrubs the 24h Celestial Horizon via phase beacons & keyboard arrows and resets cleanly to real solar clock', () => {
    render(<App />);

    const skySlider = screen.getByRole('slider', {
      name: /Đường chân trời nhịp sinh học 24 giờ/i,
    });
    expect(skySlider).toBeInTheDocument();

    // Jump to 06:30 Dawn via quick beacon
    fireEvent.click(screen.getByRole('button', { name: /06:30.*Bình minh/i }));
    expect(Number(skySlider.getAttribute('aria-valuenow'))).toBe(390);
    expect(screen.getByText(/QUÉT QUANG HỌC 24H/i)).toBeInTheDocument();

    // Nudge +15 minutes via keyboard ArrowRight (06:30 -> 06:45 = 405)
    fireEvent.keyDown(skySlider, { key: 'ArrowRight' });
    expect(Number(skySlider.getAttribute('aria-valuenow'))).toBe(405);

    // Home key restores real solar time synchronization
    fireEvent.keyDown(skySlider, { key: 'Home' });
    expect(screen.getByText(/ĐỒNG BỘ MẶT TRỜI THỰC/i)).toBeInTheDocument();
  });

  it('opens Command Palette via "/" outside inputs (never hijacking typing inside inputs) and executes diacritic-free Vietnamese queries', () => {
    render(<App />);

    // Typing "/" inside goal textarea must NOT open Command Palette
    const goalInput = screen.getByLabelText(/Mục tiêu duy nhất của phiên/i);
    goalInput.focus();
    fireEvent.keyDown(goalInput, { key: '/' });
    expect(
      screen.queryByRole('dialog', { name: /Bảng điều khiển lệnh/i })
    ).not.toBeInTheDocument();

    // Pressing "/" on document body opens Command Palette
    goalInput.blur();
    fireEvent.keyDown(window, { key: '/' });
    const paletteDialog = screen.getByRole('dialog', {
      name: /Bảng điều khiển lệnh & phím tắt nhanh/i,
    });
    expect(paletteDialog).toBeInTheDocument();

    const searchBox = within(paletteDialog).getByRole('combobox');
    // Unmatched query renders clear empty state
    fireEvent.change(searchBox, { target: { value: 'lenh-khong-ton-tai-999' } });
    expect(within(paletteDialog).getByText(/Không tìm thấy lệnh khớp/i)).toBeInTheDocument();

    // Diacritic-free Vietnamese query "mua dem" finds and triggers "Mưa đêm & đĩa than ấm"
    fireEvent.change(searchBox, { target: { value: 'mua dem' } });
    fireEvent.keyDown(searchBox, { key: 'Enter' });

    expect(
      screen.queryByRole('dialog', { name: /Bảng điều khiển lệnh/i })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Đang phát/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('morphs all 4 rotary potentiometers via the 2D XY Acoustic Pad keyboard controls and switches Oscilloscope display modes', () => {
    render(<App />);

    const puck = screen.getByRole('button', { name: /Hạt từ tính phối âm 2 chiều/i });
    const rainKnob = screen.getByRole('slider', { name: /Mưa trên kính/i });
    const beforeRain = Number(rainKnob.getAttribute('aria-valuenow'));

    fireEvent.keyDown(puck, { key: 'ArrowLeft', shiftKey: true });
    fireEvent.keyDown(puck, { key: 'ArrowUp', shiftKey: true });
    const afterRain = Number(rainKnob.getAttribute('aria-valuenow'));
    expect(afterRain).not.toBe(beforeRain);

    const lissajousRadio = screen.getByRole('radio', { name: /Giao thoa XY/i });
    fireEvent.click(lissajousRadio);
    expect(lissajousRadio).toHaveAttribute('aria-checked', 'true');
  });

  it('triggers the non-confetti Solar Meridian Completion Seal when a locked session completes and links directly to Energy Receipt', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Khóa mục tiêu & bắt đầu phiên/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Hoàn thành$/i }));

    const sealCard = screen.getByRole('status', {
      name: /Chứng nhận hoàn tất phiên làm việc sâu/i,
    });
    expect(sealCard).toBeInTheDocument();
    expect(within(sealCard).getByText(/DẤU CHỨNG NHẬN PHIÊN SÂU/i)).toBeInTheDocument();

    fireEvent.click(within(sealCard).getByRole('button', { name: /Xem phiếu năng lượng/i }));
    expect(
      screen.getByRole('dialog', { name: /Phiếu tổng kết ngày — Biên lai năng lượng/i })
    ).toBeInTheDocument();
  });

  it('walks through the first-run Guided Tour, persists dismissal, and supports keyboard spatial card positioning', () => {
    render(<App />);

    const tourRegion = screen.getByRole('region', {
      name: /Hướng dẫn tương tác nhanh SOLSTICE/i,
    });
    expect(within(tourRegion).getByText(/BƯỚC 1\/4/i)).toBeInTheDocument();

    fireEvent.click(within(tourRegion).getByRole('button', { name: /Tiếp theo/i }));
    expect(within(tourRegion).getByText(/BƯỚC 2\/4/i)).toBeInTheDocument();

    fireEvent.click(within(tourRegion).getByRole('button', { name: /Bỏ qua hướng dẫn/i }));
    expect(
      screen.queryByRole('region', { name: /Hướng dẫn tương tác nhanh SOLSTICE/i })
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem('solstice.tour.dismissed.v1')).toBe('1');

    // Pressing "?" re-opens the guided tour on demand
    fireEvent.keyDown(window, { key: '?' });
    expect(
      screen.getByRole('region', { name: /Hướng dẫn tương tác nhanh SOLSTICE/i })
    ).toBeInTheDocument();

    // Keyboard card positioning on Spatial Scratchpad (WCAG 2.5.7 non-drag alternative)
    const cardMoveBar = screen.getByRole('group', {
      name: /Thanh di chuyển thẻ Trục mục tiêu hôm nay/i,
    });
    const cardArticle = cardMoveBar.closest('article')!;
    const initialLeft = cardArticle.style.left;
    fireEvent.keyDown(cardMoveBar, { key: 'ArrowRight', shiftKey: true });
    expect(cardArticle.style.left).not.toBe(initialLeft);
  });

  it('patches new mind-map cables interactively, supports Escape cancellation, and renames/disconnects cable badges', () => {
    render(<App />);

    // Add a fresh unlinked note card so we can wire a brand-new patch cable to it
    fireEvent.click(screen.getByRole('button', { name: /\+ Thẻ ghi chú/i }));
    expect(screen.getByDisplayValue('Ghi chú mới')).toBeInTheDocument();

    // Start linking from root card, then cancel with Escape
    fireEvent.click(
      screen.getByRole('button', { name: /Cổng nối sơ đồ tư duy của Trục mục tiêu hôm nay/i })
    );
    expect(screen.getByText(/Chạm vào thẻ đích để cắm dây nối/i)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText(/Chạm vào thẻ đích để cắm dây nối/i)).not.toBeInTheDocument();

    // Start linking again and plug into the newly created card
    fireEvent.click(
      screen.getByRole('button', { name: /Cổng nối sơ đồ tư duy của Trục mục tiêu hôm nay/i })
    );
    fireEvent.click(screen.getByRole('button', { name: /Cắm dây nối vào cổng của Ghi chú mới/i }));

    // Rename the newly created cable relationship badge ("liên kết" -> "mở rộng")
    const newCableBadge = screen.getByRole('button', {
      name: /Đổi tên dây nối liên kết từ Trục mục tiêu hôm nay tới Ghi chú mới/i,
    });
    fireEvent.click(newCableBadge);
    const labelInput = screen.getByLabelText(
      /Đổi tên dây nối từ Trục mục tiêu hôm nay tới Ghi chú mới/i
    );
    fireEvent.change(labelInput, { target: { value: 'mở rộng' } });
    fireEvent.keyDown(labelInput, { key: 'Enter' });

    expect(
      screen.getByRole('button', {
        name: /Đổi tên dây nối mở rộng từ Trục mục tiêu hôm nay tới Ghi chú mới/i,
      })
    ).toBeInTheDocument();

    // Disconnect the cable cleanly
    fireEvent.click(
      screen.getByRole('button', {
        name: /Ngắt dây nối mở rộng giữa Trục mục tiêu hôm nay và Ghi chú mới/i,
      })
    );
    expect(
      screen.queryByRole('button', {
        name: /Đổi tên dây nối mở rộng từ Trục mục tiêu hôm nay tới Ghi chú mới/i,
      })
    ).not.toBeInTheDocument();
  });

  it('reactively updates useReducedMotion when OS prefers-reduced-motion media query toggles at runtime', () => {
    let matches = false;
    const listeners = new Set<() => void>();
    const originalMatchMedia = window.matchMedia;

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: (_event: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_event: string, cb: () => void) => listeners.delete(cb),
      addListener: (cb: () => void) => listeners.add(cb),
      removeListener: (cb: () => void) => listeners.delete(cb),
      dispatchEvent: () => true,
    }));

    try {
      render(<App />);
      const skySlider = screen.getByRole('slider', {
        name: /Đường chân trời nhịp sinh học 24 giờ/i,
      });
      const beforeMin = Number(skySlider.getAttribute('aria-valuenow'));

      // Toggle OS reduced motion ON at runtime
      act(() => {
        matches = true;
        listeners.forEach((cb) => cb());
      });

      // Under reduced motion, clicking "Quét thử 24h" performs an instant discrete +3h step instead of continuous RAF loop
      fireEvent.click(screen.getByRole('button', { name: /Quét thử 24h/i }));
      const afterMin = Number(skySlider.getAttribute('aria-valuenow'));
      expect(afterMin).toBe(snapToQuarterHour(beforeMin + 180));
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('preserves textarea focus across every keystroke in EnergyReceiptModal and across 1Hz active timer ticks, then restores focus on close', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T09:00:00Z'));

    render(<App />);
    // Start an active running timer so App re-renders every second
    fireEvent.click(screen.getByRole('button', { name: /Khóa mục tiêu & bắt đầu phiên/i }));

    const receiptTrigger = screen.getByRole('button', { name: /Biên lai ngày/i });
    receiptTrigger.focus();
    fireEvent.click(receiptTrigger);

    // Let initial 10ms modal auto-focus settle on Download button
    act(() => {
      vi.advanceTimersByTime(20);
    });

    const noteTextarea = screen.getByLabelText(/GHI CHÚ CHIÊM NGHIỆM CUỐI NGÀY/i);
    noteTextarea.focus();
    expect(document.activeElement).toBe(noteTextarea);

    // Type multiple characters separated by 25ms — focus must NEVER be yanked back to the Download button!
    let accumulated = '';
    for (const ch of 'Giữ vững nhịp sâu') {
      accumulated += ch;
      fireEvent.change(noteTextarea, { target: { value: accumulated } });
      act(() => {
        vi.advanceTimersByTime(25);
      });
      expect(document.activeElement).toBe(noteTextarea);
    }
    expect(noteTextarea).toHaveValue('Giữ vững nhịp sâu');

    // Let background countdown timer tick 2 full seconds while modal remains open
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(document.activeElement).toBe(noteTextarea);

    // Closing modal via Escape restores focus to the original trigger button outside the modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(receiptTrigger);
  });

  it('handles RotaryKnob native non-passive wheel events with preventDefault and never increases remaining time when shortening <60s active sessions', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...createInitialSolsticeState(),
        selectedSessionId: 'sess-near-end',
        sessions: [
          {
            id: 'sess-near-end',
            title: 'Phiên sắp cán đích',
            startMinutes: 540,
            durationMinutes: 30,
            status: 'active',
            remainingSeconds: 30,
            isRunning: false,
            focusedSeconds: 29 * 60 + 30,
          },
        ],
      })
    );

    render(<App />);

    // 1. RotaryKnob native wheel listener must call preventDefault() (non-passive) and increment value
    const rainKnob = screen.getByRole('slider', { name: /Mưa trên kính/i });
    const beforeVal = Number(rainKnob.getAttribute('aria-valuenow'));
    const wheelEvt = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
    act(() => {
      rainKnob.dispatchEvent(wheelEvt);
    });
    expect(wheelEvt.defaultPrevented).toBe(true);
    expect(Number(rainKnob.getAttribute('aria-valuenow'))).toBe(Math.min(100, beforeVal + 5));

    // 2. Shortening a 30m active session with only 00:30 remaining via -15p must NOT bump remaining time up to 01:00
    expect(screen.getAllByText('00:30').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '-15p' }));
    expect(screen.getAllByText('00:30').length).toBeGreaterThan(0);
    expect(screen.queryByText('01:00')).not.toBeInTheDocument();
  });

  it('guards Document Picture-in-Picture against rapid double-click races, sets accessible PiP document landmarks, and syncs pagehide close', async () => {
    const pipDoc = document.implementation.createHTMLDocument('');
    const listeners = new Map<string, Set<EventListener>>();
    let closed = false;
    const fakePipWin = {
      document: pipDoc,
      get closed() {
        return closed;
      },
      close() {
        closed = true;
      },
      addEventListener(type: string, cb: EventListener) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(cb);
      },
      removeEventListener(type: string, cb: EventListener) {
        listeners.get(type)?.delete(cb);
      },
      dispatch(type: string, evt: Event) {
        listeners.get(type)?.forEach((cb) => cb(evt));
      },
    } as unknown as Window;

    let resolveReq!: (w: Window) => void;
    const requestWindow = vi.fn().mockImplementation(
      () =>
        new Promise<Window>((res) => {
          resolveReq = res;
        })
    );

    const mockPipApi: {
      window: Window | null;
      requestWindow: () => Promise<Window>;
    } = {
      window: null,
      requestWindow,
    };
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'documentPictureInPicture');
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      writable: true,
      value: mockPipApi,
    });

    try {
      render(<App />);
      const floatBtn = screen.getByRole('button', { name: /Cửa sổ nổi/i });

      // Rapid double-click while requestWindow is still awaiting must only invoke requestWindow ONCE
      fireEvent.click(floatBtn);
      fireEvent.click(floatBtn);
      expect(requestWindow).toHaveBeenCalledTimes(1);

      await act(async () => {
        mockPipApi.window = fakePipWin;
        resolveReq(fakePipWin);
      });

      // Must render exclusively in PiP document with lang="vi", <main>, and <h1> (never simultaneous in-page fallback)
      expect(pipDoc.documentElement.lang).toBe('vi');
      expect(pipDoc.querySelector('main')).not.toBeNull();
      expect(pipDoc.querySelector('h1')?.textContent).toMatch(/SOLSTICE MINI/i);
      expect(document.querySelector('.floating-mini-hud')).toBeNull();

      // OS window close (pagehide) resets main window toggle state cleanly
      act(() => {
        mockPipApi.window = null;
        (fakePipWin as unknown as { dispatch: (t: string, e: Event) => void }).dispatch(
          'pagehide',
          new Event('pagehide')
        );
      });
      expect(screen.getByRole('button', { name: /Cửa sổ nổi/i })).toHaveAttribute(
        'aria-pressed',
        'false'
      );
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, 'documentPictureInPicture', originalDescriptor);
      } else {
        Reflect.deleteProperty(window, 'documentPictureInPicture');
      }
    }
  });
});

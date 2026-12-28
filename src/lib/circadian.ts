export interface CircadianSnapshot {
  minutesOfDay: number;
  formattedTime: string;
  /** -1 (midnight nadir) to +1 (high noon zenith) */
  solarAltitude: number;
  /** 0..100 biological focus energy potential */
  energyScore: number;
  phaseKey: 'deep-night' | 'dawn-rise' | 'morning-peak' | 'midday-dip' | 'afternoon-rebound' | 'dusk-wind';
  phaseLabel: string;
  advice: string;
  /** Ambient lighting profile derived from real sun angle */
  isNight: boolean;
  chassisTint: string;
  ambientGlow: string;
  horizonColor: string;
}

const TOTAL_DAY_MINUTES = 1440;

export function normalizeMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 0;
  const mod = Math.round(minutes) % TOTAL_DAY_MINUTES;
  return mod < 0 ? mod + TOTAL_DAY_MINUTES : mod;
}

export function snapToQuarterHour(minutes: number): number {
  const norm = normalizeMinutes(minutes);
  const snapped = Math.round(norm / 15) * 15;
  return snapped >= TOTAL_DAY_MINUTES ? 0 : snapped;
}

export function clampDuration(durationMinutes: number): number {
  if (!Number.isFinite(durationMinutes)) return 45;
  const snapped = Math.round(durationMinutes / 15) * 15;
  return Math.max(15, Math.min(240, snapped));
}

/**
 * Computes new session duration when dragging the end-handle around the 24h dial.
 * Prevents counter-clockwise overshoot past startMinutes (e.g. -2m wrapping to +1438m -> 240m).
 */
export function computeResizedDuration(startMinutes: number, pointerMinutes: number): number {
  const start = normalizeMinutes(startMinutes);
  const ptr = normalizeMinutes(pointerMinutes);
  const clockwiseDiff = (ptr - start + TOTAL_DAY_MINUTES) % TOTAL_DAY_MINUTES;
  if (clockwiseDiff > 720) {
    return 15;
  }
  return clampDuration(clockwiseDiff);
}

export function doSessionsOverlap(
  aStart: number,
  aDuration: number,
  bStart: number,
  bDuration: number
): boolean {
  const sA = normalizeMinutes(aStart);
  const sB = normalizeMinutes(bStart);
  const dA = Math.max(1, Math.min(TOTAL_DAY_MINUTES, aDuration));
  const dB = Math.max(1, Math.min(TOTAL_DAY_MINUTES, bDuration));
  const diffAB = (sB - sA + TOTAL_DAY_MINUTES) % TOTAL_DAY_MINUTES;
  const diffBA = (sA - sB + TOTAL_DAY_MINUTES) % TOTAL_DAY_MINUTES;
  return diffAB < dA || diffBA < dB;
}

export function formatMinutesToClock(minutes: number): string {
  const norm = normalizeMinutes(minutes);
  const hh = Math.floor(norm / 60);
  const mm = norm % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatSecondsToCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Biological two-peak circadian alertness model:
 * - Deep melatonin trough around 03:00 (~18%)
 * - Steep cortisol awakening rise 06:30 -> peak 09:45 (~96%)
 * - Post-prandial afternoon trough 13:30 - 14:45 (~54%)
 * - Secondary coordination & synthesis peak 16:45 - 18:15 (~84%)
 * - Melatonin onset wind-down after 21:00 (~32%)
 */
export function computeCircadianEnergy(minutes: number): number {
  const m = normalizeMinutes(minutes);
  const h = m / 60;

  const gaussian = (center: number, width: number, amp: number) => {
    const diff = Math.min(Math.abs(h - center), 24 - Math.abs(h - center));
    return amp * Math.exp(-(diff * diff) / (2 * width * width));
  };

  const baseline = 22;
  const morningPeak = gaussian(9.75, 2.2, 74);
  const middayBridge = gaussian(12.2, 1.3, 24);
  const afternoonPeak = gaussian(17.25, 2.0, 62);
  const eveningWarmth = gaussian(20.2, 1.5, 16);
  const nightDip = gaussian(3.25, 2.1, -10);

  const raw = baseline + morningPeak + middayBridge + afternoonPeak + eveningWarmth + nightDip;
  return Math.max(12, Math.min(99, Math.round(raw)));
}

export function computeSessionAlignment(startMinutes: number, durationMinutes: number): number {
  const dur = Math.max(15, Math.min(240, durationMinutes));
  const samples = Math.max(2, Math.round(dur / 15));
  let sum = 0;
  for (let i = 0; i < samples; i++) {
    const sampleMinute = startMinutes + (i / (samples - 1 || 1)) * dur;
    sum += computeCircadianEnergy(sampleMinute);
  }
  return Math.round(sum / samples);
}

export function isMinuteWithinSession(
  minute: number,
  startMinutes: number,
  durationMinutes: number
): boolean {
  const m = normalizeMinutes(minute);
  const start = normalizeMinutes(startMinutes);
  const dur = Math.max(0, Math.min(1440, durationMinutes));
  if (dur === 0) return false;
  const offset = (m - start + TOTAL_DAY_MINUTES) % TOTAL_DAY_MINUTES;
  return offset >= 0 && offset < dur;
}

export function getCircadianSnapshot(minutesInput: number): CircadianSnapshot {
  const m = normalizeMinutes(minutesInput);
  const h = m / 60;
  // Solar altitude: -1 at 00:00, 0 at 06:00, +1 at 12:00, 0 at 18:00
  const solarAltitude = -Math.cos((m / TOTAL_DAY_MINUTES) * Math.PI * 2);
  const energyScore = computeCircadianEnergy(m);

  if (h >= 5.5 && h < 7.75) {
    return {
      minutesOfDay: m,
      formattedTime: formatMinutesToClock(m),
      solarAltitude,
      energyScore,
      phaseKey: 'dawn-rise',
      phaseLabel: 'Bình minh khởi động',
      advice: 'Ánh sáng tự nhiên kích hoạt cortisol — lý tưởng để chốt mục tiêu quan trọng nhất ngày.',
      isNight: false,
      chassisTint: '#EEE9DF',
      ambientGlow: 'rgba(234, 138, 52, 0.16)',
      horizonColor: '#E57A2E',
    };
  }
  if (h >= 7.75 && h < 12.25) {
    return {
      minutesOfDay: m,
      formattedTime: formatMinutesToClock(m),
      solarAltitude,
      energyScore,
      phaseKey: 'morning-peak',
      phaseLabel: 'Đỉnh tỉnh táo buổi sáng',
      advice: 'Khung giờ vàng cho tư duy phân tích sâu, kiến trúc hệ thống và viết lách khó.',
      isNight: false,
      chassisTint: '#ECEAE4',
      ambientGlow: 'rgba(234, 76, 29, 0.11)',
      horizonColor: '#EA4C1D',
    };
  }
  if (h >= 12.25 && h < 15.25) {
    return {
      minutesOfDay: m,
      formattedTime: formatMinutesToClock(m),
      solarAltitude,
      energyScore,
      phaseKey: 'midday-dip',
      phaseLabel: 'Vùng trũng sinh học trưa',
      advice: 'Nhịp tỉnh táo hạ tự nhiên — phù hợp rà soát bảng nháp, dọn hộp tạm hoặc nghỉ ngắn.',
      isNight: false,
      chassisTint: '#E9E7DF',
      ambientGlow: 'rgba(212, 148, 26, 0.12)',
      horizonColor: '#D4941A',
    };
  }
  if (h >= 15.25 && h < 19.25) {
    return {
      minutesOfDay: m,
      formattedTime: formatMinutesToClock(m),
      solarAltitude,
      energyScore,
      phaseKey: 'afternoon-rebound',
      phaseLabel: 'Đỉnh tổng hợp chiều muộn',
      advice: 'Não bộ linh hoạt kết nối ý tưởng — tuyệt vời cho thiết kế, sơ đồ tư duy và hoàn thiện.',
      isNight: h >= 18.75,
      chassisTint: '#EAE4DA',
      ambientGlow: 'rgba(217, 119, 36, 0.16)',
      horizonColor: '#D96B27',
    };
  }
  if (h >= 19.25 && h < 22.5) {
    return {
      minutesOfDay: m,
      formattedTime: formatMinutesToClock(m),
      solarAltitude,
      energyScore,
      phaseKey: 'dusk-wind',
      phaseLabel: 'Chạng vạng hạ nhiệt',
      advice: 'Giảm dần kích thích thị giác, hoàn tất việc dở dang và kết xuất Biên lai năng lượng.',
      isNight: true,
      chassisTint: '#1B1C1F',
      ambientGlow: 'rgba(234, 98, 39, 0.14)',
      horizonColor: '#C25927',
    };
  }
  return {
    minutesOfDay: m,
    formattedTime: formatMinutesToClock(m),
    solarAltitude,
    energyScore,
    phaseKey: 'deep-night',
    phaseLabel: 'Đêm tĩnh & phục hồi sâu',
    advice: 'Chế độ buồng tối giảm chói mắt — giữ phiên ngắn nhẹ nhàng hoặc nghỉ ngơi tái tạo.',
    isNight: true,
    chassisTint: '#16171A',
    ambientGlow: 'rgba(56, 189, 248, 0.09)',
    horizonColor: '#3B82F6',
  };
}

/**
 * Heliodon 24h polar orientation:
 * - 12:00 (High Noon, 720m) is at the TOP (-90 deg / 270 deg in SVG coordinates)
 * - 18:00 (Sunset, 1080m) is at RIGHT (0 deg)
 * - 00:00 (Midnight, 0m) is at BOTTOM (90 deg)
 * - 06:00 (Sunrise, 360m) is at LEFT (180 deg)
 */
export function minutesToAngleDeg(minutes: number): number {
  const norm = normalizeMinutes(minutes);
  return (norm / TOTAL_DAY_MINUTES) * 360 + 90;
}

export function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

export function pointerToMinutes(cx: number, cy: number, clientX: number, clientY: number): number {
  const dx = clientX - cx;
  const dy = clientY - cy;
  let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  // Invert minutesToAngleDeg: norm = ((angleDeg - 90) / 360) * 1440
  let shifted = angleDeg - 90;
  while (shifted < 0) shifted += 360;
  while (shifted >= 360) shifted -= 360;
  return normalizeMinutes((shifted / 360) * TOTAL_DAY_MINUTES);
}

export function describeArcStroke(
  cx: number,
  cy: number,
  radius: number,
  startMinutes: number,
  durationMinutes: number
): string {
  const safeDuration = Math.max(5, Math.min(1435, durationMinutes));
  const startAngle = minutesToAngleDeg(startMinutes);
  const endAngle = startAngle + (safeDuration / TOTAL_DAY_MINUTES) * 360;
  const start = polarToCartesian(cx, cy, radius, startAngle);
  const end = polarToCartesian(cx, cy, radius, endAngle);
  const largeArcFlag = safeDuration > 720 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function describeAnnularSector(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startMinutes: number,
  durationMinutes: number
): string {
  const safeDuration = Math.max(5, Math.min(1435, durationMinutes));
  const startAngle = minutesToAngleDeg(startMinutes);
  const endAngle = startAngle + (safeDuration / TOTAL_DAY_MINUTES) * 360;

  const outerStart = polarToCartesian(cx, cy, outerRadius, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerRadius, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerRadius, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerRadius, startAngle);
  const largeArcFlag = safeDuration > 720 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArcFlag} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export interface SkyOpticalPalette {
  zenithHex: string;
  midSkyHex: string;
  horizonHex: string;
  orbCoreHex: string;
  orbCoronaRgba: string;
  ridgeFarHex: string;
  ridgeNearHex: string;
  starOpacity: number;
  daylightFactor: number;
}

interface SkyStop {
  minute: number;
  zenith: [number, number, number];
  mid: [number, number, number];
  horizon: [number, number, number];
  orb: [number, number, number];
  ridgeFar: [number, number, number];
  ridgeNear: [number, number, number];
  starOpacity: number;
}

const SKY_KEYFRAMES: SkyStop[] = [
  {
    minute: 0, // 00:00 Deep Midnight
    zenith: [8, 11, 19],
    mid: [14, 21, 36],
    horizon: [24, 38, 66],
    orb: [212, 228, 255],
    ridgeFar: [15, 22, 35],
    ridgeNear: [9, 13, 20],
    starOpacity: 0.92,
  },
  {
    minute: 315, // 05:15 Astronomical Dawn
    zenith: [18, 25, 48],
    mid: [48, 52, 84],
    horizon: [176, 92, 62],
    orb: [249, 168, 102],
    ridgeFar: [34, 33, 49],
    ridgeNear: [20, 20, 29],
    starOpacity: 0.45,
  },
  {
    minute: 390, // 06:30 Golden Sunrise
    zenith: [42, 74, 122],
    mid: [132, 126, 142],
    horizon: [238, 134, 62],
    orb: [255, 198, 112],
    ridgeFar: [64, 58, 68],
    ridgeNear: [36, 34, 40],
    starOpacity: 0.08,
  },
  {
    minute: 585, // 09:45 Crisp Morning Peak
    zenith: [35, 88, 162],
    mid: [88, 142, 198],
    horizon: [236, 214, 178],
    orb: [255, 240, 196],
    ridgeFar: [68, 86, 108],
    ridgeNear: [38, 48, 62],
    starOpacity: 0,
  },
  {
    minute: 750, // 12:30 High Solar Zenith
    zenith: [28, 82, 156],
    mid: [82, 138, 196],
    horizon: [232, 224, 204],
    orb: [255, 248, 220],
    ridgeFar: [64, 82, 102],
    ridgeNear: [36, 46, 58],
    starOpacity: 0,
  },
  {
    minute: 1020, // 17:00 Late Afternoon Copper Rebound
    zenith: [44, 74, 126],
    mid: [148, 116, 112],
    horizon: [236, 122, 48],
    orb: [255, 184, 92],
    ridgeFar: [68, 54, 58],
    ridgeNear: [38, 31, 35],
    starOpacity: 0.05,
  },
  {
    minute: 1125, // 18:45 Dusk Ember
    zenith: [20, 26, 52],
    mid: [68, 50, 78],
    horizon: [206, 84, 42],
    orb: [246, 128, 66],
    ridgeFar: [36, 29, 42],
    ridgeNear: [18, 17, 25],
    starOpacity: 0.52,
  },
  {
    minute: 1290, // 21:30 Nocturnal Recovery
    zenith: [10, 14, 25],
    mid: [19, 28, 48],
    horizon: [36, 52, 84],
    orb: [206, 224, 255],
    ridgeFar: [18, 25, 40],
    ridgeNear: [11, 15, 23],
    starOpacity: 0.88,
  },
  {
    minute: 1440, // Wrap to 00:00
    zenith: [8, 11, 19],
    mid: [14, 21, 36],
    horizon: [24, 38, 66],
    orb: [212, 228, 255],
    ridgeFar: [15, 22, 35],
    ridgeNear: [9, 13, 20],
    starOpacity: 0.92,
  },
];

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function rgbToHex(rgb: [number, number, number]): string {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [lerpChannel(a[0], b[0], t), lerpChannel(a[1], b[1], t), lerpChannel(a[2], b[2], t)];
}

/**
 * Computes smoothly interpolated atmospheric sky colors for any minute of the 24h cycle,
 * subtly modulated when the user explicitly forces Daylight Desk or Nocturnal Studio mode.
 */
export function getContinuousSkyPalette(
  minutesInput: number,
  lightingMode: 'auto' | 'daylight' | 'studio' = 'auto'
): SkyOpticalPalette {
  const m = normalizeMinutes(minutesInput);
  let lower = SKY_KEYFRAMES[0];
  let upper = SKY_KEYFRAMES[SKY_KEYFRAMES.length - 1];

  for (let i = 0; i < SKY_KEYFRAMES.length - 1; i++) {
    if (m >= SKY_KEYFRAMES[i].minute && m <= SKY_KEYFRAMES[i + 1].minute) {
      lower = SKY_KEYFRAMES[i];
      upper = SKY_KEYFRAMES[i + 1];
      break;
    }
  }

  const span = Math.max(1, upper.minute - lower.minute);
  const rawT = (m - lower.minute) / span;
  // Smoothstep easing prevents harsh linear gradient seams
  const t = rawT * rawT * (3 - 2 * rawT);

  let zenith = lerpRgb(lower.zenith, upper.zenith, t);
  let mid = lerpRgb(lower.mid, upper.mid, t);
  let horizon = lerpRgb(lower.horizon, upper.horizon, t);
  const orb = lerpRgb(lower.orb, upper.orb, t);
  const ridgeFar = lerpRgb(lower.ridgeFar, upper.ridgeFar, t);
  const ridgeNear = lerpRgb(lower.ridgeNear, upper.ridgeNear, t);
  let starOpacity = lower.starOpacity + (upper.starOpacity - lower.starOpacity) * t;

  if (lightingMode === 'studio') {
    // Deepen sky luminance slightly so studio dark room stays restful even during noon preview
    zenith = lerpRgb(zenith, [9, 12, 20], 0.35);
    mid = lerpRgb(mid, [16, 22, 36], 0.28);
    starOpacity = Math.min(0.95, starOpacity + 0.16);
  } else if (lightingMode === 'daylight') {
    // Lift midnight deep blacks slightly into architectural blueprint slate on bright desk
    zenith = lerpRgb(zenith, [34, 58, 96], 0.18);
    mid = lerpRgb(mid, [56, 84, 126], 0.15);
  }

  const solarAlt = -Math.cos((m / TOTAL_DAY_MINUTES) * Math.PI * 2);
  const daylightFactor = Math.max(0, Math.min(1, (solarAlt + 0.22) / 1.22));

  return {
    zenithHex: rgbToHex(zenith),
    midSkyHex: rgbToHex(mid),
    horizonHex: rgbToHex(horizon),
    orbCoreHex: rgbToHex(orb),
    orbCoronaRgba: `rgba(${orb[0]}, ${orb[1]}, ${orb[2]}, ${(0.24 + daylightFactor * 0.18).toFixed(2)})`,
    ridgeFarHex: rgbToHex(ridgeFar),
    ridgeNearHex: rgbToHex(ridgeNear),
    starOpacity: Number(starOpacity.toFixed(3)),
    daylightFactor: Number(daylightFactor.toFixed(3)),
  };
}

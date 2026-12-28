import type { AudioChannelId } from '../types/solstice';

const SHAPE_EXPONENT = 0.78;
const MAX_PAD_CHANNEL = 96;

export function computeChannelsFromXY(nx: number, ny: number): Record<AudioChannelId, number> {
  const x = Math.max(0, Math.min(1, nx));
  const y = Math.max(0, Math.min(1, ny));

  // Smooth bilinear corner proximity boost so center (0.5, 0.5) yields balanced ~45% across all 4
  const shape = (w: number) =>
    Math.max(0, Math.min(100, Math.round(Math.pow(w, SHAPE_EXPONENT) * MAX_PAD_CHANNEL)));

  return {
    rain: shape((1 - x) * (1 - y)),
    binaural: shape(x * (1 - y)),
    cafe: shape((1 - x) * y),
    vinyl: shape(x * y),
  };
}

/**
 * Inverts the 0.78 perceptual power curve so 2D puck coordinates round-trip
 * accurately from the 4 channel levels without drifting toward the center.
 * Corners:
 * - Top-Left (0, 0): rain
 * - Top-Right (1, 0): binaural
 * - Bottom-Left (0, 1): cafe
 * - Bottom-Right (1, 1): vinyl
 */
export function derivePuckFromChannels(ch: Record<AudioChannelId, number>): { x: number; y: number } {
  const rawTotal = ch.rain + ch.binaural + ch.cafe + ch.vinyl;
  if (rawTotal <= 1) return { x: 0.5, y: 0.5 };

  const unshape = (val: number) =>
    val <= 0 ? 0 : Math.pow(Math.min(100, val) / MAX_PAD_CHANNEL, 1 / SHAPE_EXPONENT);

  const uRain = unshape(ch.rain);
  const uBin = unshape(ch.binaural);
  const uCafe = unshape(ch.cafe);
  const uVinyl = unshape(ch.vinyl);
  const uTotal = uRain + uBin + uCafe + uVinyl;

  if (uTotal <= 0.0001) return { x: 0.5, y: 0.5 };

  const rightWeight = (uBin + uVinyl) / uTotal;
  const bottomWeight = (uCafe + uVinyl) / uTotal;

  return {
    x: Math.max(0.04, Math.min(0.96, rightWeight)),
    y: Math.max(0.06, Math.min(0.94, bottomWeight)),
  };
}

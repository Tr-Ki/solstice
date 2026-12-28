import { solsticeAudio } from './audioEngine';

/**
 * Fires synchronized hardware detent audio tick + subtle haptic micro-pulse
 * on supported devices while respecting reduced-motion & tactile preferences.
 */
export function triggerTactileDetent(strength = 0.5, pitchScale = 1): void {
  solsticeAudio.playDetentClick(strength, pitchScale);
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (
    !reducedMotion &&
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function' &&
    solsticeAudio.isTactileEnabled()
  ) {
    try {
      const ms = Math.max(3, Math.min(12, Math.round(strength * 10)));
      navigator.vibrate(ms);
    } catch {
      // Ignore vibration permission restrictions on desktop browsers
    }
  }
}

/**
 * Removes Vietnamese diacritics for instant, forgiving fuzzy command search.
 */
export function normalizeVietnameseSearch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

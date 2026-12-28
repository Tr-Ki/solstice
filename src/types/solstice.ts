export type SessionStatus = 'planned' | 'active' | 'completed';

export interface WorkSession {
  id: string;
  title: string;
  /** Start time in minutes from 00:00 (0..1425) */
  startMinutes: number;
  /** Planned duration in minutes (15..240) */
  durationMinutes: number;
  status: SessionStatus;
  /** Remaining countdown seconds when active or paused */
  remainingSeconds: number;
  /** Whether the countdown clock is actively ticking right now */
  isRunning: boolean;
  /** Total focused seconds accumulated in this session */
  focusedSeconds: number;
  completedAt?: string;
}

export type AudioChannelId = 'rain' | 'binaural' | 'cafe' | 'vinyl';

export type BinauralMode = 'alpha' | 'beta' | 'theta';

export interface AudioMixState {
  isPlaying: boolean;
  masterVolume: number;
  tactileClicks: boolean;
  binauralMode: BinauralMode;
  channels: Record<AudioChannelId, number>;
  activePreset: string | null;
}

export interface CaughtThought {
  id: string;
  text: string;
  createdAt: string;
  sessionContext?: string;
  resolved: boolean;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export type CardAccent = 'orange' | 'ochre' | 'cobalt' | 'moss';

export type ScratchCardType = 'note' | 'checklist';

export interface ScratchCard {
  id: string;
  type: ScratchCardType;
  title: string;
  body: string;
  items: ChecklistItem[];
  x: number;
  y: number;
  accent: CardAccent;
}

export interface CardLink {
  id: string;
  fromId: string;
  toId: string;
  label: string;
}

export type LightingMode = 'auto' | 'daylight' | 'studio';

export interface SolsticeState {
  schemaVersion: 1;
  lightingMode: LightingMode;
  selectedSessionId: string | null;
  sessions: WorkSession[];
  audio: AudioMixState;
  thoughts: CaughtThought[];
  cards: ScratchCard[];
  links: CardLink[];
  dailyNote: string;
}

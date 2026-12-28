import { Power, Volume2, VolumeX } from 'lucide-react';
import { SOUND_PRESETS } from '../../lib/audioEngine';
import { triggerTactileDetent } from '../../lib/haptics';
import type { AudioChannelId, AudioMixState, BinauralMode } from '../../types/solstice';
import { AcousticPad } from './AcousticPad';
import { Oscilloscope } from './Oscilloscope';
import { RotaryKnob } from './RotaryKnob';

interface SoundSynthProps {
  audio: AudioMixState;
  onUpdateAudio: (patch: Partial<AudioMixState>, fromUserGesture?: boolean) => void;
  onUpdateChannel: (channel: AudioChannelId, value: number) => void;
  isTourSpotlight?: boolean;
}

const CHANNEL_SPECS: Array<{
  id: AudioChannelId;
  label: string;
  sublabel: string;
  accent: string;
  textAccent: string;
}> = [
  {
    id: 'rain',
    label: 'Mưa trên kính',
    sublabel: 'Nhiễu hồng + vi giọt kính',
    accent: 'var(--signal-cobalt)',
    textAccent: 'var(--ink-cobalt)',
  },
  {
    id: 'binaural',
    label: 'Sóng tập trung',
    sublabel: 'Giao thoa hai tai 180Hz',
    accent: 'var(--signal-orange)',
    textAccent: 'var(--ink-orange)',
  },
  {
    id: 'cafe',
    label: 'Quán cà phê',
    sublabel: 'Âm nền formant phòng ấm',
    accent: 'var(--signal-ochre)',
    textAccent: 'var(--ink-ochre)',
  },
  {
    id: 'vinyl',
    label: 'Đĩa than',
    sublabel: 'Rung mâm + hạt bụi analog',
    accent: 'var(--signal-moss)',
    textAccent: 'var(--ink-moss)',
  },
];

export function SoundSynth({
  audio,
  onUpdateAudio,
  onUpdateChannel,
  isTourSpotlight = false,
}: SoundSynthProps) {
  const handleTogglePower = () => {
    const nextPlaying = !audio.isPlaying;
    triggerTactileDetent(0.75, nextPlaying ? 1.15 : 0.82);
    onUpdateAudio({ isPlaying: nextPlaying }, true);
  };

  const handleSelectPreset = (presetId: string) => {
    const found = SOUND_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    triggerTactileDetent(0.6, 1.1);
    onUpdateAudio(
      {
        isPlaying: true,
        binauralMode: found.binauralMode,
        channels: { ...found.channels },
        activePreset: found.id,
      },
      true
    );
  };

  const handleChangeBinaural = (mode: BinauralMode) => {
    triggerTactileDetent(0.45, 1.05);
    onUpdateAudio({ binauralMode: mode, activePreset: null }, true);
  };

  const handleMorphChannels = (nextChannels: Record<AudioChannelId, number>) => {
    onUpdateAudio(
      {
        isPlaying: true,
        activePreset: null,
        channels: nextChannels,
      },
      true
    );
  };

  return (
    <section
      className={`module-bay module-bay--synth ${isTourSpotlight ? 'is-tour-spotlight' : ''}`}
      aria-labelledby="bay-synth-heading"
    >
      <div className="bay-header">
        <div className="bay-title-group">
          <h2 id="bay-synth-heading" className="bay-title">
            Bàn xoay âm thanh tổng hợp thời gian thực
          </h2>
          <p className="bay-caption">
            Tạo âm trực tiếp bằng thuật toán sóng — không lặp file, không quảng cáo, chạy ngoại tuyến.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="speaker-grille" aria-hidden="true" />
          <button
            type="button"
            className={`hw-key ${audio.isPlaying ? 'hw-key--orange is-led-active' : ''}`}
            onClick={handleTogglePower}
            aria-pressed={audio.isPlaying}
          >
            <Power size={15} aria-hidden="true" />
            <span>{audio.isPlaying ? 'Đang phát' : 'Kích hoạt âm'}</span>
          </button>
        </div>
      </div>

      <Oscilloscope mix={audio} />

      {/* Interactive 2D XY Soundscape Morph Pad — rotates all 4 potentiometers live */}
      <AcousticPad
        channels={audio.channels}
        isPlaying={audio.isPlaying}
        onMorphChannels={handleMorphChannels}
      />

      {/* 4 Mechanical Rotary Potentiometers */}
      <div className="knobs-grid">
        {CHANNEL_SPECS.map((ch) => (
          <RotaryKnob
            key={ch.id}
            id={`knob-${ch.id}`}
            label={ch.label}
            sublabel={ch.sublabel}
            value={audio.channels[ch.id]}
            accentColor={ch.accent}
            textColor={ch.textAccent}
            onChange={(val) => onUpdateChannel(ch.id, val)}
          />
        ))}
      </div>

      {/* Binaural Wave Frequency Selector & Tactile Detent Toggle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div
          className="slide-switch"
          role="radiogroup"
          aria-label="Tần số sóng não tập trung"
          onKeyDown={(e) => {
            const modes: BinauralMode[] = ['theta', 'alpha', 'beta'];
            const idx = modes.indexOf(audio.binauralMode);
            let nextIdx: number | null = null;
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
              nextIdx = (idx + 1) % modes.length;
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
              nextIdx = (idx - 1 + modes.length) % modes.length;
            }
            if (nextIdx !== null) {
              e.preventDefault();
              handleChangeBinaural(modes[nextIdx]);
              const radios = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]');
              radios[nextIdx]?.focus();
            }
          }}
        >
          {(
            [
              { id: 'theta', text: 'Theta 6Hz' },
              { id: 'alpha', text: 'Alpha 10Hz' },
              { id: 'beta', text: 'Beta 14Hz' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={audio.binauralMode === m.id}
              className={`slide-switch-option mono ${
                audio.binauralMode === m.id ? 'is-active' : ''
              }`}
              onClick={() => handleChangeBinaural(m.id)}
            >
              {m.text}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="hw-key hw-key--compact"
          aria-pressed={audio.tactileClicks}
          onClick={() => {
            triggerTactileDetent(0.42, 1);
            onUpdateAudio({ tactileClicks: !audio.tactileClicks }, true);
          }}
          title="Bật hoặc tắt tiếng khấc cơ học khi xoay núm vặn"
        >
          <span>Khấc cơ học: {audio.tactileClicks ? 'Bật' : 'Tắt'}</span>
        </button>
      </div>

      {/* 4 Hardware Memory Presets */}
      <div>
        <span className="field-label">Bối cảnh cài sẵn (chạm để nạp cấu hình núm)</span>
        <div className="preset-row">
          {SOUND_PRESETS.map((preset) => {
            const active = audio.activePreset === preset.id && audio.isPlaying;
            return (
              <button
                key={preset.id}
                type="button"
                className={`hw-key hw-key--compact ${active ? 'hw-key--orange' : ''}`}
                onClick={() => handleSelectPreset(preset.id)}
                title={preset.subtitle}
              >
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Master Output Fader */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          background: 'var(--plate-bg)',
          padding: '8px 12px',
          borderRadius: 8,
          border: '1px solid var(--seam-dark)',
        }}
      >
        {audio.masterVolume === 0 || !audio.isPlaying ? (
          <VolumeX size={16} color="var(--ink-muted)" aria-hidden="true" />
        ) : (
          <Volume2 size={16} color="var(--signal-orange)" aria-hidden="true" />
        )}
        <label
          htmlFor="master-gain-fader"
          style={{ fontSize: '0.78rem', fontWeight: 600, whiteSpace: 'nowrap' }}
        >
          Âm lượng tổng
        </label>
        <input
          id="master-gain-fader"
          type="range"
          min={0}
          max={100}
          value={audio.masterVolume}
          onChange={(e) =>
            onUpdateAudio({ masterVolume: Number(e.target.value) }, true)
          }
          style={{ flex: 1, minHeight: 24, accentColor: 'var(--signal-orange)', cursor: 'pointer' }}
        />
        <span className="mono" style={{ fontSize: '0.8rem', fontWeight: 600, width: 40, textAlign: 'right' }}>
          {audio.masterVolume}%
        </span>
      </div>
    </section>
  );
}

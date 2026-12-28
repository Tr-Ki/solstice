import { Move } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { computeChannelsFromXY, derivePuckFromChannels } from '../../lib/acousticPadMath';
import { triggerTactileDetent } from '../../lib/haptics';
import type { AudioChannelId } from '../../types/solstice';

interface AcousticPadProps {
  channels: Record<AudioChannelId, number>;
  isPlaying: boolean;
  onMorphChannels: (nextChannels: Record<AudioChannelId, number>) => void;
}

export function AcousticPad({ channels, isPlaying, onMorphChannels }: AcousticPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const puckRef = useRef<HTMLButtonElement | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const lastCellRef = useRef<string>('');

  const derivedPuck = useMemo(() => derivePuckFromChannels(channels), [channels]);
  const puck = dragPos ?? derivedPuck;
  const isDragging = dragPos !== null;

  const applyPointerPosition = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / (rect.width || 1)));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / (rect.height || 1)));

    setDragPos({
      x: Math.max(0.04, Math.min(0.96, nx)),
      y: Math.max(0.06, Math.min(0.94, ny)),
    });

    const cellKey = `${Math.floor(nx * 6)}-${Math.floor(ny * 4)}`;
    if (cellKey !== lastCellRef.current) {
      lastCellRef.current = cellKey;
      triggerTactileDetent(0.32, 0.9 + (1 - ny) * 0.35);
    }

    onMorphChannels(computeChannelsFromXY(nx, ny));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    puckRef.current?.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    applyPointerPosition(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    applyPointerPosition(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    setDragPos(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 0.16 : 0.08;
    let nx = puck.x;
    let ny = puck.y;
    let handled = true;

    if (e.key === 'ArrowLeft') nx -= step;
    else if (e.key === 'ArrowRight') nx += step;
    else if (e.key === 'ArrowUp') ny -= step;
    else if (e.key === 'ArrowDown') ny += step;
    else if (e.key === 'Home') {
      nx = 0.5;
      ny = 0.5;
    } else {
      handled = false;
    }

    if (handled) {
      e.preventDefault();
      triggerTactileDetent(0.38, 1.05);
      onMorphChannels(
        computeChannelsFromXY(Math.max(0, Math.min(1, nx)), Math.max(0, Math.min(1, ny)))
      );
    }
  };

  return (
    <div className="acoustic-pad-wrap">
      <div className="acoustic-pad-header">
        <span className="field-label" style={{ marginBottom: 0 }}>
          Bàn cảm ứng không gian 2D (kéo hạt từ tính để xoay đồng loạt 4 núm)
        </span>
        <span
          id="acoustic-pad-readout"
          className="mono"
          style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}
        >
          X:{Math.round(puck.x * 100)} · Y:{Math.round(puck.y * 100)}
        </span>
      </div>

      <div
        ref={padRef}
        className={`oled-window acoustic-pad-surface ${isDragging ? 'is-dragging' : ''} ${
          isPlaying ? 'is-live' : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Crosshair Vector Field */}
        <div className="acoustic-pad-crosshair-x" style={{ top: `${puck.y * 100}%` }} aria-hidden="true" />
        <div className="acoustic-pad-crosshair-y" style={{ left: `${puck.x * 100}%` }} aria-hidden="true" />

        {/* 4 Quadrant Anchors */}
        <span className="pad-corner pad-corner--tl mono" aria-hidden="true">
          ↖ MƯA {channels.rain}%
        </span>
        <span className="pad-corner pad-corner--tr mono" aria-hidden="true">
          SÓNG {channels.binaural}% ↗
        </span>
        <span className="pad-corner pad-corner--bl mono" aria-hidden="true">
          ↙ QUÁN {channels.cafe}%
        </span>
        <span className="pad-corner pad-corner--br mono" aria-hidden="true">
          VINYL {channels.vinyl}% ↘
        </span>

        {/* Draggable & Keyboard-Controllable Magnetic Puck */}
        <button
          ref={puckRef}
          type="button"
          className="acoustic-pad-puck"
          style={{ left: `${puck.x * 100}%`, top: `${puck.y * 100}%` }}
          aria-label={`Hạt từ tính phối âm 2 chiều (Mưa ${channels.rain}%, Sóng ${channels.binaural}%, Quán ${channels.cafe}%, Vinyl ${channels.vinyl}%) — dùng phím mũi tên hoặc kéo để pha trộn 4 kênh âm`}
          aria-describedby="acoustic-pad-readout"
          onKeyDown={handleKeyDown}
        >
          <Move size={11} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

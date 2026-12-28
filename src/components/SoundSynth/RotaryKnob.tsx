import { useEffect, useRef, useState } from 'react';
import { triggerTactileDetent } from '../../lib/haptics';

interface RotaryKnobProps {
  id: string;
  label: string;
  sublabel: string;
  value: number;
  accentColor: string;
  textColor?: string;
  onChange: (nextValue: number) => void;
}

const MIN_ANGLE = -135;
const MAX_ANGLE = 135;

function polarPoint(cx: number, cy: number, r: number, clockAngleDeg: number) {
  const rad = ((clockAngleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeKnobArc(startDeg: number, endDeg: number, radius: number): string {
  const clampedEnd = Math.max(startDeg + 0.5, endDeg);
  const start = polarPoint(42, 42, radius, startDeg);
  const end = polarPoint(42, 42, radius, clampedEnd);
  const largeArc = clampedEnd - startDeg > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function RotaryKnob({
  id,
  label,
  sublabel,
  value,
  accentColor,
  textColor,
  onChange,
}: RotaryKnobProps) {
  const knobElRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startY: number; startVal: number; lastNotch: number } | null>(null);
  const latestWheelStateRef = useRef({ value, onChange });
  const [isGrabbed, setIsGrabbed] = useState(false);

  useEffect(() => {
    latestWheelStateRef.current = { value, onChange };
  }, [value, onChange]);

  const clampValue = (raw: number) => Math.max(0, Math.min(100, Math.round(raw)));

  const emitWithDetent = (nextRaw: number, prevNotchRef?: { lastNotch: number }) => {
    const clamped = clampValue(nextRaw);
    const notch = Math.floor(clamped / 8);
    if (prevNotchRef && notch !== prevNotchRef.lastNotch) {
      // Ascending mechanical pitch as potentiometer rotates clockwise
      triggerTactileDetent(0.45, 0.84 + (clamped / 100) * 0.48);
      prevNotchRef.lastNotch = notch;
    }
    onChange(clamped);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsGrabbed(true);
    triggerTactileDetent(0.3, 0.95);
    dragRef.current = {
      startY: e.clientY,
      startVal: value,
      lastNotch: Math.floor(value / 8),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const deltaY = dragRef.current.startY - e.clientY;
    const nextVal = dragRef.current.startVal + deltaY * 0.68;
    emitWithDetent(nextVal, dragRef.current);
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsGrabbed(false);
  };

  // Bind native non-passive wheel listener so wheel adjustments rotate knob without scrolling page
  // or triggering Chromium passive event listener preventDefault console errors.
  useEffect(() => {
    const el = knobElRef.current;
    if (!el) return;
    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { value: curVal, onChange: emit } = latestWheelStateRef.current;
      const step = e.deltaY < 0 ? 5 : -5;
      const next = clampValue(curVal + step);
      if (next !== curVal) {
        if (Math.floor(next / 10) !== Math.floor(curVal / 10)) {
          triggerTactileDetent(0.35, 0.85 + (next / 100) * 0.45);
        }
        emit(next);
      }
    };
    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    const fine = e.shiftKey ? 1 : 5;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = value + fine;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = value - fine;
    else if (e.key === 'PageUp') next = value + 15;
    else if (e.key === 'PageDown') next = value - 15;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 100;

    if (next !== null) {
      e.preventDefault();
      const clamped = clampValue(next);
      if (clamped !== value) {
        triggerTactileDetent(0.4, 0.85 + (clamped / 100) * 0.45);
        onChange(clamped);
      }
    }
  };

  const angle = MIN_ANGLE + (value / 100) * (MAX_ANGLE - MIN_ANGLE);
  const trackPath = describeKnobArc(MIN_ANGLE, MAX_ANGLE, 32.5);
  const valuePath = value > 0 ? describeKnobArc(MIN_ANGLE, angle, 32.5) : null;
  const gradId = `${id}-cap-grad`;

  return (
    <div className={`knob-card ${isGrabbed ? 'is-grabbed' : ''} ${value > 0 ? 'is-engaged' : ''}`}>
      <div
        ref={knobElRef}
        id={id}
        role="slider"
        tabIndex={0}
        aria-label={`${label} (${sublabel})`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={`${value}%`}
        className={`rotary-knob-touch ${isGrabbed ? 'is-grabbed' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        onDoubleClick={() => {
          triggerTactileDetent(0.52, value > 0 ? 0.82 : 1.15);
          onChange(value > 0 ? 0 : 50);
        }}
      >
        {isGrabbed && (
          <span className="knob-live-readout mono" style={{ borderColor: accentColor }}>
            {value}%
          </span>
        )}

        <svg viewBox="0 0 84 84" width="80" height="80" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="18%" y1="0%" x2="82%" y2="100%">
              <stop offset="0%" stopColor="var(--cap-hover)" />
              <stop offset="100%" stopColor="var(--bay-bg)" />
            </linearGradient>
          </defs>

          {/* Recessed Arc Collar */}
          <path
            d={trackPath}
            fill="none"
            stroke="var(--seam-dark)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          {valuePath && (
            <>
              <path
                d={valuePath}
                fill="none"
                stroke={accentColor}
                strokeOpacity="0.24"
                strokeWidth="6"
                strokeLinecap="round"
              />
              <path
                d={valuePath}
                fill="none"
                stroke={accentColor}
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </>
          )}

          {/* 11 Perimeter Mechanical Detent LEDs */}
          {Array.from({ length: 11 }).map((_, idx) => {
            const pct = idx * 10;
            const pt = polarPoint(42, 42, 38, MIN_ANGLE + (pct / 100) * (MAX_ANGLE - MIN_ANGLE));
            const lit = value >= pct && value > 0;
            return (
              <circle
                key={pct}
                cx={pt.x}
                cy={pt.y}
                r={idx % 5 === 0 ? 2.15 : 1.4}
                fill={lit ? accentColor : 'var(--seam-strong)'}
              />
            );
          })}

          {/* Machined Aluminum Skirt & Top-Lit Knurled Cap */}
          <circle cx="42" cy="44.2" r="26" fill="rgba(0,0,0,0.22)" />
          <circle
            cx="42"
            cy="42"
            r="26"
            fill="var(--bay-bg)"
            stroke={isGrabbed ? accentColor : 'var(--seam-strong)'}
            strokeWidth={isGrabbed ? 1.9 : 1.5}
          />
          <circle
            cx="42"
            cy="42"
            r="21.5"
            fill={`url(#${gradId})`}
            stroke="var(--seam-dark)"
            strokeWidth="1.2"
          />

          {/* Rotating Knurled Micro-Notches + Indicator Line */}
          <g transform={`rotate(${angle} 42 42)`}>
            {Array.from({ length: 12 }).map((_, k) => {
              const ka = k * 30;
              const p1 = polarPoint(42, 42, 22, ka);
              const p2 = polarPoint(42, 42, 24.5, ka);
              return (
                <line
                  key={ka}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="var(--seam-strong)"
                  strokeWidth="1"
                  strokeOpacity="0.65"
                />
              );
            })}
            <line
              x1="42"
              y1="34"
              x2="42"
              y2="22"
              stroke={value > 0 ? accentColor : 'var(--ink-muted)'}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <circle cx="42" cy="42" r="3" fill="var(--ink-primary)" opacity="0.78" />
          </g>
        </svg>
      </div>

      <div style={{ textAlign: 'center', width: '100%' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 4,
            padding: '0 4px',
          }}
        >
          <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>{label}</span>
          <span
            className="mono"
            style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: value > 0 ? (textColor ?? accentColor) : 'var(--ink-muted)',
            }}
          >
            {value}%
          </span>
        </div>
        <div
          style={{
            fontSize: '0.72rem',
            color: 'var(--ink-secondary)',
            textAlign: 'left',
            padding: '0 4px',
          }}
        >
          {sublabel}
        </div>
      </div>
    </div>
  );
}

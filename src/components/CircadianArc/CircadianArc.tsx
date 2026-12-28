import { CheckCircle2, Lock, Pause, Play, Plus, RotateCcw, SunMedium, Trash2, Unlock } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  computeCircadianEnergy,
  computeResizedDuration,
  computeSessionAlignment,
  describeAnnularSector,
  describeArcStroke,
  doSessionsOverlap,
  formatMinutesToClock,
  formatSecondsToCountdown,
  minutesToAngleDeg,
  pointerToMinutes,
  polarToCartesian,
  snapToQuarterHour,
  type CircadianSnapshot,
} from '../../lib/circadian';
import { triggerTactileDetent } from '../../lib/haptics';
import type { WorkSession } from '../../types/solstice';

interface CircadianArcProps {
  circadian: CircadianSnapshot;
  previewMinutes: number | null;
  onChangePreviewMinutes: (minutes: number | null) => void;
  sessions: WorkSession[];
  selectedSessionId: string | null;
  onSelectSession: (id: string) => void;
  onUpdateSession: (id: string, patch: Partial<WorkSession>) => void;
  onAddSession: (durationMinutes: number, startMinutes?: number) => void;
  onDeleteSession: (id: string) => void;
  onToggleLockSession: (id: string) => void;
  onToggleRunTimer: (id: string) => void;
  onCompleteSession: (id: string) => void;
  onExtendSession: (id: string, deltaMinutes: number) => void;
  completionPulseKey?: number;
  isTourSpotlight?: boolean;
}

const CX = 210;
const CY = 210;

export function CircadianArc({
  circadian,
  previewMinutes,
  onChangePreviewMinutes,
  sessions,
  selectedSessionId,
  onSelectSession,
  onUpdateSession,
  onAddSession,
  onDeleteSession,
  onToggleLockSession,
  onToggleRunTimer,
  onCompleteSession,
  onExtendSession,
  completionPulseKey = 0,
  isTourSpotlight = false,
}: CircadianArcProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragState, setDragState] = useState<{
    mode: 'move' | 'resize' | 'sun';
    sessionId?: string;
    grabOffsetMinutes: number;
    lastSnapped: number;
  } | null>(null);
  const [hoverDialMinutes, setHoverDialMinutes] = useState<number | null>(null);

  const activeLockedSession = useMemo(
    () => sessions.find((s) => s.status === 'active') ?? null,
    [sessions]
  );

  const selectedSession = useMemo(
    () =>
      sessions.find((s) => s.id === selectedSessionId) ??
      activeLockedSession ??
      sessions[0] ??
      null,
    [sessions, selectedSessionId, activeLockedSession]
  );

  // Paint selected & active session last in SVG so overlapping arcs never bury the selected session
  const orderedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => {
      const rank = (s: WorkSession) =>
        s.id === selectedSession?.id ? 2 : s.status === 'active' ? 1 : 0;
      return rank(a) - rank(b);
    });
  }, [sessions, selectedSession?.id]);

  // Precompute biological circadian energy closed path (96 samples around 24h)
  const circadianCurvePath = useMemo(() => {
    const points: string[] = [];
    const innerBase = 104;
    const maxAmp = 28;
    for (let i = 0; i < 96; i++) {
      const m = i * 15;
      const e = computeCircadianEnergy(m);
      const r = innerBase + (e / 100) * maxAmp;
      const pos = polarToCartesian(CX, CY, r, minutesToAngleDeg(m));
      points.push(`${i === 0 ? 'M' : 'L'} ${pos.x.toFixed(2)} ${pos.y.toFixed(2)}`);
    }
    points.push('Z');
    return points.join(' ');
  }, []);

  const getLocalSvgPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: CX, y: CY };
    const rect = svg.getBoundingClientRect();
    const scaleX = 420 / (rect.width || 420);
    const scaleY = 420 / (rect.height || 420);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const getMinutesFromPointer = (clientX: number, clientY: number): number => {
    const pt = getLocalSvgPoint(clientX, clientY);
    return pointerToMinutes(CX, CY, pt.x, pt.y);
  };

  const handleSessionPointerDown = (
    e: React.PointerEvent<SVGElement>,
    session: WorkSession,
    mode: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    onSelectSession(session.id);
    if (session.status !== 'planned') return;

    const pointerMin = getMinutesFromPointer(e.clientX, e.clientY);
    const offset = mode === 'move' ? pointerMin - session.startMinutes : 0;
    (svgRef.current ?? e.currentTarget).setPointerCapture(e.pointerId);
    triggerTactileDetent(0.38, 1.05);
    setDragState({
      mode,
      sessionId: session.id,
      grabOffsetMinutes: offset,
      lastSnapped: mode === 'move' ? session.startMinutes : session.durationMinutes,
    });
  };

  const handleSunPointerDown = (e: React.PointerEvent<SVGElement>) => {
    e.stopPropagation();
    (svgRef.current ?? e.currentTarget).setPointerCapture(e.pointerId);
    triggerTactileDetent(0.42, 1.15);
    setDragState({
      mode: 'sun',
      grabOffsetMinutes: 0,
      lastSnapped: circadian.minutesOfDay,
    });
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const localPt = getLocalSvgPoint(e.clientX, e.clientY);
    const radialDist = Math.hypot(localPt.x - CX, localPt.y - CY);
    const pointerMin = pointerToMinutes(CX, CY, localPt.x, localPt.y);

    if (!dragState) {
      if (radialDist >= 102 && radialDist <= 198) {
        setHoverDialMinutes(snapToQuarterHour(pointerMin));
      } else {
        setHoverDialMinutes(null);
      }
      return;
    }

    if (dragState.mode === 'sun') {
      const snapped = snapToQuarterHour(pointerMin);
      if (snapped !== dragState.lastSnapped) {
        triggerTactileDetent(0.35, 1.18);
        setDragState((prev) => (prev ? { ...prev, lastSnapped: snapped } : null));
      }
      onChangePreviewMinutes(snapped);
      return;
    }

    if (!dragState.sessionId) return;
    const targetSession = sessions.find((s) => s.id === dragState.sessionId);
    if (!targetSession || targetSession.status !== 'planned') return;

    if (dragState.mode === 'move') {
      const snappedStart = snapToQuarterHour(pointerMin - dragState.grabOffsetMinutes);
      if (snappedStart !== dragState.lastSnapped) {
        triggerTactileDetent(0.5, 1.02);
        onUpdateSession(targetSession.id, { startMinutes: snappedStart });
        setDragState((prev) => (prev ? { ...prev, lastSnapped: snappedStart } : null));
      }
    } else if (dragState.mode === 'resize') {
      const newDur = computeResizedDuration(targetSession.startMinutes, pointerMin);
      if (newDur !== dragState.lastSnapped) {
        triggerTactileDetent(0.45, 0.92 + (newDur / 240) * 0.4);
        onUpdateSession(targetSession.id, {
          durationMinutes: newDur,
          remainingSeconds: Math.max(60, newDur * 60 - targetSession.focusedSeconds),
        });
        setDragState((prev) => (prev ? { ...prev, lastSnapped: newDur } : null));
      }
    }
  };

  const handleSvgPointerUp = () => {
    if (dragState) {
      triggerTactileDetent(0.3, 0.92);
      setDragState(null);
    }
  };

  const handleDialDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const localPt = getLocalSvgPoint(e.clientX, e.clientY);
    const radialDist = Math.hypot(localPt.x - CX, localPt.y - CY);
    if (radialDist < 105 || radialDist > 196) return;
    const snapped = snapToQuarterHour(pointerToMinutes(CX, CY, localPt.x, localPt.y));
    triggerTactileDetent(0.65, 1.25);
    onAddSession(60, snapped);
  };

  const sunPos = polarToCartesian(CX, CY, 180, minutesToAngleDeg(circadian.minutesOfDay));
  const hoverPos =
    hoverDialMinutes !== null && !dragState
      ? polarToCartesian(CX, CY, 174, minutesToAngleDeg(hoverDialMinutes))
      : null;

  const selectedAlignment = selectedSession
    ? computeSessionAlignment(selectedSession.startMinutes, selectedSession.durationMinutes)
    : 0;

  const lockedProgressMinutes = useMemo(() => {
    if (!activeLockedSession) return 0;
    const totalSec = Math.max(60, activeLockedSession.durationMinutes * 60);
    const ratio = Math.max(0.025, Math.min(1, 1 - activeLockedSession.remainingSeconds / totalSec));
    return Math.min(1435, Math.round(ratio * 1435));
  }, [activeLockedSession]);

  return (
    <section
      className={`module-bay module-bay--circadian ${isTourSpotlight ? 'is-tour-spotlight' : ''}`}
      aria-labelledby="bay-circadian-heading"
    >
      <div className="bay-header">
        <div className="bay-title-group">
          <h2 id="bay-circadian-heading" className="bay-title">
            Vòng cung nhịp sinh học &amp; khóa mục tiêu đơn nhiệm
          </h2>
          <p className="bay-caption">
            Kéo-thả cung phiên trên vòng 24 giờ hoặc chạm đúp vào vành giờ vàng để đặt phiên mới.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={() => onAddSession(45)}
          >
            <Plus size={14} aria-hidden="true" />
            <span>Phiên 45p</span>
          </button>
          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={() => onAddSession(90, 540)}
            title="Thêm phiên 90 phút vào đỉnh tỉnh táo sáng (09:00)"
          >
            <Plus size={14} aria-hidden="true" />
            <span>Đỉnh sáng 90p</span>
          </button>
        </div>
      </div>

      <div className="circadian-stage">
        {/* Interactive 24h Heliodon SVG Instrument */}
        <div className="heliodon-dial-wrap">
          <svg
            ref={svgRef}
            viewBox="0 0 420 420"
            className="heliodon-svg"
            role="group"
            aria-label="Đồng hồ nhịp sinh học 24 giờ với các phiên làm việc sâu kéo thả được"
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerCancel={handleSvgPointerUp}
            onPointerLeave={() => setHoverDialMinutes(null)}
            onDoubleClick={handleDialDoubleClick}
          >
            <defs>
              <radialGradient id="dialPlateGrad" cx="50%" cy="40%" r="60%">
                <stop offset="0%" stopColor="var(--plate-bg)" />
                <stop offset="100%" stopColor="var(--bay-bg)" />
              </radialGradient>
              <linearGradient id="dayNightRim" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="var(--signal-orange)" stopOpacity="0.62" />
                <stop offset="48%" stopColor="var(--signal-ochre)" stopOpacity="0.34" />
                <stop offset="52%" stopColor="var(--signal-cobalt)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--signal-cobalt)" stopOpacity="0.52" />
              </linearGradient>
            </defs>

            {/* Outer Machined Bezel */}
            <circle
              cx={CX}
              cy={CY}
              r={198}
              fill="url(#dialPlateGrad)"
              stroke="var(--seam-strong)"
              strokeWidth="1.6"
            />
            <circle
              cx={CX}
              cy={CY}
              r={180}
              fill="none"
              stroke="url(#dayNightRim)"
              strokeWidth="4.5"
            />

            {/* Astronomical Horizon Line (06:00 Sunrise Left <-> 18:00 Sunset Right) */}
            <line
              x1={24}
              y1={CY}
              x2={396}
              y2={CY}
              stroke="var(--seam-strong)"
              strokeWidth="1"
              strokeDasharray="3 4"
            />

            {/* Peak Golden Window Guides (08:00-11:30 & 16:00-19:00) */}
            <path
              d={describeArcStroke(CX, CY, 136, 480, 210)}
              fill="none"
              stroke="var(--signal-orange)"
              strokeWidth="3.5"
              strokeOpacity="0.46"
              strokeLinecap="round"
            />
            <path
              d={describeArcStroke(CX, CY, 136, 960, 180)}
              fill="none"
              stroke="var(--signal-ochre)"
              strokeWidth="3.5"
              strokeOpacity="0.46"
              strokeLinecap="round"
            />

            {/* Biological Circadian Energy Contour */}
            <circle
              cx={CX}
              cy={CY}
              r={104}
              fill="none"
              stroke="var(--seam-dark)"
              strokeWidth="1"
            />
            <path
              d={circadianCurvePath}
              fill="var(--signal-orange-soft)"
              stroke="var(--signal-orange)"
              strokeWidth="1.6"
              strokeOpacity="0.72"
            />

            {/* 24-Hour Precision Ticks & Numerals */}
            {Array.from({ length: 48 }).map((_, idx) => {
              const minutes = idx * 30;
              const isHour = idx % 2 === 0;
              const hour = minutes / 60;
              const isCardinal = hour % 3 === 0;
              const angle = minutesToAngleDeg(minutes);
              const inner = polarToCartesian(
                CX,
                CY,
                isCardinal ? 182 : isHour ? 186 : 190,
                angle
              );
              const outer = polarToCartesian(CX, CY, 195, angle);
              const labelPos = polarToCartesian(CX, CY, 208, angle);

              return (
                <g key={minutes}>
                  <line
                    x1={inner.x}
                    y1={inner.y}
                    x2={outer.x}
                    y2={outer.y}
                    stroke={isCardinal ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                    strokeWidth={isCardinal ? 1.8 : 1}
                  />
                  {isCardinal && (
                    <text
                      x={labelPos.x}
                      y={labelPos.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="var(--ink-secondary)"
                      fontSize="10.5"
                      fontWeight="600"
                      className="mono"
                    >
                      {String(hour).padStart(2, '0')}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Session Track Groove */}
            <circle
              cx={CX}
              cy={CY}
              r={157}
              fill="none"
              stroke="var(--seam-dark)"
              strokeWidth="26"
              strokeOpacity="0.34"
            />

            {/* Hover Radar Needle Reticle */}
            {hoverPos && hoverDialMinutes !== null && (
              <g pointerEvents="none">
                <line
                  x1={CX}
                  y1={CY}
                  x2={hoverPos.x}
                  y2={hoverPos.y}
                  stroke="var(--signal-cobalt)"
                  strokeOpacity="0.45"
                  strokeWidth="1.2"
                  strokeDasharray="2 3"
                />
                <circle
                  cx={hoverPos.x}
                  cy={hoverPos.y}
                  r={4}
                  fill="var(--signal-cobalt)"
                  fillOpacity="0.7"
                />
              </g>
            )}

            {/* Draggable Deep Work Session Arcs (Selected always rendered on top) */}
            {orderedSessions.map((session) => {
              const isSelected = selectedSession?.id === session.id;
              const isActive = session.status === 'active';
              const isDone = session.status === 'completed';
              const isGrabbed = dragState?.sessionId === session.id;

              const hasOverlap = sessions.some(
                (other) =>
                  other.id !== session.id &&
                  doSessionsOverlap(
                    session.startMinutes,
                    session.durationMinutes,
                    other.startMinutes,
                    other.durationMinutes
                  )
              );

              const innerR = hasOverlap && !isSelected ? 142 : 144;
              const outerR = hasOverlap && !isSelected ? 160 : 170;

              const fill = isDone
                ? 'var(--signal-moss)'
                : isActive
                  ? 'var(--signal-orange)'
                  : isSelected
                    ? 'var(--signal-cobalt)'
                    : 'var(--ink-secondary)';

              const sectorPath = describeAnnularSector(
                CX,
                CY,
                innerR,
                outerR,
                session.startMinutes,
                session.durationMinutes
              );

              const endAngle = minutesToAngleDeg(
                session.startMinutes + session.durationMinutes
              );
              const resizeKnob = polarToCartesian(CX, CY, (innerR + outerR) / 2, endAngle);

              return (
                <g key={session.id}>
                  {(isActive || isGrabbed) && (
                    <path
                      d={describeAnnularSector(
                        CX,
                        CY,
                        innerR - 3,
                        outerR + 3,
                        session.startMinutes,
                        session.durationMinutes
                      )}
                      fill={isActive ? 'var(--signal-orange)' : 'var(--signal-cobalt)'}
                      fillOpacity="0.22"
                      pointerEvents="none"
                    />
                  )}

                  <path
                    d={sectorPath}
                    data-session-id={session.id}
                    data-session-status={session.status}
                    data-start-minutes={session.startMinutes}
                    data-duration-minutes={session.durationMinutes}
                    fill={fill}
                    fillOpacity={isSelected || isActive ? 0.96 : 0.66}
                    stroke={isSelected ? 'var(--ink-primary)' : 'var(--plate-bg)'}
                    strokeWidth={isSelected ? 2.1 : 1.2}
                    style={{ cursor: session.status === 'planned' ? 'grab' : 'pointer' }}
                    onPointerDown={(e) => handleSessionPointerDown(e, session, 'move')}
                  >
                    <title>
                      {`${session.title} (${formatMinutesToClock(session.startMinutes)} · ${session.durationMinutes} phút)`}
                    </title>
                  </path>

                  {isSelected && session.status === 'planned' && (
                    <circle
                      cx={resizeKnob.x}
                      cy={resizeKnob.y}
                      r={7.5}
                      data-resize-session-id={session.id}
                      fill="var(--cap-bg)"
                      stroke="var(--ink-primary)"
                      strokeWidth="2"
                      style={{ cursor: 'ew-resize' }}
                      onPointerDown={(e) => handleSessionPointerDown(e, session, 'resize')}
                    >
                      <title>Kéo đầu mút này để thay đổi thời lượng phiên</title>
                    </circle>
                  )}
                </g>
              );
            })}

            {/* Current Solar Position Ray & Interactive Sun Orb */}
            <line
              x1={CX}
              y1={CY}
              x2={sunPos.x}
              y2={sunPos.y}
              stroke={circadian.horizonColor}
              strokeWidth="1.6"
              strokeDasharray="2 3"
            />
            <g
              style={{ cursor: 'grab' }}
              onPointerDown={handleSunPointerDown}
              role="slider"
              tabIndex={0}
              aria-label="Vị trí mặt trời 24 giờ (kéo để xem trước ánh sáng theo giờ)"
              aria-valuemin={0}
              aria-valuemax={1439}
              aria-valuenow={circadian.minutesOfDay}
              aria-valuetext={`${circadian.formattedTime} - ${circadian.phaseLabel}`}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  triggerTactileDetent(0.35, 1.15);
                  onChangePreviewMinutes(snapToQuarterHour(circadian.minutesOfDay + 30));
                } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  triggerTactileDetent(0.35, 1.15);
                  onChangePreviewMinutes(snapToQuarterHour(circadian.minutesOfDay - 30));
                } else if (e.key === 'End') {
                  e.preventDefault();
                  triggerTactileDetent(0.35, 1.15);
                  onChangePreviewMinutes(1425);
                } else if (e.key === 'Home' || (e.key === 'Escape' && previewMinutes !== null)) {
                  e.preventDefault();
                  triggerTactileDetent(0.45, 0.9);
                  onChangePreviewMinutes(null);
                }
              }}
            >
              <circle
                cx={sunPos.x}
                cy={sunPos.y}
                r={15}
                fill={circadian.horizonColor}
                fillOpacity="0.28"
              />
              <circle
                cx={sunPos.x}
                cy={sunPos.y}
                r={8}
                fill={circadian.horizonColor}
                stroke="#FFFFFF"
                strokeWidth="2.2"
              />
            </g>

            {/* Celebratory Solar Meridian Completion Ripple */}
            {completionPulseKey > 0 && (
              <circle
                key={`pulse-${completionPulseKey}`}
                cx={CX}
                cy={CY}
                r={98}
                fill="none"
                stroke="var(--signal-moss)"
                strokeWidth="4"
                className="heliodon-completion-ring"
                pointerEvents="none"
              />
            )}

            {/* Center Recessed Circular OLED Hub */}
            <circle
              cx={CX}
              cy={CY}
              r={94}
              fill="var(--oled-bg)"
              stroke="var(--oled-border)"
              strokeWidth="4"
            />

            {activeLockedSession ? (
              <g>
                {/* Live OLED Perimeter Progress Ring */}
                <circle
                  cx={CX}
                  cy={CY}
                  r={85}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="2.5"
                />
                <path
                  d={describeArcStroke(CX, CY, 85, 720, lockedProgressMinutes)}
                  fill="none"
                  stroke="var(--signal-orange)"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <text
                  x={CX}
                  y={CY - 42}
                  textAnchor="middle"
                  fill="var(--signal-orange)"
                  fontSize="9.5"
                  fontWeight="700"
                  className="mono"
                >
                  {activeLockedSession.isRunning ? '● ĐANG KHÓA MỤC TIÊU' : '❚❚ TẠM DỪNG PHIÊN'}
                </text>
                <text
                  x={CX}
                  y={CY - 5}
                  textAnchor="middle"
                  fill="var(--oled-ink)"
                  fontSize="31"
                  fontWeight="700"
                  className="mono"
                >
                  {formatSecondsToCountdown(activeLockedSession.remainingSeconds)}
                </text>
                <text
                  x={CX}
                  y={CY + 22}
                  textAnchor="middle"
                  fill="var(--oled-dim)"
                  fontSize="11"
                  className="mono"
                >
                  {formatMinutesToClock(activeLockedSession.startMinutes)} ·{' '}
                  {activeLockedSession.durationMinutes} PHÚT
                </text>
                <text
                  x={CX}
                  y={CY + 45}
                  textAnchor="middle"
                  fill="#84CC16"
                  fontSize="10.5"
                  fontWeight="600"
                  className="mono"
                >
                  ĐỘ KHỚP {computeSessionAlignment(activeLockedSession.startMinutes, activeLockedSession.durationMinutes)}%
                </text>
              </g>
            ) : (
              <g>
                <text
                  x={CX}
                  y={CY - 42}
                  textAnchor="middle"
                  fill="var(--oled-dim)"
                  fontSize="10"
                  fontWeight="600"
                  className="mono"
                >
                  {hoverDialMinutes !== null
                    ? `TRỎ ${formatMinutesToClock(hoverDialMinutes)}`
                    : previewMinutes !== null
                      ? 'XEM TRƯỚC QUANG HỌC'
                      : 'NHỊP MẶT TRỜI THỰC'}
                </text>
                <text
                  x={CX}
                  y={CY - 4}
                  textAnchor="middle"
                  fill="var(--oled-ink)"
                  fontSize="34"
                  fontWeight="700"
                  className="mono"
                >
                  {circadian.formattedTime}
                </text>
                <text
                  x={CX}
                  y={CY + 24}
                  textAnchor="middle"
                  fill={circadian.horizonColor}
                  fontSize="11.5"
                  fontWeight="600"
                >
                  {hoverDialMinutes !== null
                    ? `Tỉnh táo ${computeCircadianEnergy(hoverDialMinutes)}%`
                    : `Sinh lực ${circadian.energyScore}%`}
                </text>
                <text
                  x={CX}
                  y={CY + 46}
                  textAnchor="middle"
                  fill="var(--oled-dim)"
                  fontSize="10"
                  className="mono"
                >
                  {hoverDialMinutes !== null ? 'NHÁY ĐÚP ĐẶT PHIÊN' : '12H ĐỈNH · 00H ĐÁY'}
                </text>
              </g>
            )}
          </svg>
        </div>

        {/* Right Side: Single-Target Focus Lock Console */}
        <div className="session-inspector">
          <div className="solar-Banner">
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                <SunMedium
                  size={14}
                  style={{ verticalAlign: '-2px', marginRight: 5, color: circadian.horizonColor }}
                  aria-hidden="true"
                />
                {circadian.phaseLabel}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: 2 }}>
                {circadian.advice}
              </div>
            </div>
          </div>

          {/* Session Selector Chips */}
          {sessions.length > 0 && (
            <div>
              <span className="field-label">Các phiên trên vòng cung ({sessions.length})</span>
              <div
                className="session-pill-list"
                role="tablist"
                aria-label="Danh sách phiên làm việc sâu"
                onKeyDown={(e) => {
                  if (sessions.length === 0) return;
                  const currentIdx = Math.max(
                    0,
                    sessions.findIndex((s) => s.id === selectedSession?.id)
                  );
                  let nextIdx: number | null = null;
                  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                    nextIdx = (currentIdx + 1) % sessions.length;
                  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                    nextIdx = (currentIdx - 1 + sessions.length) % sessions.length;
                  } else if (e.key === 'Home') {
                    nextIdx = 0;
                  } else if (e.key === 'End') {
                    nextIdx = sessions.length - 1;
                  }
                  if (nextIdx !== null) {
                    e.preventDefault();
                    triggerTactileDetent(0.32, 1.05);
                    onSelectSession(sessions[nextIdx].id);
                    const tabs = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                    tabs[nextIdx]?.focus();
                  }
                }}
              >
                {sessions.map((s, idx) => {
                  const isSel = selectedSession?.id === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="tab"
                      tabIndex={isSel ? 0 : -1}
                      aria-selected={isSel}
                      className={`session-chip ${isSel ? 'is-selected' : ''} ${
                        s.status === 'completed' ? 'is-completed' : ''
                      }`}
                      onClick={() => {
                        triggerTactileDetent(0.32, 1.05);
                        onSelectSession(s.id);
                      }}
                    >
                      <span className="mono" style={{ fontWeight: 600 }}>
                        {formatMinutesToClock(s.startMinutes)}
                      </span>
                      <span>· {s.durationMinutes}p</span>
                      {s.status === 'active' && (
                        <span style={{ color: 'var(--signal-orange)', fontWeight: 700 }}>●</span>
                      )}
                      {s.status === 'completed' && (
                        <span style={{ color: 'var(--signal-moss)', fontWeight: 700 }}>✓</span>
                      )}
                      {!s.title && <span>Phiên {idx + 1}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {selectedSession ? (
            <>
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 5,
                  }}
                >
                  <label htmlFor="locked-goal-input" className="field-label" style={{ marginBottom: 0 }}>
                    Mục tiêu duy nhất của phiên (Khóa đơn nhiệm)
                  </label>
                  {selectedSession.status === 'active' && (
                    <span
                      className="mono"
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        color: 'var(--ink-orange)',
                        background: 'var(--signal-orange-soft)',
                        padding: '1px 6px',
                        borderRadius: 4,
                      }}
                    >
                      ĐÃ KHÓA
                    </span>
                  )}
                </div>
                <textarea
                  id="locked-goal-input"
                  rows={2}
                  spellCheck={false}
                  className={`hw-input hw-goal-textarea ${
                    selectedSession.status === 'active' ? 'is-locked' : ''
                  }`}
                  value={selectedSession.title}
                  readOnly={selectedSession.status === 'active'}
                  disabled={selectedSession.status === 'completed'}
                  placeholder="Nhập đúng một đầu việc cụ thể cần dứt điểm…"
                  onChange={(e) =>
                    onUpdateSession(selectedSession.id, {
                      title: e.target.value.replace(/\r?\n/g, ' '),
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 8,
                  background: 'var(--bay-bg)',
                  padding: '9px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--seam-dark)',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>Khung giờ</div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    {formatMinutesToClock(selectedSession.startMinutes)}–
                    {formatMinutesToClock(
                      selectedSession.startMinutes + selectedSession.durationMinutes
                    )}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>Thời lượng</div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    {selectedSession.durationMinutes} phút
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>
                    Độ khớp sinh học
                  </div>
                  <div
                    className="mono"
                    style={{
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      color:
                        selectedAlignment >= 75
                          ? 'var(--ink-moss)'
                          : selectedAlignment >= 55
                            ? 'var(--ink-ochre)'
                            : 'var(--ink-primary)',
                    }}
                  >
                    {selectedAlignment}% {selectedAlignment >= 75 ? '· Giờ vàng' : ''}
                  </div>
                </div>
              </div>

              {/* Fine-tune Time & Duration Hardware Keys */}
              {selectedSession.status !== 'completed' && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="hw-key hw-key--compact"
                    disabled={selectedSession.status === 'active'}
                    title={
                      selectedSession.status === 'active'
                        ? 'Mở khóa phiên trước khi dời khung giờ'
                        : 'Dời khung giờ lùi 30 phút'
                    }
                    onClick={() => {
                      triggerTactileDetent(0.4, 0.92);
                      onUpdateSession(selectedSession.id, {
                        startMinutes: snapToQuarterHour(selectedSession.startMinutes - 30),
                      });
                    }}
                  >
                    Lùi 30p
                  </button>
                  <button
                    type="button"
                    className="hw-key hw-key--compact"
                    disabled={selectedSession.status === 'active'}
                    title={
                      selectedSession.status === 'active'
                        ? 'Mở khóa phiên trước khi dời khung giờ'
                        : 'Dời khung giờ tiến 30 phút'
                    }
                    onClick={() => {
                      triggerTactileDetent(0.4, 1.08);
                      onUpdateSession(selectedSession.id, {
                        startMinutes: snapToQuarterHour(selectedSession.startMinutes + 30),
                      });
                    }}
                  >
                    Tiến 30p
                  </button>
                  <button
                    type="button"
                    className="hw-key hw-key--compact"
                    onClick={() => onExtendSession(selectedSession.id, -15)}
                    disabled={selectedSession.durationMinutes <= 15}
                  >
                    -15p
                  </button>
                  <button
                    type="button"
                    className="hw-key hw-key--compact"
                    onClick={() => onExtendSession(selectedSession.id, 15)}
                    disabled={selectedSession.durationMinutes >= 240}
                  >
                    +15p
                  </button>
                  <button
                    type="button"
                    className="hw-key hw-key--compact"
                    style={{ marginLeft: 'auto' }}
                    disabled={selectedSession.status === 'active'}
                    title={
                      selectedSession.status === 'active'
                        ? 'Mở khóa phiên trước khi xóa'
                        : 'Xóa phiên làm việc này'
                    }
                    onClick={() => onDeleteSession(selectedSession.id)}
                    aria-label="Xóa phiên làm việc này"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Primary Focus Lock Action Row */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {selectedSession.status === 'planned' && (
                  <button
                    type="button"
                    className="hw-key hw-key--orange"
                    style={{ flex: 1 }}
                    onClick={() => onToggleLockSession(selectedSession.id)}
                  >
                    <Lock size={15} aria-hidden="true" />
                    <span>Khóa mục tiêu &amp; bắt đầu phiên</span>
                  </button>
                )}

                {selectedSession.status === 'active' && (
                  <>
                    <button
                      type="button"
                      className="hw-key hw-key--orange"
                      style={{ flex: 1 }}
                      onClick={() => onToggleRunTimer(selectedSession.id)}
                    >
                      {selectedSession.isRunning ? (
                        <>
                          <Pause size={15} aria-hidden="true" />
                          <span>Tạm dừng ({formatSecondsToCountdown(selectedSession.remainingSeconds)})</span>
                        </>
                      ) : (
                        <>
                          <Play size={15} aria-hidden="true" />
                          <span>Tiếp tục đếm ({formatSecondsToCountdown(selectedSession.remainingSeconds)})</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      className="hw-key hw-key--moss"
                      onClick={() => onCompleteSession(selectedSession.id)}
                    >
                      <CheckCircle2 size={15} aria-hidden="true" />
                      <span>Hoàn thành</span>
                    </button>

                    <button
                      type="button"
                      className="hw-key"
                      onClick={() => onToggleLockSession(selectedSession.id)}
                      aria-label="Mở khóa phiên và đưa về trạng thái kế hoạch"
                      title="Mở khóa phiên và đưa về trạng thái kế hoạch"
                    >
                      <Unlock size={15} aria-hidden="true" />
                    </button>
                  </>
                )}

                {selectedSession.status === 'completed' && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: 8,
                      background: 'var(--signal-moss-soft)',
                      color: 'var(--ink-moss)',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                    }}
                  >
                    <span>✓ Đã hoàn tất phiên sâu này</span>
                    <button
                      type="button"
                      className="hw-key hw-key--compact"
                      onClick={() =>
                        onUpdateSession(selectedSession.id, {
                          status: 'planned',
                          remainingSeconds: selectedSession.durationMinutes * 60,
                          focusedSeconds: 0,
                          completedAt: undefined,
                          isRunning: false,
                        })
                      }
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>Đặt lại</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div style={{ padding: '16px 0', textAlign: 'center', color: 'var(--ink-secondary)' }}>
              <p style={{ margin: '0 0 10px' }}>Chưa có phiên làm việc nào trên vòng cung 24 giờ.</p>
              <button type="button" className="hw-key hw-key--orange" onClick={() => onAddSession(60)}>
                <Plus size={15} aria-hidden="true" />
                <span>Tạo phiên 60 phút đầu tiên</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

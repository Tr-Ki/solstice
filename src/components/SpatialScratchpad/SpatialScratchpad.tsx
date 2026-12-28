import {
  CheckSquare,
  Download,
  GitBranch,
  GripHorizontal,
  LayoutGrid,
  Link2,
  Maximize2,
  Minimize2,
  Plus,
  StickyNote,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { triggerTactileDetent } from '../../lib/haptics';
import { useReducedMotion } from '../../lib/useReducedMotion';
import type { CardAccent, CardLink, ScratchCard, ScratchCardType } from '../../types/solstice';

interface SpatialScratchpadProps {
  cards: ScratchCard[];
  links: CardLink[];
  isExpanded: boolean;
  onToggleExpand: () => void;
  onAddCard: (type: ScratchCardType, parentCardId?: string) => void;
  onUpdateCard: (id: string, patch: Partial<ScratchCard>) => void;
  onDeleteCard: (id: string) => void;
  onAddLink: (fromId: string, toId: string) => void;
  onUpdateLinkLabel: (linkId: string, label: string) => void;
  onDeleteLink: (linkId: string) => void;
  onAutoArrange: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

const ACCENTS: CardAccent[] = ['orange', 'cobalt', 'moss', 'ochre'];
const CARD_WIDTH = 268;
const PORT_Y_OFFSET = 52;
const GRID_SNAP = 16;
const MAGNETIC_THRESHOLD = 12;

interface ComputedCable {
  link: CardLink;
  fromTitle: string;
  toTitle: string;
  pathD: string;
  midX: number;
  midY: number;
}

function computeCable(link: CardLink, fromCard: ScratchCard, toCard: ScratchCard): ComputedCable {
  const fromY = fromCard.y + PORT_Y_OFFSET;
  const toY = toCard.y + PORT_Y_OFFSET;

  let p0x: number;
  const p0y = fromY;
  let c1x: number;
  const c1y = fromY;
  let c2x: number;
  const c2y = toY;
  let p3x: number;
  const p3y = toY;

  if (toCard.x >= fromCard.x + CARD_WIDTH * 0.45) {
    p0x = fromCard.x + CARD_WIDTH;
    p3x = toCard.x;
    const span = Math.max(56, Math.abs(p3x - p0x) * 0.5);
    c1x = p0x + span;
    c2x = p3x - span;
  } else if (fromCard.x >= toCard.x + CARD_WIDTH * 0.45) {
    p0x = fromCard.x;
    p3x = toCard.x + CARD_WIDTH;
    const span = Math.max(56, Math.abs(p0x - p3x) * 0.5);
    c1x = p0x - span;
    c2x = p3x + span;
  } else {
    p0x = fromCard.x + CARD_WIDTH;
    p3x = toCard.x + CARD_WIDTH;
    const outerBow = Math.max(p0x, p3x) + 72;
    c1x = outerBow;
    c2x = outerBow;
  }

  const pathD = `M ${p0x.toFixed(1)} ${p0y.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p3x.toFixed(1)} ${p3y.toFixed(1)}`;
  const midX = 0.125 * p0x + 0.375 * c1x + 0.375 * c2x + 0.125 * p3x;
  const midY = 0.125 * p0y + 0.375 * c1y + 0.375 * c2y + 0.125 * p3y;

  return {
    link,
    fromTitle: fromCard.title || 'Thẻ nguồn',
    toTitle: toCard.title || 'Thẻ đích',
    pathD,
    midX,
    midY,
  };
}

export function SpatialScratchpad({
  cards,
  links,
  isExpanded,
  onToggleExpand,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
  onAddLink,
  onUpdateLinkLabel,
  onDeleteLink,
  onAutoArrange,
  onExportBackup,
  onImportBackup,
}: SpatialScratchpadProps) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(cards[0]?.id ?? null);
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [dragTiltDeg, setDragTiltDeg] = useState<number>(0);
  const [snapGuides, setSnapGuides] = useState<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });

  const [linkingFromId, setLinkingFromId] = useState<string | null>(null);
  const [liveCableCursor, setLiveCableCursor] = useState<{ x: number; y: number } | null>(null);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [newStepDrafts, setNewStepDrafts] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const inertiaRafRef = useRef<number | null>(null);
  const lastInertiaPosRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const cardsRef = useRef<ScratchCard[]>(cards);
  const prefersReducedMotion = useReducedMotion();

  const cancelInertia = () => {
    if (inertiaRafRef.current !== null) {
      window.cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
    lastInertiaPosRef.current = null;
  };

  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);

  // Never keep dangling selection or link-source IDs if a card was deleted or workspace reset
  const activeSelectedCardId = useMemo(
    () =>
      selectedCardId && cards.some((c) => c.id === selectedCardId)
        ? selectedCardId
        : (cards[0]?.id ?? null),
    [selectedCardId, cards]
  );

  const activeLinkingFromId = useMemo(
    () => (linkingFromId && cards.some((c) => c.id === linkingFromId) ? linkingFromId : null),
    [linkingFromId, cards]
  );

  useEffect(() => {
    if (!activeLinkingFromId) return undefined;
    const handleEscapeLink = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLinkingFromId(null);
        setLiveCableCursor(null);
      }
    };
    window.addEventListener('keydown', handleEscapeLink);
    return () => window.removeEventListener('keydown', handleEscapeLink);
  }, [activeLinkingFromId]);

  const dragRef = useRef<{
    cardId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    lastClientX: number;
    lastClientY: number;
    lastTs: number;
    vx: number;
    vy: number;
    currentRawX: number;
    currentRawY: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      cancelInertia();
    };
  }, []);

  const snapWithMagneticGuides = (
    cardId: string,
    rawX: number,
    rawY: number,
    enableGuides: boolean,
    cardList: ScratchCard[] = cardsRef.current
  ): { x: number; y: number; guideX: number | null; guideY: number | null } => {
    let targetX = Math.max(16, rawX);
    let targetY = Math.max(16, rawY);
    let guideX: number | null = null;
    let guideY: number | null = null;

    if (enableGuides) {
      for (const other of cardList) {
        if (other.id === cardId) continue;
        if (guideX === null && Math.abs(targetX - other.x) <= MAGNETIC_THRESHOLD) {
          targetX = other.x;
          guideX = other.x;
        }
        if (guideY === null && Math.abs(targetY - other.y) <= MAGNETIC_THRESHOLD) {
          targetY = other.y;
          guideY = other.y;
        }
      }
    }

    return {
      x: guideX ?? Math.max(16, Math.round(targetX / GRID_SNAP) * GRID_SNAP),
      y: guideY ?? Math.max(16, Math.round(targetY / GRID_SNAP) * GRID_SNAP),
      guideX,
      guideY,
    };
  };

  const handleBarPointerDown = (e: React.PointerEvent<HTMLDivElement>, card: ScratchCard) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    cancelInertia();

    setSelectedCardId(card.id);
    setDraggingCardId(card.id);
    setDragTiltDeg(0);
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    triggerTactileDetent(0.34, 1.05);

    const now = performance.now();
    dragRef.current = {
      cardId: card.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: card.x,
      originY: card.y,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      lastTs: now,
      vx: 0,
      vy: 0,
      currentRawX: card.x,
      currentRawY: card.y,
    };
  };

  const handleBarPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    const now = performance.now();
    const dt = Math.max(8, now - drag.lastTs);
    const instVx = ((e.clientX - drag.lastClientX) / dt) * 16;
    const instVy = ((e.clientY - drag.lastClientY) / dt) * 16;

    drag.vx = drag.vx * 0.55 + instVx * 0.45;
    drag.vy = drag.vy * 0.55 + instVy * 0.45;
    drag.lastClientX = e.clientX;
    drag.lastClientY = e.clientY;
    drag.lastTs = now;

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    const rawX = Math.max(16, drag.originX + dx);
    const rawY = Math.max(16, drag.originY + dy);
    drag.currentRawX = rawX;
    drag.currentRawY = rawY;

    if (!prefersReducedMotion) {
      setDragTiltDeg(Math.max(-3.2, Math.min(3.2, drag.vx * 0.16)));
    }

    const snapped = snapWithMagneticGuides(drag.cardId, rawX, rawY, true, cards);
    setSnapGuides({ x: snapped.guideX, y: snapped.guideY });
    onUpdateCard(drag.cardId, { x: snapped.x, y: snapped.y });
  };

  const handleBarPointerUp = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;

    setDraggingCardId(null);
    setDragTiltDeg(0);
    setSnapGuides({ x: null, y: null });

    const speed = Math.hypot(drag.vx, drag.vy);
    if (!prefersReducedMotion && speed > 2.4) {
      let posX = drag.currentRawX;
      let posY = drag.currentRawY;
      let velX = Math.max(-22, Math.min(22, drag.vx * 0.85));
      let velY = Math.max(-22, Math.min(22, drag.vy * 0.85));
      const targetId = drag.cardId;
      const startCard = cardsRef.current.find((c) => c.id === targetId);
      lastInertiaPosRef.current = startCard
        ? { id: targetId, x: startCard.x, y: startCard.y }
        : null;

      const stepInertia = () => {
        const liveCard = cardsRef.current.find((c) => c.id === targetId);
        const expected = lastInertiaPosRef.current;
        // Abort immediately if card was deleted or externally repositioned (Auto-Arrange, Reset, Undo, Import)
        if (
          !liveCard ||
          !expected ||
          expected.id !== targetId ||
          liveCard.x !== expected.x ||
          liveCard.y !== expected.y
        ) {
          inertiaRafRef.current = null;
          lastInertiaPosRef.current = null;
          return;
        }
        posX = Math.max(16, posX + velX);
        posY = Math.max(16, posY + velY);
        velX *= 0.8;
        velY *= 0.8;

        if (Math.hypot(velX, velY) > 0.9) {
          const nextX = Math.round(posX);
          const nextY = Math.round(posY);
          lastInertiaPosRef.current = { id: targetId, x: nextX, y: nextY };
          onUpdateCard(targetId, { x: nextX, y: nextY });
          inertiaRafRef.current = window.requestAnimationFrame(stepInertia);
        } else {
          const finalSnap = snapWithMagneticGuides(targetId, posX, posY, false, cardsRef.current);
          lastInertiaPosRef.current = null;
          onUpdateCard(targetId, { x: finalSnap.x, y: finalSnap.y });
          triggerTactileDetent(0.32, 1.12);
          inertiaRafRef.current = null;
        }
      };

      inertiaRafRef.current = window.requestAnimationFrame(stepInertia);
      return;
    }

    triggerTactileDetent(0.3, 1.08);
  };

  const handleConnectOrTogglePort = (card: ScratchCard) => {
    if (activeLinkingFromId) {
      if (activeLinkingFromId === card.id) {
        triggerTactileDetent(0.35, 0.9);
        setLinkingFromId(null);
        setLiveCableCursor(null);
      } else {
        triggerTactileDetent(0.62, 1.2);
        onAddLink(activeLinkingFromId, card.id);
        setLinkingFromId(null);
        setLiveCableCursor(null);
        setSelectedCardId(card.id);
      }
      return;
    }

    triggerTactileDetent(0.45, 1.12);
    setLinkingFromId(card.id);
    setLiveCableCursor({
      x: card.x + CARD_WIDTH + 32,
      y: card.y + PORT_Y_OFFSET,
    });
  };

  const handleBarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, card: ScratchCard) => {
    if ((e.target as HTMLElement).tagName === 'BUTTON') return;
    if ((e.key === 'Enter' || e.key === ' ') && activeLinkingFromId) {
      e.preventDefault();
      handleConnectOrTogglePort(card);
      return;
    }
    const step = e.shiftKey ? GRID_SNAP * 4 : GRID_SNAP;
    let nextX = card.x;
    let nextY = card.y;
    let moved = true;

    if (e.key === 'ArrowLeft') nextX = Math.max(16, card.x - step);
    else if (e.key === 'ArrowRight') nextX = card.x + step;
    else if (e.key === 'ArrowUp') nextY = Math.max(16, card.y - step);
    else if (e.key === 'ArrowDown') nextY = card.y + step;
    else moved = false;

    if (moved) {
      e.preventDefault();
      triggerTactileDetent(0.35, 1.05);
      setSelectedCardId(card.id);
      onUpdateCard(card.id, { x: nextX, y: nextY });
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeLinkingFromId || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    setLiveCableCursor({
      x: Math.max(0, e.clientX - rect.left),
      y: Math.max(0, e.clientY - rect.top),
    });
  };

  const handleCardClick = (cardId: string) => {
    if (activeLinkingFromId) {
      if (activeLinkingFromId !== cardId) {
        triggerTactileDetent(0.62, 1.2);
        onAddLink(activeLinkingFromId, cardId);
      }
      setLinkingFromId(null);
      setLiveCableCursor(null);
      setSelectedCardId(cardId);
      return;
    }
    setSelectedCardId(cardId);
  };

  const cycleAccent = (current: CardAccent): CardAccent => {
    const idx = ACCENTS.indexOf(current);
    return ACCENTS[(idx + 1) % ACCENTS.length];
  };

  const addChecklistStep = (card: ScratchCard) => {
    const text = (newStepDrafts[card.id] ?? '').trim();
    if (!text) return;
    triggerTactileDetent(0.38, 1.12);
    const nextItem = {
      id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      done: false,
    };
    onUpdateCard(card.id, { items: [...card.items, nextItem] });
    setNewStepDrafts((prev) => ({ ...prev, [card.id]: '' }));
  };

  const cables = useMemo<ComputedCable[]>(() => {
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    const list: ComputedCable[] = [];
    for (const lnk of links) {
      const fromCard = cardMap.get(lnk.fromId);
      const toCard = cardMap.get(lnk.toId);
      if (fromCard && toCard) {
        list.push(computeCable(lnk, fromCard, toCard));
      }
    }
    return list;
  }, [cards, links]);

  const rubberBandPath = useMemo(() => {
    if (!activeLinkingFromId || !liveCableCursor) return null;
    const src = cards.find((c) => c.id === activeLinkingFromId);
    if (!src) return null;
    const sx = src.x + CARD_WIDTH;
    const sy = src.y + PORT_Y_OFFSET;
    const tx = liveCableCursor.x;
    const ty = liveCableCursor.y;
    const span = Math.max(48, Math.abs(tx - sx) * 0.45);
    const c1x = tx >= sx ? sx + span : sx - span;
    const c2x = tx >= sx ? tx - span : tx + span;
    return `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${sy.toFixed(1)}, ${c2x.toFixed(1)} ${ty.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`;
  }, [activeLinkingFromId, liveCableCursor, cards]);

  const stageWidth = Math.max(960, ...cards.map((c) => c.x + CARD_WIDTH + 120));
  const stageHeight = Math.max(isExpanded ? 640 : 490, ...cards.map((c) => c.y + 300));

  return (
    <div className={`spatial-board-shell ${isExpanded ? 'is-expanded' : ''}`}>
      <div className="spatial-toolbar">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={() => onAddCard('note')}
          >
            <StickyNote size={14} aria-hidden="true" />
            <span>+ Thẻ ghi chú</span>
          </button>

          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={() => onAddCard('checklist')}
          >
            <CheckSquare size={14} aria-hidden="true" />
            <span>+ Danh sách bước</span>
          </button>

          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={() => onAddCard('note', activeSelectedCardId ?? cards[0]?.id)}
            disabled={cards.length === 0}
            title="Tạo nhánh con nối trực tiếp từ thẻ đang chọn"
          >
            <GitBranch size={14} aria-hidden="true" />
            <span>+ Nhánh tư duy</span>
          </button>

          {activeLinkingFromId && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 6,
                background: 'var(--signal-cobalt-soft)',
                color: 'var(--ink-cobalt)',
                fontSize: '0.78rem',
                fontWeight: 600,
              }}
            >
              <Link2 size={13} aria-hidden="true" />
              Chạm vào thẻ đích để cắm dây nối…
              <button
                type="button"
                onClick={() => {
                  setLinkingFromId(null);
                  setLiveCableCursor(null);
                }}
                style={{
                  border: 0,
                  background: 'transparent',
                  color: 'inherit',
                  cursor: 'pointer',
                  width: 24,
                  height: 24,
                  padding: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                aria-label="Hủy chế độ nối dây"
              >
                <X size={13} />
              </button>
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={() => {
              cancelInertia();
              onAutoArrange();
            }}
            title="Căn chỉnh lại toàn bộ thẻ trên lưới tọa độ"
          >
            <LayoutGrid size={14} aria-hidden="true" />
            <span>Sắp xếp gọn</span>
          </button>

          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={onExportBackup}
            title="Xuất toàn bộ dữ liệu bàn làm việc ra tệp JSON cục bộ"
          >
            <Download size={14} aria-hidden="true" />
            <span>Sao lưu</span>
          </button>

          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={() => fileInputRef.current?.click()}
            title="Khôi phục dữ liệu từ tệp JSON sao lưu"
          >
            <Upload size={14} aria-hidden="true" />
            <span>Nạp tệp</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportBackup(file);
                e.target.value = '';
              }
            }}
          />

          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={onToggleExpand}
            aria-pressed={isExpanded}
          >
            {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{isExpanded ? 'Thu gọn' : 'Mở rộng bàn'}</span>
          </button>
        </div>
      </div>

      <div className="spatial-viewport" role="region" aria-label="Mặt phẳng bảng nháp không gian">
        <div
          ref={stageRef}
          className="spatial-stage"
          style={{ width: `${stageWidth}px`, height: `${stageHeight}px` }}
          onPointerMove={handleStagePointerMove}
          onClick={(e) => {
            if (activeLinkingFromId && e.target === e.currentTarget) {
              setLinkingFromId(null);
              setLiveCableCursor(null);
            }
          }}
        >
          {/* SVG Vector Mind-Map Patch Cables + Magnetic Alignment Laser Guides */}
          <svg
            className="spatial-links-svg"
            viewBox={`0 0 ${stageWidth} ${stageHeight}`}
            aria-hidden="true"
          >
            <defs>
              <marker
                id="solsticeArrow"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--signal-cobalt)" />
              </marker>
            </defs>

            {/* Magnetic Snap Alignment Guides */}
            {snapGuides.x !== null && (
              <line
                x1={snapGuides.x}
                y1={0}
                x2={snapGuides.x}
                y2={stageHeight}
                stroke="var(--signal-orange)"
                strokeWidth="1.2"
                strokeDasharray="4 4"
                strokeOpacity="0.7"
              />
            )}
            {snapGuides.y !== null && (
              <line
                x1={0}
                y1={snapGuides.y}
                x2={stageWidth}
                y2={snapGuides.y}
                stroke="var(--signal-orange)"
                strokeWidth="1.2"
                strokeDasharray="4 4"
                strokeOpacity="0.7"
              />
            )}

            {cables.map(({ link, pathD }) => (
              <g key={link.id}>
                <path
                  d={pathD}
                  fill="none"
                  stroke="var(--signal-cobalt)"
                  strokeOpacity="0.18"
                  strokeWidth="5.5"
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke="var(--signal-cobalt)"
                  strokeWidth="2.2"
                  markerEnd="url(#solsticeArrow)"
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke="#93C5FD"
                  strokeWidth="2"
                  strokeDasharray="4 22"
                  className="cable-signal-pulse"
                />
              </g>
            ))}

            {/* Live Rubber-Band Patch Cable following pointer */}
            {rubberBandPath && (
              <path
                d={rubberBandPath}
                fill="none"
                stroke="var(--signal-orange)"
                strokeWidth="2.4"
                strokeDasharray="6 5"
                markerEnd="url(#solsticeArrow)"
              />
            )}
          </svg>

          {/* Elevated Interactive Cable Relationship Badges */}
          {cables.map(({ link, fromTitle, toTitle, midX, midY }) => {
            const isEditing = editingLinkId === link.id;
            return (
              <div
                key={`pill-${link.id}`}
                className="cable-label-pill"
                style={{
                  left: `${midX}px`,
                  top: `${midY}px`,
                }}
              >
                {isEditing ? (
                  <input
                    type="text"
                    className="cable-label-input"
                    value={link.label}
                    aria-label={`Đổi tên dây nối từ ${fromTitle} tới ${toTitle}`}
                    placeholder="liên kết…"
                    autoFocus
                    onChange={(e) => onUpdateLinkLabel(link.id, e.target.value)}
                    onBlur={() => setEditingLinkId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') {
                        e.preventDefault();
                        setEditingLinkId(null);
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="cable-label-btn"
                    onClick={() => setEditingLinkId(link.id)}
                    aria-label={`Đổi tên dây nối ${link.label || 'liên kết'} từ ${fromTitle} tới ${toTitle}`}
                    title="Chạm để đổi tên mối liên hệ"
                  >
                    {link.label || 'liên kết'}
                  </button>
                )}

                <button
                  type="button"
                  className="cable-delete-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (editingLinkId === link.id) setEditingLinkId(null);
                    onDeleteLink(link.id);
                  }}
                  aria-label={`Ngắt dây nối ${link.label || 'liên kết'} giữa ${fromTitle} và ${toTitle}`}
                  title="Ngắt dây nối này"
                >
                  ×
                </button>
              </div>
            );
          })}

          {cards.length === 0 ? (
            <div
              style={{
                padding: '64px 24px',
                textAlign: 'center',
                color: 'var(--ink-secondary)',
              }}
            >
              <p style={{ margin: '0 0 12px', fontWeight: 500 }}>
                Bảng nháp không gian đang trống. Thêm thẻ ghi chú hoặc danh sách bước để phác thảo tư duy.
              </p>
              <button
                type="button"
                className="hw-key hw-key--orange"
                onClick={() => onAddCard('note')}
              >
                <Plus size={15} aria-hidden="true" />
                <span>Tạo thẻ đầu tiên</span>
              </button>
            </div>
          ) : (
            cards.map((card) => {
              const isSelected = activeSelectedCardId === card.id;
              const isDragging = draggingCardId === card.id;
              const isLinkSource = activeLinkingFromId === card.id;
              const isLinkTargetCandidate =
                activeLinkingFromId !== null && activeLinkingFromId !== card.id;
              const doneSteps = card.items.filter((i) => i.done).length;

              return (
                <article
                  key={card.id}
                  className={`scratch-card ${isSelected ? 'is-selected' : ''} ${
                    isDragging ? 'is-dragging' : ''
                  } ${isLinkTargetCandidate ? 'is-link-target' : ''}`}
                  style={{
                    left: `${card.x}px`,
                    top: `${card.y}px`,
                    transform: isDragging
                      ? `scale(1.02) rotate(${dragTiltDeg.toFixed(2)}deg)`
                      : undefined,
                  }}
                  onClick={() => handleCardClick(card.id)}
                  onFocusCapture={() => {
                    if (!activeLinkingFromId) setSelectedCardId(card.id);
                  }}
                >
                  {/* Left Input Terminal Pin */}
                  <span className="card-socket-pin" aria-hidden="true" />

                  {/* Machined Drag & Keyboard-Move Handle Bar */}
                  <div
                    className="scratch-card-bar"
                    tabIndex={0}
                    role="group"
                    aria-label={`Thanh di chuyển thẻ ${card.title || 'ghi chú'} — kéo chuột hoặc dùng phím mũi tên`}
                    onPointerDown={(e) => handleBarPointerDown(e, card)}
                    onPointerMove={handleBarPointerMove}
                    onPointerUp={handleBarPointerUp}
                    onPointerCancel={handleBarPointerUp}
                    onKeyDown={(e) => handleBarKeyDown(e, card)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <button
                        type="button"
                        style={{
                          border: 0,
                          background: 'transparent',
                          cursor: 'pointer',
                          width: 24,
                          height: 24,
                          padding: 0,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerTactileDetent(0.35, 1.15);
                          onUpdateCard(card.id, { accent: cycleAccent(card.accent) });
                        }}
                        aria-label="Đổi màu nhãn thẻ"
                        title="Đổi màu nhãn thẻ"
                      >
                        <span className={`accent-strip accent-strip--${card.accent}`} />
                      </button>
                      <GripHorizontal
                        size={12}
                        color="var(--ink-muted)"
                        aria-hidden="true"
                      />
                      <span
                        className="mono"
                        style={{ fontSize: '0.7rem', color: 'var(--ink-secondary)', fontWeight: 600 }}
                      >
                        {card.type === 'checklist'
                          ? `BƯỚC LÀM (${doneSteps}/${card.items.length})`
                          : 'THẺ GHI CHÚ'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleConnectOrTogglePort(card);
                        }}
                        aria-label={
                          isLinkTargetCandidate
                            ? `Cắm dây nối tới thẻ ${card.title}`
                            : 'Nối dây sơ đồ tư duy từ thẻ này'
                        }
                        title={
                          isLinkTargetCandidate
                            ? 'Chạm hoặc nhấn Enter để cắm dây nối vào thẻ này'
                            : 'Nối dây tới thẻ khác'
                        }
                        style={{
                          border: 0,
                          background: isLinkSource ? 'var(--key-cobalt-bg)' : 'transparent',
                          color: isLinkSource ? '#FFFFFF' : 'var(--ink-secondary)',
                          borderRadius: 4,
                          width: 24,
                          height: 24,
                          padding: 0,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Link2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (linkingFromId === card.id) {
                            setLinkingFromId(null);
                            setLiveCableCursor(null);
                          }
                          onDeleteCard(card.id);
                        }}
                        aria-label={`Xóa thẻ ${card.title}`}
                        style={{
                          border: 0,
                          background: 'transparent',
                          color: 'var(--ink-secondary)',
                          borderRadius: 4,
                          width: 24,
                          height: 24,
                          padding: 0,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Card Content */}
                  <div className="scratch-card-body">
                    <input
                      type="text"
                      spellCheck={false}
                      value={card.title}
                      onChange={(e) => onUpdateCard(card.id, { title: e.target.value })}
                      aria-label="Tiêu đề thẻ"
                      placeholder="Tiêu đề thẻ…"
                      style={{
                        border: 0,
                        background: 'transparent',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        width: '100%',
                        padding: '2px 0',
                        borderBottom: '1px solid transparent',
                      }}
                    />

                    {card.type === 'note' ? (
                      <textarea
                        spellCheck={false}
                        value={card.body}
                        onChange={(e) => onUpdateCard(card.id, { body: e.target.value })}
                        aria-label={`Nội dung ghi chú ${card.title}`}
                        placeholder="Viết phác thảo, ý tưởng hoặc công thức…"
                        rows={4}
                        style={{
                          width: '100%',
                          resize: 'vertical',
                          border: '1px solid var(--seam-dark)',
                          borderRadius: 6,
                          background: 'var(--cap-bg)',
                          padding: '7px 8px',
                          fontSize: '0.82rem',
                          lineHeight: 1.45,
                        }}
                      />
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {card.items.map((item) => (
                          <label
                            key={item.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              minHeight: 24,
                              gap: 7,
                              fontSize: '0.81rem',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={item.done}
                              onChange={() => {
                                triggerTactileDetent(0.35, item.done ? 0.9 : 1.18);
                                const updated = card.items.map((it) =>
                                  it.id === item.id ? { ...it, done: !it.done } : it
                                );
                                onUpdateCard(card.id, { items: updated });
                              }}
                              style={{
                                width: 18,
                                height: 18,
                                margin: 0,
                                flexShrink: 0,
                                cursor: 'pointer',
                                accentColor: 'var(--signal-moss)',
                              }}
                            />
                            <span
                              style={{
                                flex: 1,
                                textDecoration: item.done ? 'line-through' : 'none',
                                color: item.done ? 'var(--ink-muted)' : 'var(--ink-primary)',
                              }}
                            >
                              {item.text}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                onUpdateCard(card.id, {
                                  items: card.items.filter((it) => it.id !== item.id),
                                });
                              }}
                              aria-label={`Xóa bước ${item.text}`}
                              style={{
                                border: 0,
                                background: 'transparent',
                                color: 'var(--ink-muted)',
                                cursor: 'pointer',
                                width: 24,
                                height: 24,
                                padding: 0,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <X size={12} />
                            </button>
                          </label>
                        ))}

                        <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
                          <input
                            type="text"
                            className="hw-input"
                            style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                            placeholder="Thêm bước mới…"
                            aria-label={`Thêm bước mới vào ${card.title}`}
                            value={newStepDrafts[card.id] ?? ''}
                            onChange={(e) =>
                              setNewStepDrafts((prev) => ({ ...prev, [card.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addChecklistStep(card);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="hw-key hw-key--compact"
                            style={{ padding: '4px 8px', minHeight: 28 }}
                            onClick={() => addChecklistStep(card)}
                            aria-label="Thêm bước"
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right Connector Port Jack */}
                  <button
                    type="button"
                    className={`card-port-btn ${isLinkSource ? 'is-linking' : ''}`}
                    title={
                      isLinkTargetCandidate
                        ? 'Chạm hoặc nhấn Enter để cắm dây nối vào cổng này'
                        : 'Chạm để kéo dây nối tư duy sang thẻ khác'
                    }
                    aria-label={
                      isLinkTargetCandidate
                        ? `Cắm dây nối vào cổng của ${card.title}`
                        : `Cổng nối sơ đồ tư duy của ${card.title}`
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      handleConnectOrTogglePort(card);
                    }}
                  >
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: 'currentColor',
                      }}
                    />
                  </button>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

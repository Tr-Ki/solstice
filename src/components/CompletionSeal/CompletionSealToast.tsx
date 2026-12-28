import { Award, FileCheck2, X } from 'lucide-react';
import { useEffect } from 'react';
import { computeSessionAlignment } from '../../lib/circadian';
import type { WorkSession } from '../../types/solstice';

export interface CompletedSessionCelebration {
  session: WorkSession;
  stampedAt: string;
}

interface CompletionSealToastProps {
  celebration: CompletedSessionCelebration | null;
  offsetAboveMini?: boolean;
  onOpenReceipt: () => void;
  onDismiss: () => void;
}

export function CompletionSealToast({
  celebration,
  offsetAboveMini = false,
  onOpenReceipt,
  onDismiss,
}: CompletionSealToastProps) {
  useEffect(() => {
    if (!celebration) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 9500);
    return () => window.clearTimeout(timer);
  }, [celebration, onDismiss]);

  if (!celebration) return null;

  const { session } = celebration;
  const focusedMin = Math.max(
    1,
    Math.round((session.focusedSeconds || session.durationMinutes * 60) / 60)
  );
  const alignment = computeSessionAlignment(session.startMinutes, session.durationMinutes);

  return (
    <div
      className={`completion-seal-card no-print ${offsetAboveMini ? 'is-above-mini' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Chứng nhận hoàn tất phiên làm việc sâu"
    >
      {/* Geometric Meridian Letterpress Stamp Emblem */}
      <div className="completion-seal-emblem" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="56" height="56">
          <circle
            cx="32"
            cy="32"
            r="28"
            fill="none"
            stroke="var(--signal-moss)"
            strokeWidth="1.8"
            strokeDasharray="4 3"
            className="seal-orbit-ring"
          />
          <circle
            cx="32"
            cy="32"
            r="21"
            fill="var(--signal-moss-soft)"
            stroke="var(--signal-moss)"
            strokeWidth="1.6"
          />
          <path
            d="M 23 32.5 L 29 38.5 L 42 25.5"
            fill="none"
            stroke="var(--signal-moss)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className="completion-seal-content">
        <div className="completion-seal-kicker mono">
          <Award size={13} aria-hidden="true" />
          <span>DẤU CHỨNG NHẬN PHIÊN SÂU</span>
        </div>
        <div className="completion-seal-title">
          {session.title || 'Phiên tập trung sâu'}
        </div>
        <div className="completion-seal-metrics mono">
          <span>+{focusedMin} phút sâu</span>
          <span>·</span>
          <span>Khớp sinh học {alignment}%</span>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="hw-key hw-key--compact hw-key--moss"
            onClick={() => {
              onDismiss();
              onOpenReceipt();
            }}
          >
            <FileCheck2 size={13} aria-hidden="true" />
            <span>Xem phiếu năng lượng</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        className="completion-seal-close"
        onClick={onDismiss}
        aria-label="Đóng thông báo chứng nhận phiên"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

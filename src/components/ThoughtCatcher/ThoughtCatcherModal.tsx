import { CornerDownLeft, Lightbulb, ShieldAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface ThoughtCatcherModalProps {
  isOpen: boolean;
  activeSessionTitle?: string;
  onClose: () => void;
  onCaptureThought: (text: string) => void;
}

function ThoughtCatcherDialogInner({
  activeSessionTitle,
  onClose,
  onCaptureThought,
}: Omit<ThoughtCatcherModalProps, 'isOpen'>) {
  const [text, setText] = useState('');
  const [justSavedCount, setJustSavedCount] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', handleKeyDown);
      if (
        previousFocus &&
        document.contains(previousFocus) &&
        !document.querySelector('[role="dialog"]')
      ) {
        previousFocus.focus();
      }
    };
  }, []);

  const submitAndClose = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      onClose();
      return;
    }
    onCaptureThought(trimmed);
    setText('');
    onClose();
  };

  const submitAndKeepOpen = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onCaptureThought(trimmed);
    setText('');
    setJustSavedCount((c) => c + 1);
    inputRef.current?.focus();
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="thought-catcher-title"
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px',
            borderBottom: '1px solid var(--seam-dark)',
            background: 'var(--plate-bg)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lightbulb size={18} color="var(--signal-ochre)" aria-hidden="true" />
            <h2 id="thought-catcher-title" style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
              Hộp bắt ý nghĩ tức thời
            </h2>
          </div>
          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={onClose}
            aria-label="Đóng hộp bắt ý nghĩ"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {activeSessionTitle && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 8,
                background: 'var(--signal-orange-soft)',
                color: 'var(--ink-primary)',
                fontSize: '0.82rem',
              }}
            >
              <ShieldAlert size={15} color="var(--signal-orange)" aria-hidden="true" />
              <span>
                Đang bảo vệ phiên khóa: <strong>{activeSessionTitle}</strong>
              </span>
            </div>
          )}

          <div>
            <label htmlFor="quick-thought-input" className="field-label">
              Ghi nhanh việc vặt hoặc ý tưởng chợt nảy ra để giải phóng đầu óc
            </label>
            <input
              id="quick-thought-input"
              ref={inputRef}
              type="text"
              className="hw-input"
              value={text}
              placeholder="Ví dụ: Gửi hóa đơn điện nước trước 5h chiều…"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.shiftKey) {
                  e.preventDefault();
                  submitAndKeepOpen();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  submitAndClose();
                }
              }}
            />
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '0.77rem', color: 'var(--ink-secondary)' }}>
              {justSavedCount > 0
                ? `Đã cất ${justSavedCount} ý nghĩ vào hộp tạm.`
                : 'Nhấn Enter để cất & đóng ngay · Shift+Enter để nhập tiếp'}
            </span>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="hw-key hw-key--compact"
                onClick={submitAndKeepOpen}
                disabled={!text.trim()}
              >
                <span>Cất &amp; nhập tiếp</span>
              </button>
              <button
                type="button"
                className="hw-key hw-key--orange"
                onClick={submitAndClose}
              >
                <CornerDownLeft size={14} aria-hidden="true" />
                <span>Cất vào hộp tạm</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ThoughtCatcherModal({
  isOpen,
  activeSessionTitle,
  onClose,
  onCaptureThought,
}: ThoughtCatcherModalProps) {
  if (!isOpen) return null;
  return (
    <ThoughtCatcherDialogInner
      activeSessionTitle={activeSessionTitle}
      onClose={onClose}
      onCaptureThought={onCaptureThought}
    />
  );
}

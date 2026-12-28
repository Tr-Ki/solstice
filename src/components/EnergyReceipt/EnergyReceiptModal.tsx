import { Download, Printer, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeCircadianEnergy,
  computeSessionAlignment,
  formatMinutesToClock,
  isMinuteWithinSession,
} from '../../lib/circadian';
import { buildReceiptSummary, renderEnergyReceiptToCanvas } from '../../lib/receiptRenderer';
import type { SolsticeState } from '../../types/solstice';

interface EnergyReceiptModalProps {
  isOpen: boolean;
  state: SolsticeState;
  onUpdateDailyNote: (note: string) => void;
  onClose: () => void;
}

export function EnergyReceiptModal({
  isOpen,
  state,
  onUpdateDailyNote,
  onClose,
}: EnergyReceiptModalProps) {
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const downloadBtnRef = useRef<HTMLButtonElement | null>(null);
  const downloadTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  const summary = useMemo(() => buildReceiptSummary(state), [state]);
  const sortedSessions = useMemo(
    () => [...state.sessions].sort((a, b) => a.startMinutes - b.startMinutes),
    [state.sessions]
  );

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      downloadBtnRef.current?.focus();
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
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
      if (
        previousFocus &&
        document.contains(previousFocus) &&
        !document.querySelector('[role="dialog"]')
      ) {
        previousFocus.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDownloadPng = () => {
    const canvas = renderEnergyReceiptToCanvas(state);
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `${summary.serialCode.toLowerCase()}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloadStatus(`Đã kết xuất ${summary.serialCode.toLowerCase()}.png (1080px sắc nét)`);
    if (downloadTimerRef.current !== null) {
      window.clearTimeout(downloadTimerRef.current);
    }
    downloadTimerRef.current = window.setTimeout(() => {
      setDownloadStatus(null);
      downloadTimerRef.current = null;
    }, 3500);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal-panel modal-panel--receipt"
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-modal-title"
      >
        {/* Top Action Header (hidden when printing) */}
        <div
          className="no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '12px 18px',
            borderBottom: '1px solid var(--seam-dark)',
            background: 'var(--plate-bg)',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h2 id="receipt-modal-title" style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700 }}>
              Phiếu tổng kết ngày — Biên lai năng lượng
            </h2>
            {downloadStatus && (
              <div
                role="status"
                aria-live="polite"
                style={{ fontSize: '0.76rem', color: 'var(--ink-moss)', fontWeight: 600 }}
              >
                ✓ {downloadStatus}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              ref={downloadBtnRef}
              type="button"
              className="hw-key hw-key--orange"
              onClick={handleDownloadPng}
            >
              <Download size={14} aria-hidden="true" />
              <span>Tải ảnh PNG sắc nét</span>
            </button>

            <button
              type="button"
              className="hw-key"
              onClick={handlePrint}
            >
              <Printer size={14} aria-hidden="true" />
              <span>In ấn phẩm</span>
            </button>

            <button
              type="button"
              className="hw-key hw-key--compact"
              onClick={onClose}
              aria-label="Đóng phiếu tổng kết"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Editorial Print Artifact */}
        <div style={{ padding: '18px', overflowY: 'auto', flex: 1 }}>
          <article className="receipt-paper" aria-label="Bản xem trước biên lai năng lượng">
            <div
              style={{
                width: 48,
                height: 6,
                background: '#EA4C1D',
                marginBottom: 12,
              }}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                flexWrap: 'wrap',
                gap: 8,
                borderBottom: '2px solid #181817',
                paddingBottom: 12,
              }}
            >
              <div>
                <div style={{ fontSize: '1.22rem', fontWeight: 700, letterSpacing: '0.02em' }}>
                  SOLSTICE // BIÊN LAI NĂNG LƯỢNG
                </div>
                <div className="mono" style={{ fontSize: '0.75rem', color: '#57554F' }}>
                  MÃ PHIẾU: {summary.serialCode}
                </div>
              </div>
              <div className="mono" style={{ fontSize: '0.76rem', color: '#57554F', fontWeight: 600 }}>
                {summary.dateFormatted.toUpperCase()}
              </div>
            </div>

            {/* 3 KPIs */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 12,
                padding: '14px 0',
                borderBottom: '1.5px solid #181817',
              }}
            >
              <div>
                <div className="mono" style={{ fontSize: '0.7rem', color: '#57554F' }}>
                  TỔNG THỜI GIAN SÂU
                </div>
                <div className="mono" style={{ fontSize: '1.35rem', fontWeight: 700, color: '#B32E06' }}>
                  {summary.totalFocusedMinutes} phút
                </div>
                <div style={{ fontSize: '0.75rem', color: '#57554F' }}>
                  Kế hoạch: {summary.plannedMinutes} phút
                </div>
              </div>

              <div>
                <div className="mono" style={{ fontSize: '0.7rem', color: '#57554F' }}>
                  ĐỘ KHỚP SINH HỌC
                </div>
                <div className="mono" style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                  {summary.averageAlignment}%
                </div>
                <div style={{ fontSize: '0.75rem', color: '#57554F' }}>
                  {summary.completedSessionsCount}/{summary.totalSessionsCount} phiên hoàn tất
                </div>
              </div>

              <div>
                <div className="mono" style={{ fontSize: '0.7rem', color: '#57554F' }}>
                  XAO NHÃNG ĐÃ CHẶN
                </div>
                <div className="mono" style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                  {summary.deflectedThoughtsCount}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#57554F' }}>
                  Bước xong: {summary.completedChecklistSteps}/{summary.totalChecklistSteps}
                </div>
              </div>
            </div>

            {/* 24h Mini Histogram */}
            <div style={{ padding: '14px 0', borderBottom: '1.5px solid #181817' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                  marginBottom: 8,
                }}
              >
                <span className="mono" style={{ fontSize: '0.73rem', fontWeight: 600 }}>
                  PHÂN BỔ NĂNG LƯỢNG &amp; PHIÊN SÂU TRONG 24 GIỜ
                </span>
                <span className="mono" style={{ fontSize: '0.67rem', display: 'flex', gap: 10 }}>
                  <span style={{ color: '#1D6346', fontWeight: 600 }}>■ Đã xong</span>
                  <span style={{ color: '#B32E06', fontWeight: 600 }}>■ Đang khóa</span>
                  <span style={{ color: '#875200', fontWeight: 600 }}>■ Kế hoạch</span>
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(48, minmax(0, 1fr))',
                  alignItems: 'end',
                  gap: 2,
                  height: 58,
                  background: '#EAE7DD',
                  padding: '6px 6px 2px',
                  borderRadius: 3,
                }}
                aria-hidden="true"
              >
                {Array.from({ length: 48 }).map((_, idx) => {
                  const minute = idx * 30;
                  const energy = computeCircadianEnergy(minute);
                  const hasCompleted = state.sessions.some(
                    (s) =>
                      s.status === 'completed' &&
                      isMinuteWithinSession(minute, s.startMinutes, s.durationMinutes)
                  );
                  const hasActive = state.sessions.some(
                    (s) =>
                      s.status === 'active' &&
                      isMinuteWithinSession(minute, s.startMinutes, s.durationMinutes)
                  );
                  const hasPlanned = state.sessions.some(
                    (s) =>
                      s.status === 'planned' &&
                      isMinuteWithinSession(minute, s.startMinutes, s.durationMinutes)
                  );
                  const barColor = hasCompleted
                    ? '#267353'
                    : hasActive
                      ? '#EA4C1D'
                      : hasPlanned
                        ? '#D4941A'
                        : '#B7B1A3';
                  return (
                    <div
                      key={minute}
                      style={{
                        height: `${Math.max(14, energy)}%`,
                        background: barColor,
                        borderRadius: '1px 1px 0 0',
                      }}
                    />
                  );
                })}
              </div>
              <div
                className="mono"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.68rem',
                  color: '#57554F',
                  marginTop: 4,
                }}
              >
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>24:00</span>
              </div>
            </div>

            {/* Sessions Ledger */}
            <div style={{ padding: '14px 0', borderBottom: '1.5px solid #181817' }}>
              <div className="mono" style={{ fontSize: '0.73rem', fontWeight: 600, marginBottom: 8 }}>
                NHẬT KÝ PHIÊN LÀM VIỆC SÂU
              </div>
              {sortedSessions.length === 0 ? (
                <div style={{ color: '#57554F', fontSize: '0.82rem' }}>
                  Chưa có phiên nào được ghi nhận.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {sortedSessions.map((s, idx) => {
                    const align = computeSessionAlignment(s.startMinutes, s.durationMinutes);
                    return (
                      <div
                        key={s.id}
                        style={{
                          paddingBottom: 8,
                          borderBottom:
                            idx < sortedSessions.length - 1 ? '1px dashed #BDB8AA' : 'none',
                        }}
                      >
                        <div
                          className="mono"
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            color:
                              s.status === 'completed'
                                ? '#1D6346'
                                : s.status === 'active'
                                  ? '#B32E06'
                                  : '#875200',
                          }}
                        >
                          <span>
                            {String(idx + 1).padStart(2, '0')}. {formatMinutesToClock(s.startMinutes)}–
                            {formatMinutesToClock(s.startMinutes + s.durationMinutes)}{' '}
                            {s.status === 'completed'
                              ? '[HOÀN TẤT]'
                              : s.status === 'active'
                                ? '[ĐANG KHÓA]'
                                : '[KẾ HOẠCH]'}
                          </span>
                          <span style={{ color: '#57554F' }}>
                            {s.durationMinutes}p · Khớp {align}%
                          </span>
                        </div>
                        <div style={{ fontWeight: 600, fontSize: '0.88rem', marginTop: 2 }}>
                          {s.title || 'Phiên làm việc sâu'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Acoustic & Personal Reflection */}
            <div style={{ padding: '12px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                <span className="mono" style={{ color: '#57554F' }}>
                  ÂM THANH CHỦ ĐẠO:
                </span>
                <strong>{summary.dominantSoundProfile}</strong>
              </div>

              <div>
                <label
                  htmlFor="receipt-daily-note"
                  className="mono"
                  style={{ display: 'block', fontSize: '0.72rem', color: '#57554F', marginBottom: 4 }}
                >
                  GHI CHÚ CHIÊM NGHIỆM CUỐI NGÀY (IN LÊN BIÊN LAI):
                </label>
                <textarea
                  id="receipt-daily-note"
                  rows={2}
                  spellCheck={false}
                  value={state.dailyNote}
                  onChange={(e) =>
                    onUpdateDailyNote(e.target.value.replace(/\r?\n/g, ' '))
                  }
                  placeholder="Ghi một câu đúc kết hành trình làm việc hôm nay…"
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    background: '#ECE9DF',
                    border: '1px solid #C6C1B4',
                    borderRadius: 4,
                    color: '#181817',
                    fontStyle: 'italic',
                    fontSize: '0.84rem',
                    lineHeight: 1.45,
                    resize: 'vertical',
                  }}
                />
              </div>
            </div>

            <div
              className="mono"
              style={{
                marginTop: 8,
                paddingTop: 10,
                borderTop: '1.5px solid #181817',
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.68rem',
                color: '#57554F',
              }}
            >
              <span>LƯU CỤC BỘ 100% // OFFLINE READY</span>
              <span>SOLSTICE FIELD DESK 01</span>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}

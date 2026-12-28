import { CheckCircle2, Pause, Play, Plus, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatMinutesToClock, formatSecondsToCountdown } from '../../lib/circadian';
import type { AudioMixState, WorkSession } from '../../types/solstice';

interface FloatingMiniControllerProps {
  isOpen: boolean;
  pipWindow: Window | null;
  onClose: () => void;
  session: WorkSession | null;
  onToggleSessionPlay: () => void;
  onCompleteSession: () => void;
  audio: AudioMixState;
  onToggleAudio: () => void;
  onQuickThought: (text: string) => void;
}

export function FloatingMiniController({
  isOpen,
  pipWindow,
  onClose,
  session,
  onToggleSessionPlay,
  onCompleteSession,
  audio,
  onToggleAudio,
  onQuickThought,
}: FloatingMiniControllerProps) {
  const [thoughtDraft, setThoughtDraft] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const thoughtInputRef = useRef<HTMLInputElement | null>(null);
  const savedNoticeTimerRef = useRef<number | null>(null);
  const callbacksRef = useRef({ onClose, onToggleSessionPlay, onToggleAudio });

  useEffect(() => {
    callbacksRef.current = { onClose, onToggleSessionPlay, onToggleAudio };
  }, [onClose, onToggleSessionPlay, onToggleAudio]);

  useEffect(() => {
    return () => {
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!pipWindow) return;
    const handleUnload = () => {
      callbacksRef.current.onClose();
    };
    const handlePipKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const isCtrlK = (e.ctrlKey || e.metaKey) && key === 'k';
      const isAltN = e.altKey && key === 'n';
      if (isCtrlK || isAltN) {
        e.preventDefault();
        thoughtInputRef.current?.focus();
        return;
      }
      if (e.altKey && key === 'l') {
        e.preventDefault();
        callbacksRef.current.onToggleSessionPlay();
        return;
      }
      if (e.altKey && key === 's') {
        e.preventDefault();
        callbacksRef.current.onToggleAudio();
      }
    };
    pipWindow.addEventListener('pagehide', handleUnload);
    pipWindow.addEventListener('keydown', handlePipKeyDown);
    return () => {
      pipWindow.removeEventListener('pagehide', handleUnload);
      pipWindow.removeEventListener('keydown', handlePipKeyDown);
    };
  }, [pipWindow]);

  if (!isOpen) return null;

  const handleThoughtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = thoughtDraft.trim();
    if (!trimmed) return;
    onQuickThought(trimmed);
    setThoughtDraft('');
    setSavedNotice(true);
    if (savedNoticeTimerRef.current !== null) {
      window.clearTimeout(savedNoticeTimerRef.current);
    }
    savedNoticeTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
      savedNoticeTimerRef.current = null;
    }, 1600);
  };

  const isCompleted = session?.status === 'completed';
  const RootTag = pipWindow ? 'main' : 'div';
  const TitleTag = pipWindow ? 'h1' : 'span';

  const hudContent = (
    <RootTag
      className={pipWindow ? '' : 'floating-mini-hud no-print'}
      role={pipWindow ? undefined : 'region'}
      aria-label="Bảng điều khiển mini nổi"
      style={
        pipWindow
          ? {
              boxSizing: 'border-box',
              minHeight: '100vh',
              background: '#101214',
              color: '#F2F0EA',
              padding: '12px 14px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '10px',
              overflowX: 'hidden',
              overflowY: 'auto',
              fontFamily: "'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif",
            }
          : undefined
      }
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: session?.isRunning ? '#EA4C1D' : '#84CC16',
            }}
            aria-hidden="true"
          />
          <TitleTag
            className="mono"
            style={{
              margin: 0,
              fontSize: '0.73rem',
              fontWeight: 700,
              letterSpacing: '0.05em',
            }}
          >
            SOLSTICE MINI {pipWindow ? '// NỔI TRÊN MÀN HÌNH' : '// GÓC NỔI'}
          </TitleTag>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng cửa sổ nổi"
          style={{
            border: '1px solid #2A2E33',
            background: '#171A1D',
            color: '#F2F0EA',
            borderRadius: 5,
            width: 24,
            height: 24,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={13} />
        </button>
      </div>

      {session ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            background: '#171A1D',
            border: '1px solid #2A2E33',
            borderRadius: 8,
            padding: '8px 10px',
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              className="mono"
              style={{
                fontSize: isCompleted ? '0.96rem' : '1.32rem',
                fontWeight: 700,
                color: isCompleted ? '#84CC16' : '#F2F0EA',
                lineHeight: 1.2,
              }}
            >
              {isCompleted
                ? `✓ Hoàn tất (${session.durationMinutes}p)`
                : formatSecondsToCountdown(session.remainingSeconds)}
            </div>
            <div
              style={{
                fontSize: '0.75rem',
                color: '#A0A6B0',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={session.title}
            >
              {formatMinutesToClock(session.startMinutes)} · {session.title || 'Phiên làm việc sâu'}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
            {!isCompleted && (
              <button
                type="button"
                onClick={onToggleSessionPlay}
                aria-label={session.isRunning ? 'Tạm dừng phiên' : 'Chạy đồng hồ phiên'}
                style={{
                  border: 0,
                  background: '#C4380E',
                  color: '#FFFFFF',
                  borderRadius: 6,
                  height: 34,
                  padding: '0 10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontWeight: 600,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                {session.isRunning ? <Pause size={14} /> : <Play size={14} />}
                <span>{session.isRunning ? 'Dừng' : 'Chạy'}</span>
              </button>
            )}

            {session.status === 'active' && (
              <button
                type="button"
                onClick={onCompleteSession}
                aria-label="Hoàn thành phiên đang khóa"
                title="Hoàn thành phiên này"
                style={{
                  border: '1px solid #154C36',
                  background: '#1D6848',
                  color: '#FFFFFF',
                  borderRadius: 6,
                  width: 34,
                  height: 34,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <CheckCircle2 size={14} />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleAudio}
              aria-label={audio.isPlaying ? 'Tắt âm nền' : 'Bật âm nền'}
              style={{
                border: '1px solid #2A2E33',
                background: audio.isPlaying ? '#1D6848' : '#202429',
                color: '#FFFFFF',
                borderRadius: 6,
                width: 34,
                height: 34,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {audio.isPlaying ? <Volume2 size={14} /> : <VolumeX size={14} />}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ fontSize: '0.8rem', color: '#A0A6B0' }}>
          Chưa chọn phiên làm việc nào.
        </div>
      )}

      <form onSubmit={handleThoughtSubmit} style={{ display: 'flex', gap: 6 }}>
        <input
          ref={thoughtInputRef}
          type="text"
          value={thoughtDraft}
          onChange={(e) => setThoughtDraft(e.target.value)}
          placeholder={savedNotice ? '✓ Đã cất vào hộp tạm!' : 'Bắt nhanh ý nghĩ xao nhãng…'}
          aria-label="Bắt nhanh ý nghĩ từ cửa sổ nổi"
          style={{
            flex: 1,
            background: '#171A1D',
            color: '#F2F0EA',
            border: '1px solid #2A2E33',
            borderRadius: 6,
            padding: '6px 9px',
            fontSize: '0.78rem',
          }}
        />
        <button
          type="submit"
          aria-label="Lưu ý nghĩ"
          style={{
            border: '1px solid #2A2E33',
            background: '#22262C',
            color: '#F2F0EA',
            borderRadius: 6,
            width: 32,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <Plus size={14} />
        </button>
      </form>
      {savedNotice && (
        <span
          role="status"
          aria-live="polite"
          className="mono"
          style={{ fontSize: '0.68rem', color: '#86EFAC' }}
        >
          ✓ Đã cất ý nghĩ vào hộp tạm
        </span>
      )}
    </RootTag>
  );

  if (pipWindow && pipWindow.document?.body) {
    return createPortal(hudContent, pipWindow.document.body);
  }

  return hudContent;
}

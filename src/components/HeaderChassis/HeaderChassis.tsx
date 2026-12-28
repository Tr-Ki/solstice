import {
  Clock,
  Command,
  ExternalLink,
  FileText,
  HelpCircle,
  Lightbulb,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { CircadianSnapshot } from '../../lib/circadian';
import type { LightingMode } from '../../types/solstice';

interface HeaderChassisProps {
  circadian: CircadianSnapshot;
  isPreviewTime: boolean;
  onResetPreviewTime: () => void;
  lightingMode: LightingMode;
  onChangeLightingMode: (mode: LightingMode) => void;
  unresolvedThoughtsCount: number;
  onOpenThoughtCatcher: () => void;
  onOpenCommandPalette: () => void;
  isTourOpen: boolean;
  onToggleTour: () => void;
  isFloatingOpen: boolean;
  onToggleFloating: () => void;
  onOpenReceipt: () => void;
}

export function HeaderChassis({
  circadian,
  isPreviewTime,
  onResetPreviewTime,
  lightingMode,
  onChangeLightingMode,
  unresolvedThoughtsCount,
  onOpenThoughtCatcher,
  onOpenCommandPalette,
  isTourOpen,
  onToggleTour,
  isFloatingOpen,
  onToggleFloating,
  onOpenReceipt,
}: HeaderChassisProps) {
  const lightingModes: LightingMode[] = ['auto', 'daylight', 'studio'];

  const handleLightingKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = lightingModes.indexOf(lightingMode);
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % lightingModes.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + lightingModes.length) % lightingModes.length;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const nextMode = lightingModes[nextIdx];
      onChangeLightingMode(nextMode);
      const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]');
      buttons[nextIdx]?.focus();
    }
  };

  return (
    <header className="chassis-header no-print">
      <div className="brand-cluster">
        <div className="brand-badge">
          <span className="brand-dot" aria-hidden="true" />
          <h1 className="brand-title mono" translate="no">
            SOLSTICE
          </h1>
        </div>
        <div>
          <div className="brand-product-line">
            Bàn làm việc sâu &amp; điều phối năng lượng
          </div>
          <div className="brand-subtitle">
            <span className="mono">{circadian.formattedTime}</span> · {circadian.phaseLabel} · Sinh lực{' '}
            <span className="mono" style={{ fontWeight: 600 }}>
              {circadian.energyScore}%
            </span>
            {isPreviewTime && (
              <button
                type="button"
                onClick={onResetPreviewTime}
                className="inline-reset-time-btn"
              >
                Về giờ thực
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="header-controls">
        <div
          className="slide-switch"
          role="radiogroup"
          aria-label="Chế độ ánh sáng bàn làm việc"
          onKeyDown={handleLightingKeyDown}
        >
          <button
            type="button"
            role="radio"
            aria-checked={lightingMode === 'auto'}
            className={`slide-switch-option ${lightingMode === 'auto' ? 'is-active' : ''}`}
            onClick={() => onChangeLightingMode('auto')}
            title="Phản chiếu ánh sáng tự động theo thời gian thực trong ngày"
          >
            <Clock size={14} aria-hidden="true" />
            <span>Theo nắng</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lightingMode === 'daylight'}
            className={`slide-switch-option ${lightingMode === 'daylight' ? 'is-active' : ''}`}
            onClick={() => onChangeLightingMode('daylight')}
          >
            <Sun size={14} aria-hidden="true" />
            <span>Bàn sáng</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lightingMode === 'studio'}
            className={`slide-switch-option ${lightingMode === 'studio' ? 'is-active' : ''}`}
            onClick={() => onChangeLightingMode('studio')}
          >
            <Moon size={14} aria-hidden="true" />
            <span>Phòng tối</span>
          </button>
        </div>

        <button
          type="button"
          className="hw-key hw-key--ochre"
          onClick={onOpenThoughtCatcher}
          title="Mở hộp bắt ý nghĩ nhanh (Ctrl+K)"
        >
          <Lightbulb size={15} color="var(--signal-ochre)" aria-hidden="true" />
          <span>Bắt ý nghĩ</span>
          <kbd className="kbd-chip">Ctrl+K</kbd>
          {unresolvedThoughtsCount > 0 && (
            <span className="count-pill mono">
              {unresolvedThoughtsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          className="hw-key"
          onClick={onOpenCommandPalette}
          title="Tìm kiếm mọi thao tác và xem bảng phím tắt (Ctrl+J hoặc /)"
        >
          <Command size={14} aria-hidden="true" />
          <span>Bảng lệnh</span>
          <kbd className="kbd-chip">/</kbd>
        </button>

        <button
          type="button"
          className={`hw-key ${isTourOpen ? 'hw-key--cobalt' : ''}`}
          onClick={onToggleTour}
          aria-pressed={isTourOpen}
          title="Khám phá nhanh các điểm tương tác trên bàn (phím ?)"
        >
          <HelpCircle size={15} aria-hidden="true" />
          <span>Hướng dẫn</span>
        </button>

        <button
          type="button"
          className={`hw-key ${isFloatingOpen ? 'hw-key--moss' : ''}`}
          onClick={onToggleFloating}
          aria-pressed={isFloatingOpen}
          title="Mở bảng điều khiển mini nổi ở góc màn hình khi chuyển ứng dụng"
        >
          <ExternalLink size={15} aria-hidden="true" />
          <span>{isFloatingOpen ? 'Đang nổi mini' : 'Cửa sổ nổi'}</span>
        </button>

        <button
          type="button"
          className="hw-key hw-key--orange"
          onClick={onOpenReceipt}
        >
          <FileText size={15} aria-hidden="true" />
          <span>Biên lai ngày</span>
          <Sparkles size={13} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}

import { ArrowLeft, ArrowRight, Compass, Sparkles, X } from 'lucide-react';
import { triggerTactileDetent } from '../../lib/haptics';

export type TourTargetBay = 'hero' | 'circadian' | 'synth' | 'workbench';

export interface GuidedTourStep {
  id: TourTargetBay;
  title: string;
  description: string;
  actionLabel: string;
  onTriggerDemo: () => void;
}

interface GuidedTourBannerProps {
  isOpen: boolean;
  stepIndex: number;
  steps: GuidedTourStep[];
  onStepChange: (nextIndex: number) => void;
  onDismiss: () => void;
}

export function GuidedTourBanner({
  isOpen,
  stepIndex,
  steps,
  onStepChange,
  onDismiss,
}: GuidedTourBannerProps) {
  if (!isOpen || steps.length === 0) return null;

  const safeIndex = Math.max(0, Math.min(steps.length - 1, stepIndex));
  const current = steps[safeIndex];

  return (
    <section
      className="guided-tour-strip no-print"
      aria-label="Hướng dẫn tương tác nhanh SOLSTICE"
    >
      <div className="guided-tour-main">
        <span className="guided-tour-step-pill mono">
          <Compass size={13} aria-hidden="true" />
          <span>
            BƯỚC {safeIndex + 1}/{steps.length}
          </span>
        </span>

        <div className="guided-tour-copy">
          <strong className="guided-tour-title">{current.title}</strong>
          <span className="guided-tour-desc">{current.description}</span>
        </div>
      </div>

      <div className="guided-tour-controls">
        <button
          type="button"
          className="hw-key hw-key--compact hw-key--orange"
          onClick={() => {
            triggerTactileDetent(0.55, 1.18);
            current.onTriggerDemo();
          }}
        >
          <Sparkles size={13} aria-hidden="true" />
          <span>{current.actionLabel}</span>
        </button>

        <div className="guided-tour-nav">
          <button
            type="button"
            className="hw-key hw-key--compact"
            disabled={safeIndex === 0}
            onClick={() => {
              triggerTactileDetent(0.35, 0.92);
              onStepChange(safeIndex - 1);
            }}
            aria-label="Bước hướng dẫn trước"
          >
            <ArrowLeft size={13} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={() => {
              triggerTactileDetent(0.42, 1.08);
              if (safeIndex + 1 < steps.length) {
                onStepChange(safeIndex + 1);
              } else {
                onDismiss();
              }
            }}
          >
            <span>{safeIndex + 1 < steps.length ? 'Tiếp theo' : 'Hoàn tất'}</span>
            {safeIndex + 1 < steps.length && <ArrowRight size={13} aria-hidden="true" />}
          </button>

          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={() => {
              triggerTactileDetent(0.35, 0.85);
              onDismiss();
            }}
            aria-label="Bỏ qua hướng dẫn"
            title="Đóng thanh hướng dẫn (có thể mở lại bất cứ lúc nào từ nút Hướng dẫn trên thanh đầu)"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

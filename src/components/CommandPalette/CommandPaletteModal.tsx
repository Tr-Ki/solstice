import { Command, CornerDownLeft, Keyboard, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeVietnameseSearch, triggerTactileDetent } from '../../lib/haptics';

export interface PaletteCommandItem {
  id: string;
  group: string;
  label: string;
  keywords: string;
  shortcut?: string;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  commands: PaletteCommandItem[];
  onClose: () => void;
}

const SHORTCUT_REFERENCE: Array<{ keys: string; desc: string }> = [
  { keys: 'Ctrl + K', desc: 'Hộp bắt ý nghĩ nhanh' },
  { keys: 'Ctrl + J hoặc /', desc: 'Mở Bảng điều khiển lệnh' },
  { keys: '?', desc: 'Bật hướng dẫn tương tác 4 bước' },
  { keys: 'Alt + S', desc: 'Bật / tắt âm thanh tổng hợp' },
  { keys: 'Alt + L', desc: 'Khóa hoặc tạm dừng phiên đang chọn' },
  { keys: 'Alt + R', desc: 'Mở Biên lai năng lượng ngày' },
];

function CommandPaletteInner({
  commands,
  onClose,
}: Omit<CommandPaletteModalProps, 'isOpen'>) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = normalizeVietnameseSearch(query);
    if (!q) return commands;
    return commands.filter((cmd) => {
      const hay = normalizeVietnameseSearch(`${cmd.label} ${cmd.group} ${cmd.keywords}`);
      return hay.includes(q);
    });
  }, [commands, query]);

  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  useEffect(() => {
    const activeItem = filtered[safeIndex];
    if (!activeItem) return;
    const optEl = document.getElementById(`cmd-opt-${activeItem.id}`);
    optEl?.scrollIntoView?.({ block: 'nearest' });
  }, [filtered, safeIndex]);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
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

    window.addEventListener('keydown', handleWindowKeyDown);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', handleWindowKeyDown);
      if (
        prevFocus &&
        document.contains(prevFocus) &&
        !document.querySelector('[role="dialog"]')
      ) {
        prevFocus.focus();
      }
    };
  }, []);

  const executeCommand = (cmd: PaletteCommandItem | undefined) => {
    if (!cmd) return;
    triggerTactileDetent(0.55, 1.15);
    onClose();
    cmd.onSelect();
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
        className="modal-panel modal-panel--palette"
        role="dialog"
        aria-modal="true"
        aria-labelledby="command-palette-title"
      >
        <div className="palette-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Command size={17} color="var(--signal-orange)" aria-hidden="true" />
            <h2 id="command-palette-title" style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700 }}>
              Bảng điều khiển lệnh &amp; phím tắt nhanh
            </h2>
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              className={`hw-key hw-key--compact ${showShortcuts ? 'hw-key--orange' : ''}`}
              aria-pressed={showShortcuts}
              onClick={() => {
                triggerTactileDetent(0.38, 1.05);
                setShowShortcuts((s) => !s);
              }}
            >
              <Keyboard size={13} aria-hidden="true" />
              <span>Bảng phím tắt</span>
            </button>
            <button
              type="button"
              className="hw-key hw-key--compact"
              onClick={onClose}
              aria-label="Đóng bảng lệnh"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="palette-search-row">
          <Search size={16} color="var(--ink-muted)" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={filtered.length > 0}
            aria-controls="solstice-command-listbox"
            aria-activedescendant={filtered[safeIndex] ? `cmd-opt-${filtered[safeIndex].id}` : undefined}
            aria-label="Tìm nhanh thao tác bàn làm việc (hỗ trợ gõ không dấu)"
            className="palette-search-input"
            placeholder="Gõ lệnh (vd: mưa đêm, bình minh, khóa mục tiêu, phòng tối, biên lai)…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (filtered.length > 0) {
                  triggerTactileDetent(0.25, 1.1);
                  setActiveIndex((i) => (i + 1) % filtered.length);
                }
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (filtered.length > 0) {
                  triggerTactileDetent(0.25, 0.95);
                  setActiveIndex((i) => (i - 1 + filtered.length) % filtered.length);
                }
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeCommand(filtered[safeIndex]);
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="hw-key hw-key--compact"
              style={{ minHeight: 26, padding: '2px 7px' }}
              onClick={() => {
                setQuery('');
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
            >
              Xóa lọc
            </button>
          )}
        </div>

        {showShortcuts && (
          <div
            className="palette-shortcuts-grid"
            role="group"
            aria-label="Danh mục phím tắt bàn phím"
          >
            {SHORTCUT_REFERENCE.map((sc) => (
              <div key={sc.keys} className="palette-shortcut-item">
                <kbd className="kbd-chip mono">{sc.keys}</kbd>
                <span>{sc.desc}</span>
              </div>
            ))}
          </div>
        )}

        {filtered.length === 0 ? (
          <div id="solstice-command-listbox" className="palette-empty" role="status">
            Không tìm thấy lệnh khớp với “{query}”. Thử gõ “mưa”, “phiên”, “thẻ” hoặc “ánh sáng”.
          </div>
        ) : (
          <div
            id="solstice-command-listbox"
            role="listbox"
            aria-label="Danh sách lệnh thực thi"
            className="palette-list"
          >
            {filtered.map((cmd, idx) => {
              const isHighlighted = idx === safeIndex;
              return (
                <button
                  key={cmd.id}
                  id={`cmd-opt-${cmd.id}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={isHighlighted}
                  className={`palette-option ${isHighlighted ? 'is-highlighted' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeCommand(cmd)}
                >
                  <div className="palette-option-main">
                    <span className="palette-option-group mono">{cmd.group}</span>
                    <span className="palette-option-label">{cmd.label}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {cmd.shortcut && <kbd className="kbd-chip mono">{cmd.shortcut}</kbd>}
                    {isHighlighted && (
                      <CornerDownLeft size={13} color="var(--signal-orange)" aria-hidden="true" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="palette-footer mono">
          <span>↑↓ Di chuyển</span>
          <span>↵ Thực thi ngay</span>
          <span>ESC Đóng</span>
        </div>
      </div>
    </div>
  );
}

export function CommandPaletteModal({
  isOpen,
  commands,
  onClose,
}: CommandPaletteModalProps) {
  if (!isOpen) return null;
  return <CommandPaletteInner commands={commands} onClose={onClose} />;
}

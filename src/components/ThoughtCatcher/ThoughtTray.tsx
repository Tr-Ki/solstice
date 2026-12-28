import { ArrowUpRight, Check, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { CaughtThought } from '../../types/solstice';

interface ThoughtTrayProps {
  thoughts: CaughtThought[];
  onAddThought: (text: string) => void;
  onToggleThought: (id: string) => void;
  onDeleteThought: (id: string) => void;
  onPromoteToBoard: (thought: CaughtThought) => void;
  onClearResolved: () => void;
}

export function ThoughtTray({
  thoughts,
  onAddThought,
  onToggleThought,
  onDeleteThought,
  onPromoteToBoard,
  onClearResolved,
}: ThoughtTrayProps) {
  const [draft, setDraft] = useState('');

  const handleInlineAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAddThought(trimmed);
    setDraft('');
  };

  const resolvedCount = thoughts.filter((t) => t.resolved).length;

  return (
    <div role="region" className="thought-tray-panel" aria-labelledby="thought-tray-heading">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <h3 id="thought-tray-heading" style={{ margin: 0, fontSize: '0.93rem', fontWeight: 700 }}>
            Hộp tạm bắt ý nghĩ ({thoughts.length})
          </h3>
          <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
            Giữ việc vặt khỏi làm đứt mạch tập trung
          </div>
        </div>
        {resolvedCount > 0 && (
          <button
            type="button"
            className="hw-key hw-key--compact"
            onClick={onClearResolved}
            title="Dọn các ý nghĩ đã xử lý xong"
          >
            <span>Dọn ({resolvedCount})</span>
          </button>
        )}
      </div>

      <form onSubmit={handleInlineAdd} style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          className="hw-input"
          style={{ padding: '7px 10px', fontSize: '0.84rem' }}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ném nhanh ý nghĩ vào hộp…"
          aria-label="Nhập nhanh ý nghĩ vào hộp tạm"
        />
        <button
          type="submit"
          className="hw-key hw-key--compact"
          disabled={!draft.trim()}
          aria-label="Thêm vào hộp tạm"
        >
          <Plus size={15} aria-hidden="true" />
        </button>
      </form>

      {thoughts.length === 0 ? (
        <div
          role="status"
          style={{
            padding: '24px 12px',
            textAlign: 'center',
            color: 'var(--ink-secondary)',
            fontSize: '0.82rem',
            border: '1px dashed var(--seam-strong)',
            borderRadius: 8,
          }}
        >
          Tâm trí quang đãng. Khi đang làm sâu mà sực nhớ việc vặt, bấm{' '}
          <kbd className="kbd-chip">Ctrl+K</kbd> để cất vào đây.
        </div>
      ) : (
        <ul className="thought-list" aria-label="Danh sách ý nghĩ đã bắt">
          {thoughts.map((item) => (
            <li
              key={item.id}
              className={`thought-item ${item.resolved ? 'is-resolved' : ''}`}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => onToggleThought(item.id)}
                  aria-label={item.resolved ? 'Đánh dấu chưa xong' : 'Đánh dấu đã xử lý'}
                  aria-pressed={item.resolved}
                  style={{
                    width: 24,
                    height: 24,
                    marginTop: 0,
                    borderRadius: 5,
                    border: '1.5px solid var(--seam-strong)',
                    background: item.resolved ? 'var(--key-moss-bg)' : 'var(--cap-bg)',
                    color: '#FFFFFF',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                    padding: 0,
                  }}
                >
                  {item.resolved && <Check size={12} aria-hidden="true" />}
                </button>
                <span
                  style={{
                    fontSize: '0.84rem',
                    lineHeight: 1.4,
                    textDecoration: item.resolved ? 'line-through' : 'none',
                    wordBreak: 'break-word',
                    flex: 1,
                  }}
                >
                  {item.text}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  paddingLeft: 28,
                }}
              >
                <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                  {item.sessionContext ? `Phiên: ${item.sessionContext.slice(0, 18)}` : 'Lưu cục bộ'}
                </span>

                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="hw-key hw-key--compact"
                    style={{ padding: '2px 7px', minHeight: 24, fontSize: '0.72rem' }}
                    onClick={() => onPromoteToBoard(item)}
                    title="Chuyển ý nghĩ này thành thẻ trên Bảng nháp không gian"
                  >
                    <ArrowUpRight size={12} aria-hidden="true" />
                    <span>Ra bảng</span>
                  </button>
                  <button
                    type="button"
                    className="hw-key hw-key--compact"
                    style={{ padding: '2px 6px', minHeight: 24 }}
                    onClick={() => onDeleteThought(item.id)}
                    aria-label="Xóa ý nghĩ này"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

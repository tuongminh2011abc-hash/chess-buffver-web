import React from 'react';
import type { SavedMatch } from '../utils/matchHistory';

interface MatchHistoryModalProps {
  matches: SavedMatch[];
  onAnalyzeMatch: (match: SavedMatch) => void;
  onDeleteMatch: (id: string) => void;
  onClearAll: () => void;
  onOpenSelfAnalysis: () => void;
  onClose: () => void;
}

function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return '';
  }
}

export const MatchHistoryModal: React.FC<MatchHistoryModalProps> = ({
  matches,
  onAnalyzeMatch,
  onDeleteMatch,
  onClearAll,
  onOpenSelfAnalysis,
  onClose,
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 620, maxHeight: '84vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 19 }}>🕘 Lịch sử ván đấu ({matches.length})</h2>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="chess-btn-secondary" onClick={onOpenSelfAnalysis}>
              🔍 Tự phân tích
            </button>
            <button className="chess-btn-secondary" onClick={onClose} style={{ padding: '4px 10px' }}>
              ✕
            </button>
          </div>
        </div>

        {matches.length === 0 ? (
          <div
            style={{
              padding: 28,
              textAlign: 'center',
              color: '#8b8987',
              background: '#1f1d1b',
              borderRadius: 6,
            }}
          >
            Chưa có ván đấu nào được lưu. Khi kết thúc một trận, ván đấu sẽ tự động lưu tại đây để bạn phân tích lại.
          </div>
        ) : (
          <div className="history-modal-list">
            {matches.map((m) => {
              const badge =
                m.result.winner === 'draw'
                  ? { text: 'Hòa', bg: '#4b4844', color: '#e5e5e5' }
                  : m.result.winner === 'w'
                  ? { text: 'Trắng thắng', bg: 'rgba(129,182,76,0.22)', color: '#95c95c' }
                  : { text: 'Đen thắng', bg: 'rgba(202,52,49,0.22)', color: '#f87171' };

              return (
                <div key={m.id} className="history-modal-item">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                        {m.whiteName} vs {m.blackName}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 4,
                          background: badge.bg,
                          color: badge.color,
                        }}
                      >
                        {badge.text}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          color: m.mode === 'standard' ? '#81b64c' : '#c084fc',
                        }}
                      >
                        {m.mode === 'standard' ? 'Cờ chuẩn' : 'Cờ Buff'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: '#9c9a97', marginTop: 3 }}>
                      {formatDateTime(m.playedAt)} · {m.totalMoves} nước · {m.result.reason}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      className="chess-btn-primary"
                      style={{ padding: '6px 12px', fontSize: 12.5 }}
                      onClick={() => onAnalyzeMatch(m)}
                    >
                      📊 Phân tích
                    </button>
                    <button
                      className="chess-btn-secondary"
                      style={{ padding: '6px 9px', fontSize: 12.5 }}
                      onClick={() => onDeleteMatch(m.id)}
                      title="Xóa ván này"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div
          style={{
            marginTop: 12,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          {matches.length > 0 ? (
            <button className="chess-btn-secondary" onClick={onClearAll}>
              Xóa tất cả lịch sử
            </button>
          ) : (
            <span />
          )}
          <button className="chess-btn-secondary" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

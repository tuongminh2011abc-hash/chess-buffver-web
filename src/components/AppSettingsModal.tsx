import React from 'react';
import type { AppSettings } from '../utils/settings';

interface AppSettingsModalProps {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  onClose: () => void;
}

export const AppSettingsModal: React.FC<AppSettingsModalProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const toggle = (key: keyof AppSettings) => {
    onChange({ ...settings, [key]: !settings[key] });
  };

  const rows: {
    key: keyof AppSettings;
    icon: string;
    title: string;
    desc: string;
  }[] = [
    {
      key: 'soundEnabled',
      icon: settings.soundEnabled ? '🔊' : '🔇',
      title: 'Âm thanh',
      desc: 'Bật/tắt tiếng di quân, ăn quân, chiếu, dùng buff và kết thúc ván.',
    },
    {
      key: 'premoveEnabled',
      icon: '⚡',
      title: 'Premove (Đi trước như Chess.com)',
      desc: 'Cho phép đặt trước 1 nước đi khi chưa tới lượt (đấu Bot hoặc Online). Chuột phải để hủy.',
    },
    {
      key: 'simplifiedMode',
      icon: '✨',
      title: 'Chế độ giản lược hiệu ứng',
      desc: 'Giảm hiệu ứng buff trên bàn cờ để dễ nhìn và mượt hơn trên máy yếu.',
    },
    {
      key: 'showEvalBar',
      icon: '📊',
      title: 'Thanh lợi thế (Eval Bar)',
      desc: 'Hiển thị thanh đánh giá điểm số Trắng/Đen trong chế độ phân tích.',
    },
    {
      key: 'showBestMoveArrow',
      icon: '↗️',
      title: 'Mũi tên gợi ý nước tốt nhất',
      desc: 'Vẽ mũi tên xanh chỉ nước đi tối ưu theo Stockfish trong chế độ phân tích.',
    },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 460 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 19 }}>⚙️ Cài đặt</h2>
          <button className="chess-btn-secondary" onClick={onClose} style={{ padding: '4px 10px' }}>
            ✕
          </button>
        </div>

        <div className="app-settings-list">
          {rows.map((r) => {
            const checked = settings[r.key];
            return (
              <button
                key={r.key}
                type="button"
                className="app-settings-row"
                onClick={() => toggle(r.key)}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, textAlign: 'left' }}>
                  <span style={{ fontSize: 18, lineHeight: 1.2 }}>{r.icon}</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: '#fff' }}>
                      {r.title}
                    </div>
                    <div style={{ fontSize: 12, color: '#9c9a97', marginTop: 2 }}>
                      {r.desc}
                    </div>
                  </div>
                </div>
                <span className={`toggle-pill${checked ? ' on' : ''}`}>
                  <span className="toggle-pill-knob" />
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <button className="chess-btn-primary" onClick={onClose}>
            Xong
          </button>
        </div>
      </div>
    </div>
  );
};

import React from 'react';

interface SidebarProps {
  activeNav: string;
  onSelectNav: (nav: string) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenRules: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  soundEnabled,
  onToggleSound,
  onOpenRules,
  onOpenSettings,
}) => {
  const navItems = [
    { id: 'play', label: 'Chơi', icon: '♟️' },
    { id: 'analysis', label: 'Phân tích', icon: '📊' },
    { id: 'history', label: 'Lịch sử', icon: '🕘' },
    { id: 'sandbox', label: 'Chế độ Test', icon: '🧪' },
    { id: 'puzzles', label: 'Câu đố', icon: '🧩' },
    { id: 'learn', label: 'Học', icon: '🎓' },
  ];

  return (
    <aside className="sidebar">
      <div>
        {/* ChessBuffer Brand Logo */}
        <div className="sidebar-logo" onClick={() => onSelectNav('play')} title="ChessBuffer — Biến Thể Buff Cờ Vua">
          <svg width="26" height="26" viewBox="0 0 36 36">
            <path
              d="M18 4c-3.1 0-5.6 2.5-5.6 5.6 0 1.9.9 3.6 2.4 4.6-2.4 1.4-4 4-4 7 0 2.1.8 4 2.1 5.4-3.7 1.3-6.4 4.8-6.9 9.4h24c-.5-4.6-3.2-8.1-6.9-9.4 1.3-1.4 2.1-3.3 2.1-5.4 0-3-1.6-5.6-4-7 1.5-1 2.4-2.7 2.4-4.6C23.6 6.5 21.1 4 18 4z"
              fill="#81b64c"
            />
          </svg>
          <span className="sidebar-logo-text">ChessBuffer</span>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`sidebar-item ${activeNav === item.id ? 'active' : ''}`}
              onClick={() => onSelectNav(item.id)}
            >
              <span style={{ fontSize: 17, width: 22, textAlign: 'center' }}>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="sidebar-bottom">
        <button className="sidebar-item" onClick={onOpenSettings}>
          <span style={{ fontSize: 16, width: 22, textAlign: 'center' }}>⚙️</span>
          <span>Cài đặt</span>
        </button>
        <button className="sidebar-item" onClick={onOpenRules}>
          <span style={{ fontSize: 16, width: 22, textAlign: 'center' }}>📖</span>
          <span>Luật & Buff</span>
        </button>
        <button className="sidebar-item" onClick={onToggleSound}>
          <span style={{ fontSize: 16, width: 22, textAlign: 'center' }}>
            {soundEnabled ? '🔊' : '🔇'}
          </span>
          <span>{soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}</span>
        </button>
      </div>
    </aside>
  );
};

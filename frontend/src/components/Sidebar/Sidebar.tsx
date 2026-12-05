import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router';
import {
  Home,
  MessageCircle,
  Layers,
  Wrench,
  Box,
  Database,
  FileText,
  Settings,
  BarChart3,
  Rocket,
  Plus,
  Search,
  PanelLeftClose,
  PanelLeft,
} from 'lucide-react';
import { ConversationList } from './ConversationList';
import { useAppStore } from '../../lib/store';

const NAV_ITEMS = [
  { path: '/', icon: Home, label: 'Control Center' },
  { path: '/chat', icon: MessageCircle, label: 'Chat' },
  { path: '/agents', icon: Layers, label: 'Agents' },
  { path: '/tools', icon: Wrench, label: 'Tools' },
  { path: '/models', icon: Box, label: 'Models' },
  { path: '/data-sources', icon: Database, label: 'Data' },
  { path: '/logs', icon: FileText, label: 'Logs' },
  { path: '/settings', icon: Settings, label: 'Settings' },
] as const;

const SECONDARY_ITEMS = [
  { path: '/dashboard', icon: BarChart3, label: 'Dashboard' },
  { path: '/get-started', icon: Rocket, label: 'Get Started' },
] as const;

export function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState('');

  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const createConversation = useAppStore((s) => s.createConversation);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const messages = useAppStore((s) => s.messages);

  const handleNewChat = () => {
    // Don't create a new chat if the current one is empty
    if (messages.length > 0) createConversation(selectedModel);
    navigate('/');
  };

  return (
    <>
      {/* Collapse button when sidebar is closed */}
      {!sidebarOpen && (
        <button
          onClick={toggleSidebar}
          className="fixed top-3 left-3 z-30 p-2 rounded-lg transition-colors cursor-pointer"
          style={{ color: 'var(--color-text-secondary)', background: 'var(--color-bg-secondary)' }}
          onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-bg-tertiary)')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--color-bg-secondary)')}
          aria-label="Show sidebar"
        >
          <PanelLeft size={18} />
        </button>
      )}

      <aside
        className={`
          jarvis-sidebar flex flex-col h-full shrink-0 transition-all duration-200 ease-in-out overflow-hidden
          fixed md:relative z-30
          ${sidebarOpen ? 'w-[250px]' : 'w-0'}
        `}
        style={{
          background: 'var(--color-sidebar)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderRight: sidebarOpen ? '1px solid var(--color-border)' : 'none',
        }}
      >
        <div className="relative flex flex-col h-full w-[250px]">
          {/* Brand */}
          <div className="relative flex flex-col items-center pt-7 pb-6">
            <button
              onClick={toggleSidebar}
              className="absolute top-3 right-3 p-1.5 rounded-lg transition-colors cursor-pointer"
              style={{ color: 'var(--color-text-tertiary)' }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-bg-tertiary)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              title="Hide sidebar"
              aria-label="Hide sidebar"
            >
              <PanelLeftClose size={16} />
            </button>
            <BrandMark />
            <span className="jarvis-wordmark mt-2">JARVIS</span>
          </div>

          {/* Main navigation */}
          <nav className="px-3 flex flex-col gap-1" aria-label="Main">
            {NAV_ITEMS.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <button
                  key={item.path}
                  onClick={() => navigate(item.path)}
                  className={`jarvis-nav-item ${isActive ? 'is-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <item.icon size={18} className="jarvis-nav-icon" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Recent chats */}
          <div className="flex items-center justify-between px-5 pt-5 pb-1">
            <span className="text-[10px] font-medium uppercase tracking-wider" style={{ color: 'var(--color-text-tertiary)' }}>
              Recent chats
            </span>
            <button
              onClick={handleNewChat}
              className="p-1 rounded-md transition-colors cursor-pointer"
              style={{ color: 'var(--color-text-secondary)' }}
              onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--color-accent)')}
              onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-text-secondary)')}
              title="New chat"
              aria-label="New chat"
            >
              <Plus size={15} />
            </button>
          </div>
          <div className="px-3 mb-1">
            <div
              className="flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs"
              style={{ background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)' }}
            >
              <Search size={12} style={{ color: 'var(--color-text-tertiary)' }} />
              <input
                type="text"
                placeholder="Search chats..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 bg-transparent outline-none text-xs"
                style={{ color: 'var(--color-text)' }}
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-2 relative z-[1] jarvis-recent">
            <ConversationList searchQuery={searchQuery} />
          </div>

          {/* Secondary pages */}
          <nav className="relative z-[1] px-3 pb-3 pt-2 flex items-center gap-1" aria-label="More">
            {SECONDARY_ITEMS.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <button
                  key={item.path}
                  onClick={() => navigate(item.path)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] cursor-pointer transition-colors"
                  style={{
                    color: isActive ? 'var(--color-accent)' : 'var(--color-text-tertiary)',
                    background: isActive ? 'var(--color-accent-subtle)' : 'transparent',
                  }}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <item.icon size={12} />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <SidebarWave />
        </div>
      </aside>
    </>
  );
}

/** Hexagon logo mark; colours follow the theme accent. */
function BrandMark() {
  return (
    <svg width="52" height="56" viewBox="0 0 52 56" aria-hidden="true" className="jarvis-brandmark">
      <defs>
        <linearGradient id="brand-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--color-accent-amber)" />
          <stop offset="100%" stopColor="var(--color-accent)" />
        </linearGradient>
      </defs>
      <path
        d="M26 3 L48 15.5 L48 40.5 L26 53 L4 40.5 L4 15.5 Z"
        fill="none"
        stroke="url(#brand-grad)"
        strokeWidth="7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Decorative glowing wave lines at the bottom of the sidebar. */
function SidebarWave() {
  return (
    <svg className="sidebar-wave" viewBox="0 0 260 120" preserveAspectRatio="none" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path
          key={i}
          d={`M0 ${80 + i * 3} C 60 ${40 + i * 6}, 120 ${110 - i * 4}, 180 ${70 + i * 2} S 250 ${50 + i * 5}, 260 ${60 + i * 3}`}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={i === 2 ? 1.4 : 0.6}
          opacity={i === 2 ? 0.8 : 0.3}
        />
      ))}
    </svg>
  );
}

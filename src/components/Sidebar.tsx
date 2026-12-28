import { useState } from 'react';
import { ChevronDown, Ellipsis, LayoutGrid, MessageSquare, MonitorDown, PanelLeft, Pin, Plus, Search, Settings, SquareMousePointer, X } from 'lucide-react';
import type { Chat, Profile } from '../lib/types';
import { desktop } from '../lib/desktop';
import { Logo } from './Brand';

type Props = {
  profile?: Profile; chats: Chat[]; activeId?: string; loading: boolean; retryHistory?: () => void;
  openChat: (c: Chat | null) => void; onToggle: () => void; onSearch: () => void; onLibrary: () => void;
  onMenu: (chat: Chat, anchor: HTMLElement) => void; onSettings: () => void;
  onSkyAct: () => void; onDownload: () => void;
};

function ChatGroup({ title, items, activeId, openChat, onMenu, pinned = false }: Pick<Props, 'activeId' | 'openChat' | 'onMenu'> & { title: string; items: Chat[]; pinned?: boolean }) {
  const [open, setOpen] = useState(true);
  if (!items.length) return null;
  return <section className="chat-group">
    <button className="group-label" aria-expanded={open} onClick={() => setOpen(!open)}>{title}<ChevronDown className={open ? '' : '-rotate-90'} size={14} /></button>
    {open && items.map(chat => <div key={chat.id} className={'chat-link-row ' + (activeId === chat.id ? 'chosen' : '')}>
      <button className="chat-link" onClick={() => openChat(chat)} title={chat.title} aria-current={activeId === chat.id ? 'page' : undefined}>
        {pinned ? <Pin size={16} className="pinned-icon" /> : <MessageSquare size={16} />}<span className="truncate">{chat.title}</span>
      </button>
      <button className="more-chat icon-btn" aria-label={'Options for ' + chat.title} onClick={e => onMenu(chat, e.currentTarget)}><Ellipsis size={17} /></button>
    </div>)}
  </section>;
}

export function Sidebar({ profile, chats, activeId, loading, retryHistory, openChat, onToggle, onSearch, onLibrary, onMenu, onSettings, onSkyAct, onDownload }: Props) {
  return <aside className="sidebar">
    <div className="sidebar-top flex items-center justify-between">
      <button onClick={() => openChat(null)} aria-label="Sky AI home"><Logo /></button>
      <button className="icon-btn hide-panel" onClick={onToggle} title="Close sidebar" aria-label="Close sidebar"><PanelLeft className="desktop-panel-icon" size={19} /><X className="mobile-panel-icon" size={20} /></button>
    </div>
    <div className="sidebar-tools">
      <button className="new-chat" onClick={() => openChat(null)}><Plus size={19} strokeWidth={2.2} />New chat</button>
      <button className="side-tool" onClick={onSearch}><Search size={18} />Search chats<kbd className="ml-auto">⌘ K</kbd></button>
      <button className="side-tool" onClick={onLibrary}><LayoutGrid size={18} />Prompt library</button>
      <button className="side-tool act-entry" aria-label="SkyAct" title="Work with files and computer actions · /act" onClick={onSkyAct}><SquareMousePointer size={18} />SkyAct<small>New</small></button>
    </div>
    <nav className="chat-history" aria-label="Chat history">
      {loading && !chats.length ? <div className="history-loading" role="status" aria-label="Loading conversations">{Array.from({ length: 5 }, (_, n) => <div key={n} className="skeleton" />)}</div> : chats.length ? <>
        <ChatGroup title="Pinned" items={chats.filter(c => c.pinned)} activeId={activeId} openChat={openChat} onMenu={onMenu} pinned />
        <ChatGroup title="Recent" items={chats.filter(c => !c.pinned)} activeId={activeId} openChat={openChat} onMenu={onMenu} />
      </> : <p className="empty-history">{retryHistory ? <button className="underline" onClick={retryHistory}>Retry loading chats</button> : 'Your conversations will appear here.'}</p>}
    </nav>
    <div className="sidebar-foot">
      {!desktop && <button className="side-tool download-side" onClick={onDownload} title="Download and install Sky AI"><MonitorDown size={18} />Download Sky AI</button>}
      <button className="profile flex items-center" onClick={onSettings} title="Settings" aria-label="Profile and settings" disabled={!desktop && !profile}>
        <img src="/avatar.webp" alt="" width="38" height="38" />
        <span className="min-w-0 flex-1 text-left"><strong className="block truncate">{profile?.name || 'Guest user'}</strong><small className="block truncate">Personal workspace</small></span>
        <Settings size={18} />
      </button>
    </div>
  </aside>;
}

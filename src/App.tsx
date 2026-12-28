import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, Check, ChevronDown, CircleAlert, Menu, MessageCircleDashed, Moon, PanelLeft, PenLine, Pin, PinOff, Sun, Trash2, X } from 'lucide-react';
import { ApiError, api, openWorkspace, restoringDesktop } from './lib/api';
import { desktop } from './lib/desktop';
import { answer, codingTask, imagePrompt, makeTitle, searchQuery } from './lib/assistant';
import type { Chat, DocumentText, Mode, Profile, Prompt, Source, Turn } from './lib/types';
import { isPicture, prepareFiles } from './lib/attachments';
import { LiveVoice } from './components/LiveVoice';
import { Logo, QuickPrompts } from './components/Brand';
import { Sidebar } from './components/Sidebar';
import { Composer } from './components/Composer';
import { Conversations } from './components/Conversations';
import { ConfirmDialog, Library, RenameDialog, Search, Settings } from './components/Dialogs';
import { DesktopInstall } from './components/DesktopInstall';
import { SkyAct } from './components/SkyAct';
import { computerTask, draftFromAnswer, type ActStart } from './lib/skyact';

type Dialog = 'search' | 'library' | 'settings' | 'rename' | 'delete' | 'clear' | 'leave' | 'install' | 'skyact' | null;
type Notice = { message: string; error: boolean };

const readChats = () => api<Chat[]>('chats');
const readPrompts = () => api<Prompt[]>('prompts');
const readModes = () => api<Mode[]>('modes');

// An alert that only says it failed leaves the person guessing. One short clause names the
// cause, and the Retry beside it is the fix for two of the three.
function trouble(error: unknown) {
  if (error instanceof ApiError) return `The server answered ${error.status}.`;
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : '';
  if (name === 'TimeoutError' || /abort|timed out/i.test(message)) return 'The server took too long to answer.';
  if (/fetch|network|load failed/i.test(message)) return 'The request never reached the server.';
  return '';
}

// Each startup request owns its own error and retry. Keep the last good data
// through a failed refresh, and ignore older reads that finish out of order.
function useStartupData<T>(read: () => Promise<T>, initial: T, enabled = true) {
  const [data, setData] = useState(initial);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [failure, setFailure] = useState<unknown>();
  const latest = useRef<Promise<T> | null>(null);
  const refresh = useCallback(() => {
    const request = read();
    latest.current = request;
    return request.then(value => {
      if (request !== latest.current) return;
      setData(value);
      setFailure(undefined);
      setState('ready');
    }, error => {
      if (request !== latest.current) return;
      setFailure(error);
      setState('failed');
    });
  }, [read]);
  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return () => { latest.current = null; };
  }, [enabled, refresh]);
  const retry = useCallback(() => { setState('loading'); void refresh(); }, [refresh]);
  useEffect(() => {
    if (state !== 'failed') return;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [state, retry]);
  return { data, setData, refresh, loading: state === 'loading', failure, retry: state === 'failed' ? retry : undefined };
}

const reason = (text: string) => text ? <span className="alert-reason">{text}</span> : null;

export default function App() {
  const { data: profile, setData: setProfile, retry: retryWorkspace, failure: workspaceTrouble } = useStartupData<Profile | undefined>(openWorkspace, undefined);
  // An existing desktop workspace can read its chats even if settings are slow.
  const { data: threads, setData: setThreads, refresh: fetchChats, loading, retry: retryChats, failure: chatsTrouble } = useStartupData(readChats, [], restoringDesktop || !!profile);
  const { data: prompts, loading: loadingPrompts, retry: retryPrompts } = useStartupData(readPrompts, []);
  const { data: modes, retry: retryModes } = useStartupData(readModes, []);
  const [active, setActive] = useState<Chat | null>(null);
  const [temporary, setTemporary] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [modal, setModal] = useState<Dialog>(() => {
    const params = new URLSearchParams(location.search);
    return params.has('skyact') ? 'skyact' : params.has('install') ? 'install' : null;
  });
  const [actStart, setActStart] = useState<ActStart>({});
  const openAct = (start: ActStart = {}) => {
    setDrawer(false);
    setActStart(start);
    setModal('skyact');
  };
  const [category, setCategory] = useState('');
  const [target, setTarget] = useState<Chat>();
  const [menu, setMenu] = useState<{ x: number; y: number; chat: Chat } | null>(null);
  const [draft, setDraft] = useState('');
  const [documentText, setDocumentText] = useState<DocumentText>();
  const [searchWeb, setSearchWeb] = useState(false);
  const [searchResults, setSearchResults] = useState<Source[]>([]);
  const [imageStyle, setImageStyle] = useState('auto');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [preparing, setPreparing] = useState('');
  const [generating, setGenerating] = useState(false);
  const [status, setStatus] = useState('');
  const [replyError, setReplyError] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const [scrolled, setScrolled] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const leaveFor = useRef<Chat | null>(null);
  const pendingSaves = useRef(new Map<string, Promise<void>>());
  const following = useRef(true);
  const [unsaved, setUnsaved] = useState<Chat>();
  const [temporaryMode, setTemporaryMode] = useState<string>();
  const currentMode = modes.find(m => m.key === (temporaryMode ?? profile?.mode)) ?? modes[0];
  const dark = profile?.theme === 'dark';

  const notify = useCallback((message: string, error = false) => setNotice({ message, error }), []);
  const reconnect = () => { retryWorkspace?.(); retryChats?.(); retryModes?.(); };
  const waitForWorkspace = () => {
    reconnect();
    notify('Connecting to your workspace. Try again in a moment.');
  };
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), notice.error ? 6200 : 2800);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (modal === 'skyact' || modal === 'install' || voiceOpen) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMenu(null);
        setModal(prev => prev === 'search' ? null : 'search');
      }
      if (e.key === 'Escape') {
        if (menu) setMenu(null);
        else if (!modal) setDrawer(false);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [menu, modal, voiceOpen]);

  const scrollDown = useCallback((smooth = false) => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    following.current = true;
  }, []);
  useEffect(() => {
    if (following.current) scrollDown();
  }, [active, status, replyError, scrollDown]);

  const focus = () => requestAnimationFrame(() => textRef.current?.focus());
  const showLibrary = (group = '') => { setCategory(group); setModal('library'); };
  const openMenu = (chat: Chat, anchor: HTMLElement, align: 'left' | 'right' = 'right') => {
    const box = anchor.getBoundingClientRect();
    const x = Math.min(window.innerWidth - 195, Math.max(10, align === 'right' ? box.right - 150 : box.left));
    const y = box.bottom + 155 > window.innerHeight ? box.top - 150 : box.bottom + 6;
    setMenu({ chat, x, y });
  };
  const chooseChat = (chat: Chat | null, temp = false, confirmed = false) => {
    if (chat && chat.id === active?.id) {
      setModal(null);
      setDrawer(false);
      return;
    }
    if (temporary && !temp && !confirmed && (active || draft.trim() || documentText)) {
      leaveFor.current = chat;
      setModal('leave');
      return;
    }
    controller.current?.abort();
    controller.current = null;
    setGenerating(false);
    setStatus('');
    setPreparing('');
    setSearchResults([]);
    setSearchWeb(false);
    setVoiceOpen(false);
    setReplyError('');
    if (temporaryMode === 'image') setTemporaryMode(undefined);
    setDrawer(false);
    setModal(null);
    setTemporary(temp);
    if (!temp || active) {
      setDraft('');
      setDocumentText(undefined);
    }
    setActive(chat);
    setScrolled(false);
    following.current = true;
    if (!window.matchMedia('(max-width: 800px)').matches) focus();
  };
  const toggleTemporary = () => chooseChat(null, !temporary);

  const changeProfile = async (patch: Partial<Profile>) => {
    const before = profile;
    if (!before) throw new Error('Your workspace is not ready.');
    setProfile({ ...before, ...patch });
    try {
      await api('workspace', 'PUT', patch);
      setProfile(await api<Profile>('workspace'));
    } catch (err) {
      setProfile(before);
      throw err;
    }
  };
  const setMode = (mode: Mode) => {
    if (mode.key === 'image') {
      if (documentText) return notify('Remove the attachments first. Sky Image generates from a text description.', true);
      setSearchWeb(false);
      setTemporaryMode(temporaryMode === 'image' ? undefined : 'image');
      focus();
      return;
    }
    setTemporaryMode(mode.key);
    void changeProfile({ mode: mode.key }).catch(() => {
      notify('This mode is active, but your preference could not be saved.', true);
    });
  };

  const modifyChat = async (chat: Chat, changes: Partial<Chat>) => {
    await pendingSaves.current.get(chat.id);
    const changed = await api<Chat>('chats', 'PUT', { id: chat.id, ...changes });
    setActive(prev => prev?.id === chat.id ? { ...prev, ...changes } : prev);
    setThreads(t => t.map(item => item.id === changed.id ? changed : item));
    await fetchChats();
  };
  const saveChat = async (chat: Chat, isNew: boolean, retitle = false) => {
    const earlier = pendingSaves.current.get(chat.id);
    const save = (async () => {
      if (earlier) await earlier;
      try {
        const payload = isNew || retitle ? { id: chat.id, title: chat.title, messages: chat.messages } : { id: chat.id, messages: chat.messages };
        await api('chats', isNew ? 'POST' : 'PUT', payload);
        setUnsaved(prev => prev?.id === chat.id ? undefined : prev);
        await fetchChats();
      } catch {
        setUnsaved(chat);
      }
    })();
    pendingSaves.current.set(chat.id, save);
    await save;
    if (pendingSaves.current.get(chat.id) === save) pendingSaves.current.delete(chat.id);
  };

  const sendTurns = async (turns: Turn[]) => {
    if (controller.current) return;
    if (!currentMode || !profile) return waitForWorkspace();
    const isNew = !active;
    const user = turns[turns.length - 1];
    const retitle = !!active && !temporary && !active.example && active.title === makeTitle(active.messages[0]) &&
      (turns.length === 1 || turns.slice(0, -1).filter(t => t.role === 'user').every(t => /^(?:hi|hey|hello|thanks|help|test|hey there|hi sky|hello sky)[\s.!?]*$/i.test(t.text.trim())));
    const chat: Chat = active ? { ...active, example: false, messages: turns } : {
      id: crypto.randomUUID(), title: temporary ? 'Temporary chat' : makeTitle(turns[0]), pinned: false,
      messages: turns, updated_at: new Date().toISOString(),
    };
    if (retitle) chat.title = makeTitle(user);
    following.current = true;
    setSearchResults([]);
    setReplyError('');
    setActive(chat);
    setGenerating(true);
    setStatus('Thinking');
    const abort = new AbortController();
    controller.current = abort;
    const stillHere = () => controller.current === abort;
    const prompt = user.document || user.search ? null : imagePrompt(user.text, turns.at(-2));
    let image: string | undefined;
    let sources: Source[] | undefined;
    const withReply = (text: string): Chat => ({ ...chat, messages: [...turns, { role: 'assistant', text, image, sources }] });
    let partial = '';
    const replacingImage = active?.messages.at(-1)?.image && active.messages.length > turns.length;
    if (!temporary && !replacingImage) void saveChat(chat, isNew, retitle);
    try {
      if (prompt !== null) {
        if (!prompt) {
          partial = 'What should I draw? Try **/image a lighthouse at sunset, watercolor**. Short English descriptions work best.';
          setTemporaryMode('image');
          return;
        }
        setStatus('Starting the image server');
        const generated = await api<{ image: string }>('images', 'POST', { prompt, temporary, style: user.imageStyle, stream: true }, abort.signal, stage => {
          if (stillHere()) setStatus(stage);
        });
        image = generated.image;
        partial = prompt;
        return;
      }
      if (user.search) {
        setStatus('Searching the web');
        const lookup = await api<{ results: Source[]; answer?: string }>('search', 'POST', { query: searchQuery(turns) }, abort.signal);
        if (!stillHere() || abort.signal.aborted) return;
        if (lookup.answer && !user.document) {
          if (lookup.results.length) sources = lookup.results;
          partial = lookup.answer;
          return;
        }
        if (!lookup.results.length) {
          partial = 'I couldn’t verify an answer in the search results. Try adding a specific name, place or date.';
          return;
        }
        sources = lookup.results;
        setSearchResults(sources);
        setStatus('Reading sources');
      }
      const useCode = (currentMode.key === 'auto' && codingTask(turns) && (!sources || /\b(write|code|script|implement|build|debug|refactor|fix)\b/i.test(user.text))) || /^\/code\b/i.test(user.text);
      const goal = useCode ? 'code' : sources ? 'auto' : currentMode.key === 'image' ? 'auto' : user.voice && currentMode.key === 'auto' ? 'fast' : currentMode.key;
      const replyMode = modes.find(m => m.key === goal) ?? currentMode;
      const result = await answer(turns, replyMode, profile, abort.signal, (next) => {
        if (stillHere()) setStatus(sources ? 'Reading sources' : next);
      }, (next) => {
        partial = next;
        if (stillHere()) setActive(prev => prev?.id === chat.id ? { ...prev, messages: withReply(next).messages } : prev);
      }, sources);
      if (result) partial = result;
    } catch (err) {
      if (stillHere() && !abort.signal.aborted) setReplyError(err instanceof Error ? err.message : 'Sky could not finish this response. Please try again.');
    } finally {
      if (partial.trim() && !temporary) void saveChat(withReply(partial.trim()), false);
      if (stillHere()) {
        if (partial.trim()) setActive(prev => prev ? { ...prev, messages: withReply(partial.trim()).messages } : prev);
        else if (replacingImage) setActive(active);
        else if (abort.signal.aborted) setReplyError('Response stopped.');
        setGenerating(false);
        setStatus('');
        setSearchResults([]);
        controller.current = null;
      }
    }
  };
  const sendDraft = async (spoken?: string) => {
    const text = (spoken ?? draft).trim();
    let document = spoken ? undefined : documentText;
    if (!spoken && !document && !searchWeb && currentMode?.key !== 'image') {
      const command = text.match(/^(?:\/(?:act|skyact)|skyact)(?:[,:]?\s+|$)([\s\S]*)/i);
      const direct = /^(?:please )?(?:take a screenshot|(?:make|create) (?:a )?(?:new )?(?:folder|(?:text )?file) (?:called|named) .+?)[.!]?$/i.test(text)
        || (/^(?:open|launch|show|turn|mute|unmute|pause|resume|next|previous|volume)\s/i.test(text) && computerTask(text));
      if (command || direct) {
        openAct({ task: (command ? command[1] : text).slice(0, 2400) });
        setDraft('');
        return;
      }
    }
    if ((!text && !document) || generating || controller.current) return;
    if (!currentMode || !profile) return waitForWorkspace();
    const draw = currentMode.key === 'image' && !spoken;
    if (draw && !text) return;
    const request = draw && imagePrompt(text) === null ? `/image ${text}` : text;
    if (document?.files?.length) {
      const abort = new AbortController();
      controller.current = abort;
      setGenerating(true);
      setPreparing('Preparing files…');
      try {
        document = await prepareFiles(document, temporary, text, message => { if (!abort.signal.aborted) setPreparing(message); }, abort.signal);
        if (abort.signal.aborted) return;
      } catch (error) {
        if (!abort.signal.aborted) notify(error instanceof Error ? error.message : 'Could not upload these files.', true);
        return;
      } finally {
        if (controller.current === abort) { controller.current = null; setPreparing(''); setGenerating(false); }
      }
    }
    const defaultText = document?.files?.some(isPicture) ? 'Describe the attached images.' : document?.files?.length === 1 ? 'Summarize this document.' : 'Summarize the attachments.';
    const user: Turn = { role: 'user', text: request || defaultText, document, search: searchWeb && !!text && !draw, imageStyle: draw ? imageStyle : undefined, voice: !!spoken };
    const turns = [...(active?.messages ?? []), user];
    if (!temporary && (turns.length >= 400 || JSON.stringify(turns).length > 880000)) {
      notify('This conversation has reached its size limit. Start a new chat to continue.', true);
      return;
    }
    if (!spoken) { setDraft(''); setDocumentText(undefined); }
    if (draw) setTemporaryMode(undefined);
    void sendTurns(turns);
    if (!spoken) focus();
  };
  const retry = () => {
    if (active) {
      const turns = active.messages.slice();
      if (turns.at(-1)?.role === 'assistant') turns.pop();
      if (turns.length) void sendTurns(turns);
    }
  };
  const closeDialog = () => setModal(null);
  const remove = async (all: boolean) => {
    if (!all && !target) return;
    const deletingActive = !temporary && !!active && (all || target?.id === active.id);
    if (deletingActive) {
      controller.current?.abort();
      controller.current = null;
      setGenerating(false);
    }
    await Promise.all([...pendingSaves.current.values()]);
    await api('chats', 'DELETE', all ? { clear: true } : { id: target!.id });
    if (deletingActive) chooseChat(null);
    if (all || unsaved?.id === target?.id) setUnsaved(undefined);
    await fetchChats();
    notify(all ? 'Chat history cleared' : 'Chat deleted');
    closeDialog();
  };
  const composer = <Composer key={active?.id ?? String(temporary)} ref={textRef} draft={draft} setDraft={setDraft} documentText={documentText} setDocumentText={setDocumentText}
    active={!!active} mode={currentMode} modes={modes} retryModes={retryModes} onMode={setMode} onSend={() => void sendDraft()} generating={generating} onStop={() => controller.current?.abort()}
    searchWeb={searchWeb} toggleSearch={() => { setSearchWeb(v => !v); focus(); }} imageStyle={imageStyle} onStyle={setImageStyle} preparing={preparing} onVoice={() => setVoiceOpen(true)}
    notify={notify} temporary={temporary} />;

  return <div className={`sky-app ${dark ? 'dark' : ''} ${collapsed ? 'collapsed' : ''} ${drawer ? 'drawer-open' : ''}`}>
    {drawer && <button className="drawer-backdrop" aria-label="Close sidebar" onClick={() => setDrawer(false)} />}
    <Sidebar profile={profile} loading={loading && (restoringDesktop || !retryWorkspace)} chats={threads} activeId={active?.id} openChat={chooseChat}
      retryHistory={retryChats ?? (!restoringDesktop ? retryWorkspace : undefined)}
      onToggle={() => window.matchMedia('(max-width: 800px)').matches ? setDrawer(false) : setCollapsed(true)}
      onSkyAct={() => openAct()} onDownload={() => { setDrawer(false); setModal('install'); }}
      onSearch={() => setModal('search')} onLibrary={() => showLibrary()} onSettings={() => profile ? setModal('settings') : waitForWorkspace()} onMenu={openMenu} />
    <main className={`sky-main ${active ? 'in-chat' : ''}`}>
      <div className="cloudscape" aria-hidden="true" />
      <header className="topbar flex items-center justify-between">
        <div className="header-start flex min-w-0 items-center gap-2">
          <button className="icon-btn desktop-open glass" aria-label="Open sidebar" title="Open sidebar" onClick={() => setCollapsed(false)}><PanelLeft size={19} /></button>
          <button className="icon-btn mobile-open" aria-label="Open navigation" onClick={() => setDrawer(true)}><Menu size={22} /></button>
          {!active && <div className="mobile-logo"><Logo /></div>}
          {active && !temporary && <button className="current-title flex min-w-0 items-center gap-2" title="Chat options" onClick={e => openMenu(active, e.currentTarget, 'left')}>
            <span className="truncate">{active.title}</span><ChevronDown size={15} className="shrink-0" />
          </button>}
          {active?.example && <span className="example-label">Example</span>}
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <button className={`temporary-btn glass ${temporary ? 'selected' : ''}`} title={temporary ? 'Exit temporary chat' : 'Start a temporary chat'} aria-label={temporary ? 'Exit temporary chat' : 'Temporary chat'} aria-pressed={temporary} onClick={toggleTemporary}>
            <MessageCircleDashed size={17} /><span>{temporary ? 'Exit temporary chat' : 'Temporary chat'}</span>
          </button>
          <button className="icon-btn glass theme-button" title={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => void changeProfile({ theme: dark ? 'light' : 'dark' }).catch(() => notify('Could not save your theme. Please try again.', true))}>
            {dark ? <Sun size={19} /> : <Moon size={18} />}
          </button>
        </div>
      </header>
      {!active ? <div className="welcome">
        <div className="welcome-stack">
          <div className="mascot"><img src="/sky-cloud.webp" alt="" draggable={false} fetchPriority="high" /></div>
          <h1>{temporary ? 'Temporary chat' : 'How can I help you today?'}</h1>
          {temporary && <p className="temp-info">This conversation won’t be saved to your history.</p>}
          {composer}
          <QuickPrompts prompts={prompts} onChoose={showLibrary} loading={loadingPrompts} imageMode={modes.find(m => m.key === 'image')} selected={currentMode?.key === 'image'} onMode={setMode} />
        </div>
      </div> : <>
        <div className="thread-scroll" ref={listRef} onScroll={e => {
          const el = e.currentTarget;
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 75;
          setScrolled(!following.current);
        }}>
          <Conversations key={active.id} turns={active.messages} generating={generating} status={status} error={replyError} onRetry={retry} notify={notify} pendingSources={searchResults}
            onSkyAct={text => openAct({ draft: draftFromAnswer(text) })}
            onEdit={(index, text) => void sendTurns([...active.messages.slice(0, index), { ...active.messages[index], text }])} />
        </div>
        <div className="chat-bottom">
          {scrolled && <button className="icon-btn to-bottom" aria-label="Scroll to latest message" onClick={() => scrollDown(true)}><ArrowDown size={18} /></button>}
          {composer}
        </div>
      </>}
      <footer className="disclaimer">{temporary && active ? 'Temporary chats aren’t saved to your history.' : 'Sky AI can make mistakes. Check important info.'}</footer>
      {!profile && retryWorkspace && <div className="app-alert" role="alert"><CircleAlert size={17} />{threads.length ? 'Sky couldn’t load your settings.' : desktop ? 'Sky can’t reach your workspace. Check your connection.' : 'Sky couldn’t connect to your workspace.'}{reason(trouble(workspaceTrouble))}<button onClick={reconnect}>Retry</button></div>}
      {retryChats && !retryWorkspace && !unsaved && <div className="app-alert" role="alert"><CircleAlert size={17} />Sky couldn’t refresh your chat history.{reason(trouble(chatsTrouble))}<button onClick={retryChats}>Retry</button></div>}
      {unsaved && <div className="app-alert" role="alert"><CircleAlert size={17} />Your chat couldn’t be saved.<button onClick={() => void saveChat(unsaved, !threads.some(t => t.id === unsaved.id))}>Retry</button></div>}
      {notice && <div className={`notice ${notice.error ? 'notice-error' : ''}`} role="status">{notice.error ? <CircleAlert size={17} /> : <Check size={17} />}{notice.message}<button className="ml-1" aria-label="Dismiss notification" onClick={() => setNotice(undefined)}><X size={15} /></button></div>}
    </main>
    {voiceOpen && <LiveVoice messages={active?.messages ?? []} generating={generating} status={status} error={replyError} onClose={() => setVoiceOpen(false)} onSend={text => void sendDraft(text)} onInterrupt={() => controller.current?.abort()} />}
    {menu && <div className="menu-layer" onClick={() => setMenu(null)}>
      <div className="chat-menu popup" style={{ left: menu.x, top: menu.y }} role="menu">
        <button role="menuitem" onClick={() => void modifyChat(menu.chat, { pinned: !menu.chat.pinned }).then(() => notify(menu.chat.pinned ? 'Chat unpinned' : 'Chat pinned')).catch(() => notify('Could not update this chat.', true))}>
          {menu.chat.pinned ? <PinOff size={16} /> : <Pin size={16} />}{menu.chat.pinned ? 'Unpin chat' : 'Pin chat'}</button>
        <button role="menuitem" onClick={() => { setTarget(menu.chat); setModal('rename'); }}><PenLine size={16} />Rename</button>
        <button role="menuitem" className="danger" onClick={() => { setTarget(menu.chat); setModal('delete'); }}><Trash2 size={16} />Delete</button>
      </div>
    </div>}
    {modal === 'skyact' && <SkyAct start={actStart} profile={profile} modes={modes} prompts={prompts.filter(p => p.category === 'SkyAct')} onClose={() => { closeDialog(); setActStart({}); }} />}
    {modal === 'install' && <DesktopInstall onClose={closeDialog} />}
    {modal === 'search' && <Search chats={threads} onClose={closeDialog} onChoose={chooseChat} />}
    {modal === 'library' && <Library prompts={prompts} loading={loadingPrompts} retry={retryPrompts} category={category} onClose={closeDialog} onChoose={prompt => { if (temporaryMode === 'image') setTemporaryMode(undefined); setDraft(prompt); setDrawer(false); closeDialog(); focus(); }} />}
    {modal === 'settings' && profile && <Settings profile={profile} onClose={closeDialog} onSave={async changes => { await changeProfile(changes); closeDialog(); notify('Settings saved'); }} onClear={() => setModal('clear')} />}
    {modal === 'rename' && target && <RenameDialog title={target.title} onClose={closeDialog} onSave={async title => { await modifyChat(target, { title }); closeDialog(); notify('Chat renamed'); }} />}
    {modal === 'delete' && target && <ConfirmDialog title="Delete chat?" description={`“${target.title}” will be permanently deleted from your history.`} label="Delete chat" onClose={closeDialog} onConfirm={() => remove(false)} />}
    {modal === 'clear' && <ConfirmDialog title="Clear all chats?" description="This will permanently delete your entire chat history, including pinned chats." label="Clear chat history" onClose={() => setModal('settings')} onConfirm={() => remove(true)} />}
    {modal === 'leave' && <ConfirmDialog title="Leave temporary chat?" description="This conversation will disappear and can’t be recovered." label="Leave chat" onClose={closeDialog} onConfirm={async () => chooseChat(leaveFor.current, false, true)} />}
  </div>;
}

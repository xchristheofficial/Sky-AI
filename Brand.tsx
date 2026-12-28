import { BookOpen, CalendarDays, CodeXml, Ellipsis, Feather, FileText, ImagePlus, Lightbulb, PenLine, Sparkles, SquareMousePointer, Zap } from 'lucide-react';
import type { Mode, Prompt } from '../lib/types';

export function SkyMark({ size = 38 }: { size?: number }) {
  return <svg width={size} height={size * .87} viewBox="0 0 44 38" fill="none" aria-hidden="true">
    <defs><linearGradient id="sky-blue-mark" x1="7" y1="4" x2="34" y2="37" gradientUnits="userSpaceOnUse"><stop stopColor="#70C6FF"/><stop offset=".5" stopColor="#3295FF"/><stop offset="1" stopColor="#2067F4"/></linearGradient></defs>
    <path d="M12.2 34C5.7 34 1 29.6 1 23.3 1 17.9 5.1 13.5 10.2 12.8 11.8 7.5 16.1 4 21.5 4c6.6 0 11.7 4.6 12.5 11.2 5.1.6 9 4.4 9 9.3 0 5.4-4.5 9.5-10.2 9.5Z" fill="url(#sky-blue-mark)"/>
    <path d="M22.5 13.1c.35-.9 1.55-.9 1.9 0l1.28 4.26a4 4 0 0 0 2.75 2.74l4.14 1.25c.95.3.95 1.58 0 1.88l-4.14 1.24a4 4 0 0 0-2.75 2.75l-1.28 4.12c-.35.97-1.55.97-1.9 0l-1.25-4.12a4 4 0 0 0-2.74-2.75l-4.11-1.24c-.99-.3-.99-1.58 0-1.88l4.11-1.25a4 4 0 0 0 2.74-2.74Z" fill="white"/>
    <path d="m37 1 .85 2.58A3.3 3.3 0 0 0 40 5.74l2.57.83c.53.17.53.79 0 .96L40 8.4a3.36 3.36 0 0 0-2.15 2.14l-.85 2.59c-.16.46-.84.46-1 0l-.83-2.59a3.36 3.36 0 0 0-2.15-2.14l-2.59-.87c-.49-.17-.49-.79 0-.96l2.59-.83a3.3 3.3 0 0 0 2.15-2.16L36 1c.16-.51.84-.51 1 0Z" fill="#398FFF"/>
  </svg>;
}
export function Logo() { return <span className="brand"><SkyMark /><span>Sky AI</span></span>; }

export function ModeIcon({ value, size = 17 }: { value: string; size?: number }) {
  if (value === 'code') return <CodeXml className="icon-green" size={size} />;
  if (value === 'image') return <ImagePlus className="icon-coral" size={size} />;
  if (value === 'fast') return <Zap className="icon-blue" size={size} />;
  if (value === 'creative') return <Feather className="icon-purple" size={size} />;
  return <Sparkles size={size} color="var(--accent)" fill="currentColor" className="icon-blue" strokeWidth={1.5} />;
}

export function CategoryIcon({ category, size = 17 }: { category: string; size?: number }) {
  switch (category) {
    case 'Write': return <PenLine className="icon-blue" size={size} />;
    case 'Brainstorm': return <Lightbulb className="icon-yellow" size={size} />;
    case 'Code': return <CodeXml className="icon-green" size={size} />;
    case 'Image': return <ImagePlus className="icon-coral" size={size} />;
    case 'SkyAct': return <SquareMousePointer className="icon-blue" size={size} />;
    case 'Summarize': return <FileText className="icon-purple" size={size} />;
    case 'Learn': return <BookOpen className="icon-blue" size={size} />;
    default: return <CalendarDays className="icon-coral" size={size} />;
  }
}

export function QuickPrompts({ prompts, onChoose, loading, imageMode, selected, onMode }: { prompts: Prompt[]; onChoose: (s?: string) => void; loading: boolean; imageMode?: Mode; selected: boolean; onMode: (mode: Mode) => void }) {
  const groups = [...new Set(prompts.map(p => p.category))];
  if (!groups.length && loading) return <div className="quick-prompts" role="status" aria-label="Loading prompt categories"><div className="chip-skeleton skeleton" /></div>;
  return <div className="quick-prompts">
    {groups.slice(0, 4).map(group => <button key={group} onClick={() => onChoose(group)}><CategoryIcon category={group} />{group}</button>)}
    {imageMode && <button aria-pressed={selected} onClick={() => onMode(imageMode)}><CategoryIcon category="Image" />Create image</button>}
    {groups.length > 4 && <button onClick={() => onChoose()}><Ellipsis size={18} />More</button>}
  </div>;
}

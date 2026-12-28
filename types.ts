export type Profile = { name: string; theme: 'light' | 'dark'; mode: string; instructions: string };
export type Attachment = { id?: string; name: string; type: string; size: number; raw?: File; extracted?: string; readable?: boolean };
export type DocumentText = { name: string; text: string; files?: Attachment[] };
export type Source = { title: string; url: string; snippet: string };
export type Turn = { role: 'user' | 'assistant'; text: string; document?: DocumentText; image?: string; imageStyle?: string; search?: boolean; sources?: Source[]; voice?: boolean };
export type Chat = { id: string; title: string; messages: Turn[]; pinned: boolean; updated_at: string; example?: boolean };
export type Prompt = { id: number; title: string; category: string; body: string };
export type Mode = { key: string; name: string; description: string; temperature: number; tokens: number; instruction: string };
export type Notify = (message: string, error?: boolean) => void;

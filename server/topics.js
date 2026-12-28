// Public subject notes from Supabase (table `sky_knowledge`): one short passage per topic,
// with the aliases people might use for it. Only public notes are cached here — no
// question, conversation or file is stored or sent anywhere. A failed refresh keeps the
// last copy.
import { normalize } from './text/normalize.js';

const FRESH_FOR = 300000;
const RETRY_AFTER = 15000;

let topics = [];
let refreshAt = 0;
let loading;

export async function subjectNotes(db) {
  if (Date.now() < refreshAt) return topics;
  loading ??= (async () => {
    const { data, error } = await db.from('sky_knowledge').select('topic,aliases,passage,link').order('topic').limit(500).abortSignal(AbortSignal.timeout(1800));
    if (error) throw error;
    topics = data.map(row => ({ ...row, terms: [row.topic, ...row.aliases].map(normalize).filter(Boolean) }));
    refreshAt = Date.now() + FRESH_FOR;
  })().catch(() => { refreshAt = Date.now() + RETRY_AFTER; }).finally(() => { loading = undefined; });
  await loading;
  return topics;
}

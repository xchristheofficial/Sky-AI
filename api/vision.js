import supabase from './db-client.js';
import { tmpdir } from 'node:os';
import { workspaceOf } from '../server/desktop-request.js';

export const maxDuration = 100;
let pending;
let working = false;
async function load() {
  const { AutoProcessor, Florence2ForConditionalGeneration, RawImage, env } = await import('@huggingface/transformers');
  env.allowLocalModels = false;
  env.cacheDir = tmpdir() + '/sky-vision';
  const name = 'onnx-community/Florence-2-base-ft';
  const config = { revision: 'e88a44eaf3791a35eae0c5a47b3dbcd36e67eb6f', dtype: 'q8', session_options: { intraOpNumThreads: 2, interOpNumThreads: 1, enableCpuMemArena: false, enableMemPattern: false } };
  const [model, processor] = await Promise.all([Florence2ForConditionalGeneration.from_pretrained(name, config), AutoProcessor.from_pretrained(name, config)]);
  return { model, processor, RawImage };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sky-Workspace');
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const workspace = workspaceOf(req);
    if (!/^[a-f0-9-]{36}$/i.test(workspace)) return res.status(401).json({ error: 'Reopen Sky to read pictures.' });
    const { image, readText } = req.body ?? {};
    if (typeof image !== 'string' || image.length > 2200000 || !image.startsWith('/9j/')) return res.status(400).json({ error: 'Invalid image preview.' });
    const { data, error } = await supabase.from('sky_workspaces').select('id').eq('id', workspace).maybeSingle();
    if (error) throw error;
    if (!data) return res.status(401).json({ error: 'Reopen Sky to use pictures.' });
    if (working) return res.status(429).json({ error: 'Image analysis is busy. Please retry.' });
    working = true;
    try {
      pending ??= load().catch(error => { pending = undefined; throw error; });
      const { model, processor, RawImage } = await pending;
      const { default: sharp } = await import('sharp');
      const pixels = await sharp(Buffer.from(image, 'base64'), { limitInputPixels: 1200000 }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
      const input = new RawImage(new Uint8ClampedArray(pixels.data), pixels.info.width, pixels.info.height, 3);
      const evaluate = async task => {
        const inputs = await processor(input, processor.construct_prompts(task));
        const ids = await model.generate({ ...inputs, max_new_tokens: task === '<OCR>' ? 220 : 105, do_sample: false, num_beams: 1, no_repeat_ngram_size: 5 });
        const result = processor.batch_decode(ids, { skip_special_tokens: false })[0];
        return String(processor.post_process_generation(result, task, input.size)[task] || '').replace(/<[^>]{1,30}>/g, '').trim().slice(0, 1500);
      };
      const caption = await evaluate('<CAPTION>');
      const words = readText || /\b(text|written|words|lettering|screenshot|document|logo|sign|writing|reads|poster|says)\b/i.test(caption) ? await evaluate('<OCR>') : '';
      return res.status(200).json({ caption, words });
    } finally { working = false; }
  } catch (error) {
    console.error('Image analysis failed', error.name, error.message?.slice(0, 120));
    return res.status(503).json({ error: 'Sky couldn’t analyze the image. You can still attach it.' });
  }
}

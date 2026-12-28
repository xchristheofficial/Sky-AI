// Server-only image renderer. All network requests below are for immutable,
// public model files. No prompts or generated pixels go to a model provider.
import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';

const text = 'https://huggingface.co/circulus/Sana-Sprint_0.6B_ov_int4/resolve/9c881bcec98038ab14fd532175e519770fe3053b/';
const image = 'https://huggingface.co/circulus/Sana-Sprint-0.6B-ov-int8/resolve/076d0516ca91e7d8fc9d548a883ab1ff6f6d48bf/';
const encoder = { url: text + 'text_encoder/openvino_model.bin', bytes: 1616080162, sha: 'c5f831994b21ba1cad3c3b6043d44da40c340028f4515f5c9a84e0488f5d7550' };
const transformer = { url: image + 'transformer/openvino_model.bin', bytes: 597860388, sha: 'ae6bdba4330afa50e943fcef5e01bfd4b322c7887db78fb2040ff64bca893b33' };
const decoder = { url: image + 'vae_decoder/openvino_model.bin', bytes: 160368129, sha: '91f7f8b9a14dc92b24410de8a454de29ab22e647f83ce71e0711953aaa40d4e2' };
let init;

// SANA-Sprint's text-conditioning prefix, from the Diffusers SANA pipeline
// (MIT, Tsinghua, NVIDIA and Hugging Face, Apache 2.0; see Sana.LICENSE).
const instruction = `Given a user prompt, generate an 'Enhanced prompt' that provides detailed visual descriptions suitable for image generation. Evaluate the level of detail in the user prompt:
- If the prompt is simple, focus on adding specifics about colors, shapes, sizes, textures, and spatial relationships to create vivid and concrete scenes.
- If the prompt is already detailed, refine and enhance the existing details slightly without overcomplicating.
Here are examples of how to transform or refine prompts:
- User Prompt: A cat sleeping -> Enhanced: A small, fluffy white cat curled up in a round shape, sleeping peacefully on a warm sunny windowsill, surrounded by pots of blooming red flowers.
- User Prompt: A busy city street -> Enhanced: A bustling city street scene at dusk, featuring glowing street lamps, a diverse crowd of people in colorful clothing, and a double-decker bus passing by towering glass skyscrapers.
Please generate only the enhanced description for the prompt below and avoid including any additional commentary or evaluations:
User Prompt:`;

// This SentencePiece vocabulary stores ordinary BPE symbols in merge priority
// order. Read just the pieces, rather than retaining the entire tokenizer graph.
function vocabulary(bytes) {
  let pos = 0;
  const vocab = new Map();
  const read = () => {
    let v = 0, shift = 0;
    do { v |= (bytes[pos] & 127) << shift; shift += 7; } while (bytes[pos++] >= 128);
    return v;
  };
  while (bytes[pos] === 10) {
    pos++;
    const length = read(), end = pos + length;
    if (bytes[pos++] !== 10) throw new Error('Invalid dictionary');
    const size = read();
    vocab.set(bytes.toString('utf8', pos, pos + size), vocab.size);
    pos = end;
  }
  if (vocab.size !== 256000) throw new Error('Incomplete dictionary');
  return value => {
    const parts = Array.from(value.replaceAll(' ', '▁'));
    while (true) {
      let rank = Infinity, position = -1;
      for (let i = 0; i + 1 < parts.length; i++) {
        const id = vocab.get(parts[i] + parts[i + 1]);
        if (id >= 473 && id < rank) { rank = id; position = i; }
      }
      if (position < 0) break;
      parts.splice(position, 2, parts[position] + parts[position + 1]);
    }
    return parts.flatMap(s => vocab.has(s) ? [vocab.get(s)] : Array.from(Buffer.from(s), byte => 217 + byte));
  };
}

async function start() {
  if (process.platform !== 'linux' || process.arch !== 'x64') throw new Error('Image runtime unavailable');
  const path = join(tmpdir(), 'sky-paint-1');
  const executable = gunzipSync(await readFile(join(process.cwd(), 'inference', 'sky-paint.gz')));
  await writeFile(path, executable, { mode: 0o700 });
  const response = await fetch(text + 'tokenizer/tokenizer.model', { signal: AbortSignal.timeout(16000) });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!response.ok || createHash('sha256').update(bytes).digest('hex') !== '61a7b147390c64585d6c3543dd6fc636906c9af3865a5548f27f31aee1d4c8e2') throw new Error('Dictionary unavailable');
  const tokenize = vocabulary(bytes);
  return { path, tokenize, prefix: [2, ...tokenize(instruction)] };
}

// Pipe model data directly to each bounded CPU pass. Backpressure keeps even
// the 1.6 GB text encoder off the server's scratch disk and out of JS memory.
async function pass(path, stage, side, file, header, expected, signal) {
  signal.throwIfAborted();
  const cancel = new AbortController();
  const response = await fetch(file.url, { signal: AbortSignal.any([signal, cancel.signal]) });
  if (!response.ok || !response.body) throw new Error('Model load failed: ' + stage);
  const worker = spawn(path, [stage, String(side)], { shell: false, env: { OPENBLAS_NUM_THREADS: '2' }, stdio: ['pipe', 'pipe', 'ignore'] });
  const exited = new Promise((resolve, reject) => {
    worker.once('error', reject);
    worker.once('close', code => code === 0 ? resolve() : reject(new Error(`Image pass ${stage} stopped`)));
  });
  const checksum = createHash('sha256');
  async function* inputs() {
    yield header;
    let count = 0;
    for await (const part of response.body) {
      count += part.length;
      if (count > file.bytes) throw new Error('Incorrect weights');
      checksum.update(part);
      yield part;
    }
    if (count !== file.bytes || checksum.digest('hex') !== file.sha) throw new Error('Incorrect model checksum');
  }
  const chunks = [];
  let size = 0;
  worker.stdout.on('data', part => { size += part.length; if (size <= expected) chunks.push(part); else worker.kill(); });
  const stop = () => worker.kill();
  signal.addEventListener('abort', stop, { once: true });
  try {
    await Promise.all([exited, pipeline(inputs(), worker.stdin, { signal })]);
    if (size !== expected) throw new Error('Incomplete render');
    return Buffer.concat(chunks);
  } finally {
    signal.removeEventListener('abort', stop);
    cancel.abort();
    if (worker.exitCode === null) stop();
  }
}

// Use overlapping tiles so the enhancement network sees pixels beyond each
// boundary. Discard its border, then resolve 4x samples to the final 2K image.
async function finish(pixels, width, filters, signal, progress, deadline) {
  const { Tensor, safety, upscale } = await filters();
  const raw = { width, height: width, channels: 3 };
  const check = await sharp(pixels, { raw }).resize(224, 224).raw().toBuffer();
  const normalized = new Float32Array(check.length);
  let low = 255, high = 0;
  for (let i = 0; i < check.length; i++) {
    low = Math.min(low, check[i]); high = Math.max(high, check[i]);
    normalized[(i % 3) * 50176 + Math.floor(i / 3)] = check[i] / 127.5 - 1;
  }
  if (high - low < 5) throw new Error('No detail in the generated frame');
  const { logits } = await safety.run({ pixel_values: new Tensor('float32', normalized, [1, 3, 224, 224]) });
  if (!(logits.data[0] - logits.data[1] > 2)) return null;
  signal.throwIfAborted();
  progress('Refining details');
  const size = width * 2;
  const result = Buffer.alloc(size * size * 3);
  const tile = width / 4;
  for (let top = 0; top < width; top += tile) for (let left = 0; left < width; left += tile) {
    signal.throwIfAborted();
    if (Date.now() >= deadline) return sharp(pixels, { raw }).resize(2048, 2048).sharpen({ sigma: .85 }).png().toBuffer();
    const startX = Math.max(0, left - 16), startY = Math.max(0, top - 16);
    const w = Math.min(width, left + tile + 16) - startX, h = Math.min(width, top + tile + 16) - startY;
    const input = new Float32Array(3 * w * h);
    for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) {
      const offset = 3 * ((startY + i) * width + startX + j);
      for (let c = 0; c < 3; c++) input[c * w * h + i * w + j] = pixels[offset + c] / 255;
    }
    const { output } = await upscale.run({ input: new Tensor('float32', input, [1, 3, h, w]) });
    const y = output.data, stride = w * 4;
    for (let i = 0; i < 2 * tile; i++) for (let j = 0; j < 2 * tile; j++) {
      const pos = (4 * (top - startY) + 2 * i) * stride + 4 * (left - startX) + 2 * j;
      const offset = ((2 * top + i) * size + 2 * left + j) * 3;
      for (let c = 0; c < 3; c++) {
        const p = pos + c * 16 * w * h;
        result[offset + c] = Math.max(0, Math.min(255, Math.round(63.75 * (y[p] + y[p + 1] + y[p + stride] + y[p + stride + 1]))));
      }
    }
    output.dispose();
  }
  return sharp(result, { raw: { width: size, height: size, channels: 3 } }).resize(2048, 2048).png({ compressionLevel: 6 }).toBuffer();
}

export async function paint(prompt, style, filters, progress, cancel) {
  const begin = Date.now();
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(250000)]);
  init ??= start().catch(err => { init = undefined; throw err; });
  const { path, prefix, tokenize } = await init;
  const media = {
    photo: 'A lifelike editorial photograph', illustration: 'A detailed hand-drawn illustration',
    watercolor: 'A watercolor painting on textured paper', render: 'A polished 3D render', pixel: 'Crisp pixel art',
  };
  const subject = Object.hasOwn(media, style) ? `${media[style]} of ${prompt}` : prompt;
  const words = tokenize(' ' + subject.toLowerCase().replace(/\s+/g, ' ')).slice(0, 299);
  const ids = new Int32Array([prefix.length + words.length, prefix.length, ...prefix, ...words]);
  const count = 1 + words.length;
  const embeddings = await pass(path, 'encode', 32, encoder, Buffer.from(ids.buffer), count * 2304 * 4, signal);
  progress('Composing the scene');
  // Keep time for decoding and PNG delivery on slower shared CPU instances.
  const side = Date.now() - begin < 48000 ? 32 : 24;
  const header = Buffer.concat([Buffer.from(new Int32Array([count]).buffer), randomBytes(4), embeddings]);
  const latent = await pass(path, 'compose', side, transformer, header, side * side * 32 * 4, signal);
  progress('Rendering light, color and texture');
  const width = side * 32;
  const rgb = await pass(path, 'decode', side, decoder, latent, width * width * 3, signal);
  return finish(rgb, width, filters, signal, progress, begin + 236000);
}

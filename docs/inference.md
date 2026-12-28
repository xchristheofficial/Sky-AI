# Inference

Sky runs small language models on CPU, inside the deployment, not behind an API key.

| file | role |
| --- | --- |
| `native/sky.cpp` | the runner: loads a GGUF, streams tokens to stdout |
| `native/compile.sh` | builds it against llama.cpp |
| `api/response.js` | downloads and verifies the weights, spawns the runner, streams its output |
| `inference/paint.cpp` | the image renderer's native side |
| `inference/paint.js` | fetches the public SANA weights, runs them, returns a PNG |
| `inference/live.js`, `inference/evidence.js` | helpers for live lookups and citation checks |

## The models

| name | what it is used for |
| --- | --- |
| Qwen3-1.7B (IQ4_XS) | the general answer |
| Qwen3-0.6B (Q4_K_M) | compact fallback when memory is tight |
| Qwen2.5-Coder-1.5B | `/code` and code-shaped requests |

Each artifact is pinned by URL, size and SHA-256 in `api/response.js`. A download that does
not match its digest is discarded, not run.

## Why a child process

The runner is a separate binary so a generation timeout can kill it, so a crash cannot take
the function down with it, and so the memory ceiling can be enforced before the model is
loaded. The function writes the prompt to its stdin and reads tokens from its stdout.

## Streaming

Tokens are forwarded as they arrive, which is what makes the client's 80 ms repaint budget
worth having. The client also cleans as it goes: a stock opener is cut before it can
appear, a looping answer stops advancing at its third copy, and a closing offer of help is
dropped at the end.

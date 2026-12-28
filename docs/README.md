# Sky AI — the documentation

One page per subject, each describing what the code actually does. The README is the
tour; these are the reference.

| page | what it covers |
| --- | --- |
| [architecture.md](architecture.md) | the four layers, and why the split is where it is |
| [answering.md](answering.md) | the order the readers are tried in, why that order, and what is said when nothing answers |
| [exact-answers.md](exact-answers.md) | arithmetic, percentages, units and dates, computed not guessed |
| [swarm.md](swarm.md) | the fan-out over readers, the weights, and the arbitration |
| [knowledge-pack.md](knowledge-pack.md) | the packed snapshot: sources, shards, layout, rebuild |
| [data-sources.md](data-sources.md) | every upstream source, version and licence |
| [prompt.md](prompt.md) | the ChatML prompt, the budget, and the recap |
| [inference.md](inference.md) | the native model runner behind the API |
| [http-api.md](http-api.md) | the serverless routes and what each one accepts |
| [client.md](client.md) | the React app: state, streaming, and the renderer |
| [desktop.md](desktop.md) | the Go host, the installers, and the permissions model |
| [scoring.md](scoring.md) | the capability scoreboard and how to add a case |
| [testing.md](testing.md) | the three test suites and what each is for |
| [deploying.md](deploying.md) | Vercel, file tracing, headers, and the pack |
| [training.md](training.md) | what is trained, what is not, and the corpus |

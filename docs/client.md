# The client

React 19, TypeScript, Vite, Tailwind. One page, one shell, a conversation list on the left.

```
src/App.tsx            state and orchestration; the only file that owns the chat list
src/components/        presentational and feature components
src/lib/               logic with no JSX: api, assistant, answers, dates, speech, tools
```

## Answering a turn

`answer()` in `src/lib/assistant.ts` is the pipeline:

1. the exact answers — letters, arithmetic, units, document highlights, a fact the
   conversation already established — which never make a request;
2. otherwise `POST /api/response` and a stream;
3. as pieces arrive: `answerHead` cuts a stock opener, `cutRepetition` stops a loop,
   `trimSignOff` drops a closing offer, and the transcript repaints at most every 80 ms;
4. with Search on, the draft is checked against the evidence before it is shown, and a
   draft with unsupported figures is replaced by the closest evidence.

## Opening the workspace

`openWorkspace()` in `src/lib/api.ts` runs once at startup, and everything else waits on it:
`POST /api/workspace` creates a guest workspace, its id is kept in `localStorage`, and
`GET /api/workspace` reads the profile. A saved id is used directly.

That id can be gone — a cleanup, or a database restored from a backup — and the app used to
keep asking for it: every Retry repeated the same 404 and the screen never left *"Sky couldn't
connect to your workspace."* A **404 or 401 clears the id and opens a fresh workspace**; a
timeout or a 5xx is transient, so it propagates and the Retry keeps the chats behind it. The
distinction is carried by `ApiError.status`.

### When a request arrives without its workspace

The id travels as `Authorization: Bearer`, and also as `X-Sky-Workspace`. A preview proxy in
front of a dev server is entitled to strip credentials from a request, and when it does every
read arrives anonymous — which is indistinguishable, from the app's side, from a workspace that
does not exist.

So a `401` on a workspace or chat read is answered once by the **envelope**: a `POST` with
`?desktop=1` and a `text/plain` body carrying `{method, workspace, body}`. A body is the one
part of a request a proxy must forward. If the envelope works, the session keeps using it and
stops paying for the failed attempt. The desktop window has always used this transport, so
`api/` and the dev server already understood it.

The alert says which of the three things went wrong — the server's status, a timeout, or a
request that never left the browser — because an alert that only says "it failed" makes the
person guess, and guessing is what the Retry button is not for.

## The renderer

`AnswerBody.tsx` is a lazy chunk, so the first paint of the app does not pay for Markdown
and syntax highlighting. It renders code with a copy button, a run button for standalone
JavaScript, an edit mode, and a preview for HTML. `LazyBoundary` keeps a failed chunk from
taking the conversation down with it: the answer falls back to plain text.

## State

- Conversations live in Supabase, keyed by an anonymous workspace id in the session.
- The current chat is also mirrored in `localStorage` so a reload does not lose it.
- Settings — mode, theme, standing preferences — are local to the profile.
- A finished answer is announced once to screen readers through a polite live region; the
  streaming text is not.

## Accessibility

Live regions for status and answers, `aria-live` on errors with a Retry action, keyboard
focus rings everywhere, and a reduced-motion path for the voice animation.

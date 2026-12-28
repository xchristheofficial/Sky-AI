# Desktop

The desktop build is a Go host around the same web app, in `desktop/`.

| file | role |
| --- | --- |
| `host.go` | window, tray, update check, and the approved-action bridge |
| `platform_{darwin,linux,windows}.go` | the OS-specific half of each approved action |
| `setup.nsi` | the Windows installer script |
| `build.py` | builds and packages the three installers |

## The permissions model

Sky does not get unrestricted control of the computer. Every action that touches the OS —
opening an app, capturing a screen, adjusting volume, writing a file outside the workspace
— is a separate request the person approves, and the host refuses anything not on the
short list. `server/desktop-request.js` validates the request before the host sees it, and
`tests/desktop-request.test.mjs` pins what it refuses.

## Where the app runs

The host loads the deployed bundle, so a desktop build and a browser tab share one
codebase. Native features are opt-in: the web app asks whether the bridge exists
(`src/lib/desktop.ts`) and falls back to a normal browser when it does not.

## Installers

The three installers are produced by `desktop/build.py` and are deliberately not committed;
the build writes them to `desktop/` (and the release page) from the tagged sources.

# Q-In (Queueni) — Frontend

A queue-management workspace for cohorts. Three roles — **Member (`NATIVE`)**, **Admin**, and **Super admin** — with live queue positions, wait estimates, admin tooling and platform analytics.

Built with **Vite + React 19 + TypeScript + Tailwind CSS v4**. It needs the Queueni backend (Spring Boot).

## Run it

1. Start the backend first; see the README in the Queueni repository. It listens on port 1989.
2. Then, in this folder:

```bash
npm install
npm run dev
```

Open **http://localhost:5173**. The dev server forwards `/api` and `/ws` to the backend, so no settings are needed. To use another backend, copy `.env.example` to `.env.local`.

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 5173 |
| `npm run build` | Production build into `dist/` |
| `npm run typecheck` | Type-check with `tsc -b` |
| `npm test` | Unit tests |

With the backend's `local` profile, verification codes and reset links appear in the backend's console instead of being emailed.

## Keeping secrets out of GitHub

`npm install` turns on a check that stops a push containing a password, key or token. GitHub runs the same check on every push. Keep real values in `.env.local` or in Vercel's settings.

Everything starting with `VITE_` ends up in the public site, so never put a secret there.

## What's inside

- **Members**: register, verify email, join by code or QR, live position and wait, check in, service countdown, swap places, history, chat with mentions.
- **Admins** (`/admin/login`): create, open and close queues, show the entry QR, call, serve and skip people, manage cohorts and their members.
- **Super admins**: everything above, plus admins, webhooks and the platform overview.

## Project structure

```
src/
  App.tsx        routes and role guards
  api/, lib/     backend calls, types, helpers
  realtime/      the single live connection (STOMP over SockJS)
  hooks/         live channels, queue sync, service timer
  stores/        zustand stores: auth, queue, notifications, ui
  features/      chat and queue swaps
  components/    shared UI, layout, queue and admin parts
  pages/         one file per screen
```

## Deploying to Vercel

The repo includes a `vercel.json` configured for Vite:

- framework: `vite`
- build command: `npm run build`
- output directory: `dist`
- SPA rewrite: every path falls back to `index.html` so client-side routing works

**Via the dashboard:** import the repo, and deploy — the settings above are picked up automatically.

**Via CLI:**

```bash
npx vercel --prod
```

`vercel.json` forwards `/api` and `/ws` to `https://queueni.onrender.com`; change it there if the backend moves. Vercel cannot forward WebSockets, so live updates use slower HTTP polling. For full speed set `VITE_WS_URL` (for example `https://queueni.onrender.com/ws`) under Project → Settings → Environment Variables and redeploy.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | `tsx server.ts` — API + Vite middleware on port **3001** (override with `PORT`) |
| `npm run build` | `vite build` for the client + `esbuild` bundles the server to `dist/server.cjs` |
| `npm start` | `node dist/server.cjs` (serves static `dist/`) |
| `npm run lint` | `tsc --noEmit` — the only checker in the repo |
| `npm run package` | build + `pkg` → single-file `infra-flowguard.exe` (node24-win-x64) |
| `npm run clean` | `rm -rf dist` — Unix syntax; on Windows use `Remove-Item -Recurse -Force dist` |
| `npm run build:split` | builds all three split-hosting artifacts: client (`dist/`), `dist/backend-server.cjs`, `dist/frontend-server.cjs` |
| `npm run start:backend-service` / `start:frontend-service` | run the two halves of the split deployment independently (see Architecture) |

There is **no test framework**. Verify changes with `npm run lint` and the dev server.

`npm run lint` currently exits 2 with 4 **pre-existing** errors in `server.ts` (two `@modelcontextprotocol/sdk/dist/cjs/...` module-resolution errors, two `process.pkg` errors). These are expected — treat lint as "no *new* errors", not "clean".

## Setup

- `OPENAI_API_KEY` (required for AI chat), optional `OPENAI_BASE_URL` for an OpenAI-compatible proxy, `JIRA_URL` + `JIRA_PERSONAL_TOKEN` for MCP Atlassian, `APP_URL` for self-referential links. See `.env.example`.
- `.env*` is gitignored except `.env.example`. `data/` is gitignored, but `data/analysis_db.json` is already **tracked** — it will show up in diffs whenever you run the app, so stage deliberately.

## Architecture

The default path is still a single Node process: `server.ts` is Express API + Vite dev middleware in dev; in production (or under `pkg`) it serves static `dist/` instead. `process.pkg` also switches the data base directory from `process.cwd()` to the exe's directory. All `/api/*` route handlers live in `api.ts` (`registerApiRoutes`), imported by `server.ts` — this is what makes the split below possible without duplicating logic.

**Split hosting (frontend/backend as separate services):** `backend-server.ts` and `frontend-server.ts` are standalone entry points for deploying the API and the static client independently, e.g. as two separate Railway/Render/Fly services. Nothing about this changes the default monolithic path — `server.ts`, `npm run dev`, `npm run build`/`start`, and `npm run package` are all untouched.
- `backend-server.ts` — same `api.ts` routes, plain `cors()` unless `CORS_ORIGIN` is set (restrict to the frontend's real origin in production), no static/Vite. Reads/writes `data/` relative to `process.cwd()` — needs a persistent volume in production or `data/analysis_db.json` and chat history vanish on redeploy.
- `frontend-server.ts` — serves the Vite-built `dist/` as a SPA. No API code, no secrets.
- The client no longer assumes same-origin `/api/*`: every call is prefixed with `API_BASE_URL` (`src/lib/utils.ts`), which reads `import.meta.env.VITE_API_BASE_URL` (Vite build-time env var; needs `vite-env.d.ts`'s `vite/client` types to type-check). Empty string (unset) means same-origin, which is why the monolithic setup needs zero config changes. When splitting, set `VITE_API_BASE_URL` to the backend's public URL *before running `vite build`* — it's inlined at build time, not read at runtime.
- `npm run dev:backend` / `dev:frontend` run the two halves locally for testing the split; `dev:frontend` (plain `vite`) needs `VITE_API_BASE_URL` pointed at the backend or API calls have nowhere valid to go.

**Server endpoints:**
- `POST /api/jira/proxy` — the *only* sanctioned path to Jira. Base URL is hardcoded to `https://jira.technica-engineering.net`; `JiraConfig.url` in the client is display-only. Auth switches on `email`: Basic when present, Bearer otherwise. 30s timeout. Requests are restricted to an `ALLOWED_JIRA_PATHS` prefix allowlist — adding a new Jira endpoint to `src/lib/jira.ts` requires adding its prefix there too, or it 403s. HTML error pages (common on Data Center auth failures) are rewritten to a JSON `"Jira Connection Error"`.
- `GET`/`POST /api/analysis` — reads/merges `data/analysis_db.json` (auto-created as `{}` on start). POST is a shallow top-level merge validated by a Zod record schema.
- `POST /api/ai/ask` — OpenAI chat completions (`model: "deep-thinking"`) with an MCP Atlassian tool-calling loop. MCP runs `uvx mcp-atlassian` over stdio; the connection is lazy + cached (`mcpReady`, `toolsCache`) and also warmed in the background at startup. A failed MCP connect resets the cache so the next request retries.
- `POST /api/ai/chat` — plain completion proxy, no tools.
- `GET`/`POST`/`DELETE /api/ai/history` — per-user chat history under `data/history/<user>.json`; the username is sanitized to `[a-zA-Z0-9_-]`. Note the client (`AiAssistant.tsx`) hardcodes `user = "default"`.

**Client:** `src/App.tsx` is the orchestration layer — ~13,000 lines holding a `view` state machine (`dashboard`, `carryover`, `backlog`, `estimation`, `old`, `settings`, `tef_metrics`, `sprint_explorer`, `sprint_planning`, `pi_planning`, `pi_planning_analysis`, `rejection_analysis`, `sprints_analysis`, `ai_assistant`), all Jira fetching, and most derived metrics as `useMemo` blocks. Components in `src/components/` are prop-driven leaves rendered by it; they do not fetch. Adding a feature usually means editing `App.tsx`, not adding a file.

**State split (intentional, no single source of truth):** browser `localStorage` (`jira_config`, `issue_feedback`, `jira_notifier_prompt_dismissed`) + server-side `data/analysis_db.json`. When changing an analysis save path, preserve *both* the `localStorage` write and the POST to `/api/analysis`.

**Access control** is hardcoded, not a role system:
- Admin = email prefix `yriahi` (checked in `App.tsx` and again in `SetupView`). Non-admins see only PI planning / PI analysis / rejection views.
- Default view: `dashboard` for admin, `pi_planning` otherwise.
- AI assistant is gated on a separate `AI_AUTHORIZED_USERS` allowlist in `App.tsx`.

## Jira data contracts

These duplications are load-bearing; changing one copy silently desyncs views.

- **Sprint fields** are scanned as `sprint` / `customfield_10020` / `customfield_10500`, with string-form parsing (`id=…,name=…`). Duplicated in `App.tsx` (`getSprints`), `SprintPlanning.tsx`, and `SprintsAnalysis.tsx`.
- **Story points** fallback chain: `customfield_10508` → `customfield_10016` → `customfield_10008` → `customfield_10106`.
- The default `fields` array in `searchIssues()` (`src/lib/jira.ts`) is a contract for every downstream view — removing an entry breaks charts far from the call site.
- Search paginates at `maxResults=50`, capped at **1500** issues. "Missing data" bugs are often this cap or the 30s timeout, not UI logic.
- `TicketAnalysis.tsx` treats its `history` array as the canonical record (capped at 30 entries); top-level root cause / action plan are secondary.
- Projects are a fixed list (`TEF`, `HOPE`, `CIP`) with a hardcoded `TEF_COMPONENTS` list in `App.tsx`.

## Conventions & gotchas

- `DISABLE_HMR=true` disables HMR *and* file watching — deliberate (prevents flicker during agent edits), not a bug to fix. `data/**` is excluded from watching in both `vite.config.ts` and the server's inline Vite config.
- Vite/TS alias `@` → **repo root**, not `src/`.
- A local `cn()` helper (`twMerge(clsx(...))`) is copy-pasted per file. `src/lib/utils.ts` holds Jira-config readers plus `API_BASE_URL` — keep the `cn()` duplication pattern rather than introducing a shared one unless refactoring all callers.
- Tailwind CSS v4 (`@import "tailwindcss"` in `src/index.css`), React 19, Zod **v4**, Recharts, Lucide, Framer Motion (`motion`), `@hello-pangea/dnd` for drag-and-drop, jsPDF + `jspdf-autotable` and `xlsx` for export.
- Both `openai` and `@google/genai` are installed; the server currently uses `openai` only. `process.env.GEMINI_API_KEY` is still injected at build time in some configs — the README's Gemini instructions are stale.
- Server listens on `0.0.0.0`, so the dev server is reachable from the LAN.
- Other agent rule files live alongside this one: `AGENTS.md` (root) and `.roo/rules-*/AGENTS.md` (Roo Code, per-mode). Keep them consistent when changing the facts above.

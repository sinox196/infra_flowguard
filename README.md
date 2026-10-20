# INFRA FlowGuard

A Jira/PI-planning metrics dashboard for TEF/HOPE/CIP automotive projects —
sprint planning, backlog, rejection analysis, PI planning KPIs, and an AI
assistant over Jira data.

## Run locally

**Prerequisites:** Node.js

1. Install dependencies:
   `npm install`
2. Copy `.env.example` to `.env` and fill in `OPENAI_API_KEY`, `JIRA_URL`,
   `JIRA_PERSONAL_TOKEN` (see `.env.example` for details).
3. Run the app:
   `npm run dev`

The app is then available at `http://localhost:3001`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | API + Vite dev server on port 3001 |
| `npm run build` | Builds the client and bundles the server |
| `npm start` | Runs the built app |
| `npm run lint` | Type-checks with `tsc --noEmit` |
| `npm run package` | Builds a standalone Windows `.exe` |
| `npm run build:split` | Builds the split frontend/backend deployment artifacts |

See `package.json` for the full list of scripts.

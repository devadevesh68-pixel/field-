# AgriSmart Crop Advisory

AgriSmart helps farmers turn crop observations into practical, AI-assisted guidance for diagnosis, irrigation, nutrients, and next actions.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server
- `pnpm --filter @workspace/agrismart run dev` — run the web app
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required secrets: `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`, and `GEMINI_API_KEY`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/agrismart/src/App.tsx` — web routes, field-desk shell, forms, and report views
- `artifacts/agrismart/src/index.css` — AgriSmart visual language and responsive styles
- `artifacts/api-server/src/routes/advisories.ts` — authenticated profile, advisory, history, and dashboard API
- `lib/api-spec/openapi.yaml` — API source of truth
- `lib/db/src/schema/agrismart.ts` — profiles and advisories schema

## Architecture decisions

- Clerk owns browser authentication; Express uses Clerk session cookies and user IDs for row ownership.
- Advisory reports are generated as structured JSON server-side, validated before persistence, and never expose the Gemini key to the browser.
- The app uses the managed PostgreSQL database through Drizzle for durable profile and advisory history.

## Product

- Public landing page with real Clerk sign-in and sign-up
- Guided three-step crop advisory intake
- Structured advisory reports with diagnosis, confidence, action plan, irrigation, and fertilizer guidance
- Searchable and filterable history, dashboard metrics, severity breakdown, and farmer profile setup

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Run API codegen after changing `lib/api-spec/openapi.yaml`.
- Run web builds with workflow-provided `PORT` and `BASE_PATH`, or set them for local CLI builds.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

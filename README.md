# ALOS (Autonomous Legal Operations OS)

A multi-tenant legal practice management app built for small and mid-sized law firms. It pairs a Next.js 16 dashboard with Supabase (PostgreSQL, Row-Level Security, pgvector, and Deno Edge Functions) and an in-app AI legal assistant powered by Google Gemini and the Vercel AI SDK.

Live preview: [alos.buildationlabs.com.ng](https://alos.buildationlabs.com.ng)

> Built as a working MVP and public code showcase. Auth, firm isolation, SQL migrations, Edge Functions, and vector search are all wired up inside this repo.

## How it fits together

```mermaid
flowchart LR
  U["Signed-in firm staff"] --> N["Next.js 16 dashboard (12+ sections)"]
  N --> API["/api/ask-alos & /api/chat"]
  N --> SB["Supabase (Auth, SSR, Storage, PostgreSQL)"]
  API --> AI["Gemini / Vercel AI SDK"]
  API --> SB
  SB --> RLS["Firm-scoped RLS + pgvector (768-dim IVFFlat)"]
  SB --> EF["7 Deno Edge Functions"]
  EF --> RAG["process-document-rag (gemini-embedding-2)"]
  EF --> OPS["risk, escalation, billing, deadlines, daily brief, onboarding"]
```

## What is built here

- **Tenant isolation:** 8 PostgreSQL migrations (`supabase/migrations/`) lock cases, documents, invoices, escalations, and embeddings down to each firm with Row-Level Security.
- **Document search (RAG):** `document_sections` stores 768-dim `gemini-embedding-2` vectors with an `ivfflat` cosine index. The `match_document_sections` RPC filters matches by `firm_id`.
- **Edge Function security (`supabase/functions/_shared/security.ts`):** All 7 Deno Edge Functions share constant-time secret comparison, an origin allowlist (`ALLOWED_ORIGINS` instead of wildcard `*`), and generic 500 errors. `process-document-rag` and `onboarding-flow` re-check ownership straight from PostgreSQL so a caller from one firm cannot touch another firm's records.
- **Safe AI output & tool guards:** `AIBriefingCard` renders AI output as plain React text (no `dangerouslySetInnerHTML`), and `/api/chat` checks `firm_id` ownership before saving memos or tasks.
- **Background jobs:** 7 Edge Functions cover risk scoring, 48-hour inaction escalations, billing reminders, deadline alerts, daily briefs, new-case onboarding, and document embedding.
- **In-app legal assistant:** `/api/ask-alos` and `/api/chat` answer operational questions from live firm records, with role and profile checks.

## Tech stack

- **Frontend:** Next.js 16.1 (App Router), React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide React
- **Backend & DB:** Supabase (PostgreSQL, Auth, SSR, Storage, RLS, pgvector), Deno Edge Functions
- **AI:** Google Gemini (`@google/genai`), Vercel AI SDK (`ai`, `@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/react`)
- **Validation & helpers:** Zod v4, `date-fns`, `clsx`, `tailwind-merge`

## Folder structure

```text
alos-showcase/
├── src/
│   ├── app/
│   │   ├── (auth)/            # login, signup, accept-invite
│   │   ├── (dashboard)/       # dashboard, cases, risk, escalations, billing,
│   │   │                      # automation, discovery, documents, calendar, tasks,
│   │   │                      # activity, settings
│   │   ├── api/               # /api/ask-alos, /api/chat
│   │   └── auth/callback/     # Supabase SSR callback
│   ├── components/            # UI grouped by feature
│   ├── lib/                   # gemini, rag_engine, operational_tools, riskEngine,
│   │                          # escalationEngine, requireRole, getUserProfile
│   ├── types/                 # app.types.ts, database.types.ts
│   └── utils/supabase/        # client, server, middleware helpers
├── supabase/
│   ├── functions/             # 7 Deno Edge Functions + _shared/security.ts
│   └── migrations/            # 8 SQL migrations (schema, RLS, pgvector RAG)
└── docs/                      # PRD, blueprints, reports, deployment guide
```

## Run it locally

```bash
git clone https://github.com/buildationlabs/alos-showcase.git
cd alos-showcase
npm install
cp .env.example .env.local
```

Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and `NEXT_PUBLIC_APP_URL` in `.env.local` (plus `RESEND_API_KEY`, `ALLOWED_ORIGINS`, and `CRON_SECRET` when deploying Edge Functions).

Apply the SQL files in `supabase/migrations/` in order, deploy functions from `supabase/functions/`, then start the app:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Checks

```bash
npm run lint
npm run build
```

## More reading

Extra design notes sit in `docs/`: `prd.md`, `automation-blueprint.md`, `automation-guide.md`, `automation-report.md`, `cortex-blueprint.md`, `cortex-report.md`, `qa-testing-plan.md`, and `deployment.md`.

## Author

Built by **Adesola Adewole** (Buildation Labs) · [buildationlabs.com.ng](https://www.buildationlabs.com.ng) · [github.com/buildationlabs](https://github.com/buildationlabs)

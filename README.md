# stripe-hackaton-2026

Hackathon project: **Mandato**, an AI shopping agent that can only spend inside a mandate the user signed, with risk-proportionate checks and an auditable record of who authorised every payment. Built on the Open Bank Project sandbox.

## Docs

| Doc | What's in it |
|-----|--------------|
| [Challenge brief](docs/brief/challenge-brief.md) | Theme, guiding questions, rules, judging criteria, agenda |
| [Concept v1](docs/concept/mandato-concept-v1.md) | Problem, user flow, architecture, risk rules, open questions |
| [Alternative ideas: PQC & cyber](docs/concept/obp-post-quantum-cyber-hackathon-ideas.md) | Idea pool on OBP: post-quantum signing, agentic AI, DORA (not chosen) |
| [OBP sandbox guide](docs/guides/obp-sandbox-guide.md) | Account, API key, Direct Login, test payments |
| [7-minute demo script](docs/pitch/demo-script-7min.md) | Timed pitch outline and plan B |

## Layout

```
docs/     brief, concept, guides, pitch
backend/  Express + TypeScript API: payments behind PAYMENTS_BACKEND=obp|mock
frontend/ React + Vite + TypeScript banking UI (accounts, transactions, send money, OTP)
src/      (unused for now: app code lives in backend/ and frontend/)
scripts/  helper scripts (OBP smoke tests, seeding)
data/     fake test data only
demo/     slides, recordings, screenshots
notes/    team notes and decisions
context/  raw reference material
```

## Setup

```bash
cp .env.example .env   # fill in sandbox-only credentials, see the OBP guide
npm run setup          # installs root, backend and frontend dependencies
```

## Run

```bash
npm run dev        # backend on :4000 + frontend on http://localhost:5173 (payments via PAYMENTS_BACKEND in .env)
npm run dev:mock   # same, forced onto the mock bank (no OBP credentials needed)
```

Single-process demo: `npm run build && npm start`, then open http://localhost:4000.

The browser only talks to the backend (`/api/*`); Direct Login and every OBP call happen server-side.
In mock mode, payments of `MOCK_CHALLENGE_THRESHOLD` (default €100) or more ask for the OTP; the sandbox answer is `123`.
The mock bank keeps its state (balances, transactions, payment requests) in SQLite at `data/mock-bank.sqlite` (`MOCK_DB_PATH`), so it survives restarts. `npm run db:reset` (with the backend stopped) deletes it, and the next start re-seeds the demo data.

| Backend route | OBP call |
|---|---|
| `GET /api/banks` | `GET /obp/{v}/banks` |
| `GET /api/accounts` | `GET /obp/{v}/my/accounts` + `.../{view}/account` per account |
| `GET /api/accounts/:bank/:acc/transactions` | `GET .../{view}/transactions` |
| `GET /api/accounts/:bank/:acc/payments` | `GET .../{view}/transaction-requests` |
| `POST /api/accounts/:bank/:acc/payments` | `POST .../{view}/transaction-request-types/SANDBOX_TAN/transaction-requests` |
| `POST /api/accounts/:bank/:acc/payments/:id/challenge` | `POST .../transaction-requests/{id}/challenge` |

Only test environments and fake data. Never commit `.env`.

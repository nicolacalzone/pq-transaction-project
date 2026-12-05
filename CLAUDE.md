# CLAUDE.md

Guidance for Claude when working in this repository.

## What this repo is

Workspace for a one-day fintech hackathon (Saturday 2026-12-05, Milan, CET). Theme: make digital transactions more useful, secure and trustworthy. Demos are 7 minutes max, live from 16:00; code freeze and submission at 15:45.

**Chosen concept: "Mandato"** (working name). An AI agent shops and pays on the user's behalf, but only inside a **signed mandate** (spending caps, allowed categories and merchants, expiry). A **rules engine** checks each payment intent against the mandate, scores risk, and decides: pay automatically, ask the user to confirm (OTP), or block. Every decision goes into an **append-only, hash-chained authorization log** that answers "who authorised this payment, and on what basis?". Payments go through the **Open Bank Project (OBP) sandbox**, with a local mock bank (SQLite-backed) as fallback.

**Demo pivot (2026-12-05): quantum-safe payment receipts.** A fake shop (brainrot.store, Tung Tung Tung Sahur figures and plush) is paid through the bank; the bank signs a "payment succeeded" receipt JWT; the merchant verifies it against the bank's JWKS and ships. An attacker console factors the bank's (toy) RSA key and forges receipts; the bank switches live from RSA to a post-quantum signature (classical → hybrid in the UI: hybrid honours RSA receipts only if they are on the bank's PQ-signed list of pre-switch receipts; `pq-only` exists in the backend but is hidden) and the forgery starts failing at the merchant. Screens: `#/shop`, `#/merchant`, `#/bank` (old banking UI at `#/banking`). See `notes/decisions.md`.

**Current status:** banking UI slice built. **Stack decided (2026-12-05):** TypeScript everywhere: `backend/` is Node + Express 5, `frontend/` is React 19 + Vite. See `notes/decisions.md`. Payment authorizations are signed JWTs (RS256 or ML-DSA-65, switchable live) shown in a token panel. Rules engine, agent, mandate and hash-chained log are not built yet.

## Repository layout

```
docs/
  brief/challenge-brief.md      Official challenge: guiding questions, rules, judging criteria, agenda
  concept/mandato-concept-v1.md Product concept: flow, architecture, risk rules, demo script, open questions
  concept/obp-post-quantum-cyber-hackathon-ideas.md  Alternative idea pool: PQC, agentic AI, DORA concepts on OBP (not chosen)
  guides/obp-sandbox-guide.md   Step-by-step OBP sandbox setup: account, consumer key, Direct Login, payments
  pitch/demo-script-7min.md     Timed 7-minute demo outline, criteria coverage, plan B checklist
backend/                        Express + TS API (src/payments: PaymentsClient interface, obp.ts, mock.ts; src/authz: signed payment-authorization JWTs, JWKS, signing policy)
                                src/seal: signing-algorithm registry (toy RS256, ML-DSA-44/65/87, SLH-DSA), JWS, keyring
                                src/bank, src/merchant, src/shop: storefront demo services + routers, composed in src/storefront.ts
frontend/src/storefront/        Shop (with attacker console), merchant dashboard, bank crypto console
frontend/                       React + Vite + TS banking UI; /api proxied to the backend in dev
src/                            Unused for now (app code lives in backend/ and frontend/)
scripts/                        Helper scripts: OBP smoke tests, seeding, demo reset
data/                           Fake/test data only: mock shop catalog, fixtures, sample mandates; mock-bank.sqlite (runtime state, git-ignored)
demo/
  slides/                       Pitch slides
  recordings/                   Backup demo video (git-ignored, keep locally)
  screenshots/                  Screenshots for slides/submission
notes/                          Team notes, decisions, standup logs
context/                        Raw reference material (API dumps, external docs) for Claude/the team
.env.example                    Template for OBP sandbox credentials (copy to .env)
```

Where to read first:
- **What to build and why:** `docs/concept/mandato-concept-v1.md`
- **How we're judged:** `docs/brief/challenge-brief.md` §3
- **Any OBP/payment code:** `docs/guides/obp-sandbox-guide.md`
- **Anything demo-facing:** `docs/pitch/demo-script-7min.md`

## Planned architecture (from the concept doc)

| Component | Role | Real or mock |
|---|---|---|
| User app | Sign/revoke mandate, OTP confirmations, log timeline | Real (simple web app) |
| AI agent | Understands the request, builds the cart, emits a *payment intent* | Real (LLM with tools) |
| Mock shop | Fake catalog, includes a malicious merchant for the prompt-injection demo | Mock |
| Rules engine | Verifies mandate signature and limits, scores risk, decides outcome | Real: **core of the project** |
| Authorization log | Append-only, hash-chained events | Real (any DB) |
| Payments | Creates the transaction request | OBP sandbox, mock fallback |

Invariant: **the agent never touches the account directly.** It can only propose a payment intent; only the rules engine can turn it into a transaction request.

Risk outcome: low → pay and notify; medium → readable summary + OTP; high or out of mandate → block and explain. Risk weights are hand-set for the demo, no trained model needed.

## Hard rules

- **Sandbox and fake data only.** Never use production credentials or real personal/customer data (hackathon rule).
- **Never commit `.env`** or any credential. Keep secrets in `.env` (git-ignored); update `.env.example` when adding new variables.
- **Direct Login runs on the backend only**, never in browser code (it sends the password).
- **Keep the OBP client swappable.** Payments sit behind `PaymentsClient` in `backend/src/payments/types.ts` (`listAccounts`, `listTransactions`, `createPayment`, `answerChallenge`, …) with an OBP implementation and a mock (state in SQLite, `MOCK_DB_PATH`, default `data/mock-bank.sqlite`, git-ignored) returning the same normalized shapes, switchable via `PAYMENTS_BACKEND=obp|mock`. The demo must survive a sandbox outage. `frontend/src/types.ts` mirrors those shapes: keep them in sync.
- Prefer a working end-to-end slice over breadth: judges reward a flow that runs, and the demo shows at most ~3 screens.

## OBP sandbox gotchas

- API host: `https://apisandbox.openbankproject.com`; current version `v6.0.0` (older versions still served).
- **No trailing slash** in URLs (404). Always send `Content-Type: application/json`.
- Auth header: `DirectLogin: token=$OBP_TOKEN`.
- Payments: `SANDBOX_TAN` transaction requests. `COMPLETED` = done; `INITIATED` + `challenge` = needs an OTP. Sandbox OTP answer is `123`, 3 attempts. That threshold challenge is a natural "proportionate verification" demo moment.
- New accounts start at 0 € and may need the `CanCreateAccount` role; funded test accounts may need to come from the organizers.
- Endpoints marked ⚠️ in the guide are from the docs and not yet verified with a real token.

## Commands

- `npm run setup`: install root, backend and frontend deps
- `npm run dev` / `npm run dev:mock`: backend :4000 + frontend :5173 (mock forces `PAYMENTS_BACKEND=mock`)
- `npm run typecheck`, `npm run build`, `npm start` (serves `frontend/dist` from the backend)
- `npm run db:reset`: delete the mock bank and authz SQLite files (stop the backend first); the next start re-seeds the demo data and generates new signing keys

## Conventions

- **Language:** everything is in English: docs, code, identifiers, commit messages.
- File and directory names: lowercase kebab-case, ASCII only (no spaces).
- Amounts, risk weights and the demo persona ("Giulia") in the docs are assumptions, not requirements: keep them configurable.
- When a decision from the concept's open questions gets made (stack, UI, mandate as JWT vs OBP consent, product name), record it in `notes/` and update this file.

# Decisions

## 2026-12-05: Tech stack

- **Backend:** Node 22 + Express 5 + TypeScript (`backend/`), run with `tsx` in dev.
- **Frontend:** React 19 + Vite + TypeScript (`frontend/`), plain CSS (no UI framework).
- **Why:** one language across both halves, fast iteration, Node already installed on the team machines.
- **OBP usage:** OBP is used only for banking data and money movement (banks, accounts, balances, transactions, SANDBOX_TAN transaction requests and challenges). Everything else (mandate, rules engine, log) will be ours.
- **API version:** `v5.1.0` by default (`OBP_API_VERSION`), view `owner` (`OBP_VIEW_ID`).

## 2026-12-05: Mock bank persistence

- The mock bank (`PAYMENTS_BACKEND=mock`) stores accounts, balances, transactions and payment requests in SQLite via Node's built-in `node:sqlite` (no extra dependency, Node 22.13+).
- File: `MOCK_DB_PATH`, default `data/mock-bank.sqlite`, git-ignored. Seeded with demo data on first start; `npm run db:reset` deletes it.
- OBP mode does not use it: the sandbox itself keeps OBP transactions.

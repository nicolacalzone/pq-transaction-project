# Team Dystopia: signed payment receipts you can trust

One-day fintech hackathon project (Milan, 5 December 2026), on the theme "make digital transactions more useful, secure and trustworthy".

**The problem.** An online shop ships when the bank tells it "payment succeeded". That message is trusted because the bank signs it. If an attacker can work out the bank's signing key from its public key, they can sign fake receipts: the goods ship, and no money ever moves.

**What we built.** Three websites that talk to each other through a real backend:

| Screen | Route | What it does |
|---|---|---|
| **brainrot.store** (store) | `#/store` | Giulia buys a Tung Tung Tung Sahur figure. Payment goes through the bank (OTP above the threshold). Includes an **attacker console** that factors the bank's toy RSA key and sends a forged receipt to the merchant. |
| **brainrot.store Merchant console** (merchant) | `#/merchant` | Verifies every receipt against the bank's published keys with 11 checks, ships or rejects, reconciles with the bank's ledger, and can re-check every stored receipt with today's keys. |
| **SamBank** (bank) | `#/bank` | Moves the money, signs receipts, publishes its keys (JWKS), and switches signing algorithm **live**, without stopping payments. |

**The demo in one line.** A genuine purchase passes; a forged receipt passes too while the bank signs with RSA (€189 shipped, €0 received); the bank switches to a new signature algorithm (ML-DSA-65, NIST FIPS 204); the same forgery is now rejected, and genuine old receipts keep verifying.

**How the switch works.** The bank has two modes: *classical* (signs RS256) and *hybrid* (signs ML-DSA-65). On switching to hybrid, the bank publishes the fingerprints of every RSA receipt it issued before the switch, as a list signed with the new key. The merchant then requires both halves: the post-quantum signature, and an RSA signature that is on that list. Old receipts stay valid, new RSA forgeries fail, and the checkout code in the browser never changes. Hybrid is only safe when both servers are updated: the bank must add the post-quantum signature and the merchant must require it.

## For the peer reviewer

Start with **[FOR_THE_PEER_REVIEW/peer-review-slides.pdf](FOR_THE_PEER_REVIEW/peer-review-slides.pdf)**: 8 slides that walk through a genuine purchase, a forged receipt, and the fix, using screenshots from one recorded run of the app. The same deck is in `FOR_THE_PEER_REVIEW/index.html` if you want to click through it in a browser (arrow keys to navigate).

Honest limits:
- The RSA key is a **toy 80-bit key** (`SEAL_RSA_BITS`) so the browser can factor it live. It stands in for RSA-2048, which nobody has publicly broken.
- ML-DSA and SLH-DSA come from an **unaudited** pure-JS library from the noble family: proof of concept only.
- The demo runs on a **mock bank** (SQLite) by default; the Open Bank Project sandbox is supported behind the same interface.
- Fake data only. No real money, accounts or personal data.

## Run it

```bash
cp .env.example .env   # sandbox-only values; the mock bank needs none
npm run setup          # installs root, backend and frontend dependencies
npm run dev:mock       # backend on :4000 + frontend on http://localhost:5173, mock bank
```

Open `http://localhost:5173/#/store`, `#/merchant` and `#/bank` in three windows side by side.

- `npm run dev`: same, but payments go through `PAYMENTS_BACKEND` from `.env` (`obp` or `mock`).
- `npm run build && npm start`: single process, open http://localhost:4000.
- `npm run db:reset` (backend stopped): deletes the mock bank and signing-key databases; the next start re-seeds them. `POST /api/demo/reset` clears the storefront state between demo runs.
- Shop OTP for the sandbox is `123`.

## Layout

```
backend/                Express 5 + TypeScript API
  src/seal/             signing algorithms (toy RS256, ML-DSA-44/65/87, SLH-DSA), compact JWS, keyring
  src/bank/             signing policy (classical / hybrid), payments, receipts, JWKS, pre-switch list, benchmark
  src/merchant/         receipt verification pipeline, orders, re-check, reconciliation
  src/shop/             catalog and checkout
  src/payments/         PaymentsClient: OBP sandbox or mock bank (PAYMENTS_BACKEND=obp|mock)
  src/authz/            signed payment-authorization tokens for the older banking UI
frontend/               React 19 + Vite + TypeScript
  src/storefront/       shop (with attacker console), merchant console, bank console
FOR_THE_PEER_REVIEW/    peer review deck (PDF + HTML) and screenshots
storefront-demo-v2/     earlier prototype and the live pitch presentation
docs/                   challenge brief, concept notes, OBP sandbox guide, demo script
notes/decisions.md      decisions made during the day
data/                   fake test data only (SQLite files are git-ignored)
```

## API

| Route | What it does |
|---|---|
| `GET /api/shop/products` | Catalog |
| `POST /api/shop/checkout`, `POST /api/shop/orders/:id/otp` | Pay for an order (OTP when needed) |
| `GET /api/bank/state`, `GET/PUT /api/bank/policy` | Bank balances, receipts, audit log; read or switch the signing mode |
| `GET /api/bank/jwks` (also `/.well-known/jwks.json`) | The bank's public keys |
| `GET /api/bank/legacy-receipts` | Signed list of pre-switch RSA receipt fingerprints |
| `POST /api/bank/keys/:algorithm/rotate`, `POST /api/bank/benchmark` | Rotate a key; compare algorithm sizes and timings |
| `POST /api/merchant/webhooks/payment-receipt` | Where receipts (genuine or forged) arrive |
| `GET /api/merchant/state`, `POST /api/merchant/recheck`, `POST /api/merchant/reconcile` | Orders and verdicts; re-check stored receipts; compare with the bank ledger |

The older banking UI from the morning (accounts, transactions, send money, token panel) is still at `#/banking`.

The browser only talks to the backend (`/api/*`). Direct Login and every OBP call happen server-side. Never commit `.env`.

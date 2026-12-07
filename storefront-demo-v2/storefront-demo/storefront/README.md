# Storefront

A simple store. The card is charged by the **real Stripe Node SDK** against
**`stripe-mock`** (Stripe's local API server), and the money settles through the
**Open Bank Project** sandbox. Pay for something and the same transaction shows
up in the merchant's orders and on the bank ledger — with the money moving.

No network, no Stripe key, no real card, no real money.

## Run

```bash
cd ~/repos/_triuzzi-labs/hack-the-transaction

npm run stripe-mock   # terminal 1 — Stripe's local API, :12111
npm run sandbox       # terminal 2 — the bank, :4010
npm run storefront    # terminal 3 — the store, :3300
open http://localhost:3300
```

`storefront/` has its own `package.json`; run `npm install` there once.

## The demo

1. Add a product to the cart and click **Pay**.
2. The backend checks Alice's OBP balance before charging. If it cannot cover
   the total, the checkout returns `409` and the card is **not** charged.
3. The backend calls `stripe.charges.create(...)` through the Stripe SDK, which
   talks to `stripe-mock` on `:12111`. The charge comes back `succeeded`.
4. On success, the backend settles the amount in OBP: Alice's account is
   debited, the merchant's account is credited, and both ledger entries are
   written by the bank.
5. The order appears in the merchant panel, the receipt shows the Stripe charge
   id and the OBP transaction id, and both bank balances update.

**Reset** reseeds the shared OBP sandbox (Alice back to €2,500, merchant to
€500) and clears the store's orders.

## What is real

- **Real:** the Stripe Node SDK and its request/response handling, the
  `stripe-mock` API contract, the OBP sandbox payments and ledger, and the OBP
  risk-based OTP answered during settlement.
- **Mock:** `stripe-mock` returns canned responses; it does not process cards or
  move money. The card form is illustrative — the charge uses Stripe's test
  token `tok_visa`.
- **Optional live mode:** set `STRIPE_MODE=live` and `STRIPE_SECRET_KEY` to point
  the same SDK at `api.stripe.com`. It throws if the key is missing rather than
  silently falling back to the mock.

## Layout

```
storefront/
  server.js              HTTP server, checkout, reset
  src/stripe.js          Stripe SDK + stripe-mock / live mode
  src/bank.js            OBP settlement, balances, transactions
  public/index.html      the store, merchant and bank UI
  public/app.js          UI wiring
  public/styles.css      the styling
```

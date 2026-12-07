# Seal Lab

A payment is not money moving. It is an **instruction** — "pay €1,299 to this
merchant" — and the system trusts it because the instruction is **sealed**. Seal
Lab runs a real sandbox payment through the Open Bank Project rail, then breaks
its seal in the browser and forges the instruction. Flip the seal to ES256 and
the same forgery is rejected.

It is the RSA audit turned into a payments demo: the blast radius of a broken
seal is **authenticity**, not confidentiality. A forged "payment succeeded"
ships goods while the bank balance never moves.

## Run

```bash
cd ~/repos/_triuzzi-labs/hack-the-transaction

npm run sandbox      # terminal 1 — the bank, :4010
npm run seal-lab     # terminal 2 — Seal Lab, :3200
open http://localhost:3200
```

No dependencies to install. Node 22 is enough. The app reads the same `.env` as
the rest of the workspace.

## The 90-second demo

1. **Pay an order.** Click *Pay €129*. The bank moves real sandbox money, seals
   a "payment succeeded" instruction with RS256, and the merchant ships. All
   verification checks are green and the ledger says **money moved: yes**.
2. **Break the seal.** In the break bench, pick the €1,299 watch and click
   *Factor & forge*. The page factors the published 80-bit modulus with
   Pollard's rho in your tab (about a second), recovers the private exponent,
   and mints a valid RS256 seal for an instruction no bank ever issued.
3. **Send the forgery.** Click *Send forged seal to merchant*. Every check
   passes. The merchant ships €1,299 of goods and the ledger says **money moved:
   no**. The bank balance is unchanged. That is the loss.
4. **Fix it.** Click *ES256 · after migration*. Pay an order: it still settles.
   Factor and forge again: the merchant rejects it — *RS256 is not accepted
   (policy requires ES256)*. The seal moved; the payments did not stop.

## What is real and what is toy

Say this plainly if a judge asks.

- **Real:** the Open Bank Project sandbox payments, the accounts and balances,
  the risk-based OTP, the ES256 key (a genuine P-256 key from `node:crypto`),
  and the merchant's verification policy and replay protection.
- **Toy:** the RSA key. A spec-compliant RS256 signature needs a modulus of at
  least ~496 bits just to hold the SHA-256 DigestInfo, and a modulus that large
  cannot be factored on stage. So the RSA side uses an **80-bit modulus with a
  truncated SHA-256 digest**. The forgery is exactly the same attack — published
  modulus → factor → private exponent → sign — only the size is shrunk so you
  can watch it happen. Real RS256 uses a ≥2048-bit modulus.

The RSA key is regenerated on every restart and is never persisted. Never use it
for anything that matters.

**Reset** reseeds the shared OBP sandbox, so Alice is back to €2,500 and the
merchant to €500, then clears Seal Lab's own orders, ledger and replay cache. It
is a full demo reset: other apps pointed at the same sandbox see the reseed too.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/state` | mode, JWKS, orders, ledger, audit, balances |
| POST | `/api/pay` | `{ orderId }` — real OBP payment + genuine seal |
| POST | `/api/attack` | `{ orderId, token }` — merchant verifies a forged seal |
| POST | `/api/mode` | `{ mode: "rs256" \| "es256" }` — rotate the seal |
| POST | `/api/reset` | reset orders, ledger and replay cache, and reseed the bank to €2,500 / €500 |
| GET | `/.well-known/jwks.json` | the published keys, like a real issuer |

## Self test

```bash
npm run seal-lab:test
```

Checks the sealing math and merchant policy, then drives the running app over
HTTP: a genuine payment, a forged seal accepted under RS256, the same forgery
rejected under ES256, and a genuine payment still settling under ES256.

## Layout

```
seal-lab/
  server.js              HTTP server, state, routes
  src/seal.js            toy RSA keygen, seal signing/verification, ES256
  src/merchant.js        verification policy and check trace
  src/bank.js            OBP sandbox payments and balances
  public/bench.js        in-browser Pollard rho + forgery
  public/app.js          UI wiring
  public/index.html      the page
  public/styles.css      the styling
  scripts/selftest.js    unit + end-to-end checks
```

## Why it matters

The RSA exposure audit found the blast radius is authentication, not
confidentiality: JWKS keys are public by design, so if the modulus can be
factored the private key follows and every token signed by it can be forged.
Seal Lab makes that sentence physical. The answer is not a better algorithm; it
is the ability to change algorithms without stopping the payments.

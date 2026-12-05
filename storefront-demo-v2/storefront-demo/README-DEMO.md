# Storefront demo

Everything the demo actually runs:

- **OBP sandbox** — the bank on `:4010` (accounts, payments, OTP, ledger).
- **Storefront** — the store on `:3300`: real Stripe Node SDK against a local
  `stripe-mock`, settlement through OBP.
- **Seal Lab** — the forgery demo on `:3200`: factor the published toy modulus,
  forge a seal, ship goods while the bank stays still. It has a real
  **classical / hybrid / enforced** backend flag.
- **Presentation** — the seven-slide light deck on `:3400`, with live payment,
  forgery and the three-position migration switch.

## Prerequisites

- Node 22 or newer.
- `stripe-mock` (Stripe's local API). On macOS:

```bash
brew install stripe-mock
```

The Stripe SDK is already bundled in `storefront/node_modules`. If it is
missing, run `cd storefront && npm install`.

## Start

```bash
npm run demo
```

Then open **http://localhost:3400**.

`npm run stop` stops everything. Logs land in `.run/`.
`npm run rehearse` checks the five services and resets the bank + Seal Lab to a
clean start.

## Or start each service

```bash
npm run sandbox        # :4010
npm run stripe-mock    # :12111
npm run storefront     # :3300
npm run seal-lab       # :3200
npm run presentation   # :3400
```

## The demo

1. **Part 1 — payment.** *Run the payment* charges the watch through Stripe and
   settles it in OBP. If Alice cannot cover it, the deck reseeds the bank first.
2. **Part 2 — the seal.** p and q merge into n, a key pair, the token signed and
   verified.
3. **Part 3 — the break.** *Factor & forge* runs Pollard's rho in the browser;
   *Send forged seal* ships goods while the bank stays at €0.00.
4. **Part 4 — the migration.** Four lanes, classical and PQC side by side, zero
   dropped payments.
5. **Part 5 — the flag.** The switch: **Old** (RS256 only) → **Hybrid** (accept
   both) → **New** (ES256 only). *Test the old RS256 seal* is accepted in Old and
   Hybrid, rejected in New.
6. **Part 6 — the provider.** Key lifecycle, JWKS rotation, deprecation.
7. **Part 7 — closing.** The answer is agility.

**Reset** reseeds the shared bank to Alice €2,500 / merchant €500.

## Backup

`bash scripts/record-demo.sh [file] [seconds]` records the screen with
`screencapture -v` (macOS may ask for Screen Recording permission). The static
deck is exported to PDF from Diagram.

## Notes

- `.env` holds the OBP sandbox credentials. Keep it private; do not commit it.
- The sandbox seeds itself on first start and writes `data/sandbox.json`.
- The design source is the Diagram board **Storefront Live — Slides**:
  `https://diagram.bendingspoons.com/r/room-23b0b526-3448-4b6d-a4b9-3105f3a6a720?title=Storefront+Live+—+Slides`
- The toy RSA key in Seal Lab is 80 bits and exists to be broken. Never use it
  for anything real.
- `presentation/QA.md` has the answers for the jury.

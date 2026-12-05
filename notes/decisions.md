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

## 2026-12-05: Payment authorization tokens and the signing policy

- Every completed payment gets a signed JWT issued by the backend (`backend/src/authz`): `iss` rules engine, `sub` payer account, `txn` (amount, payee, ids), `approved_by: auto | otp`.
- Signing algorithm is a **runtime policy**, switchable live from the UI token panel (`PUT /api/crypto-policy`): `RS256` (RSA-2048, classical) or `ML-DSA-65` (FIPS 204, post-quantum). Both public keys stay in the JWKS so earlier tokens keep verifying.
- ML-DSA JOSE representation follows the IETF draft (draft-ietf-cose-dilithium): JWS `alg: "ML-DSA-65"`, JWK `kty: "AKP"` with `pub`.
- Node 22's `node:crypto` has no ML-DSA, so we use `@noble/post-quantum` (pure JS, also used in the browser to verify). It is **unaudited**: PoC only.
- Keys, policy and tokens persist in `data/authz.sqlite` (git-ignored, demo keys only); `npm run db:reset` removes it.

## 2026-12-05: Pivot of the demo to quantum-safe payment receipts (from storefront-demo-v2)

- **Story:** a payment is an instruction the merchant trusts because the bank *signs* it. If the signature is RSA and an attacker can factor the public modulus (a quantum computer with Shor's algorithm), they can forge "payment succeeded" receipts: goods ship, no money moves. Switching the bank to a post-quantum signature at runtime makes the same forgery fail at the merchant.
- **Three screens** in the React app (hash routes): `#/shop` (customer + attacker console), `#/merchant` (receipt verification and bank reconciliation), `#/bank` (migration switch, PQ algorithm, JWKS, benchmark). The old banking UI stays at `#/banking`.
- **Migration modes** (bank, switchable live): `classical` (sign RS256, JWKS has RSA), `hybrid` (sign PQ, JWKS has RSA + PQ, RSA receipts honoured only if on the bank's PQ-signed list of pre-switch receipts; see below), `pq-only` (sign PQ, RSA retired from the JWKS, forgery rejected).
- **Hybrid closes the forgery without breaking old receipts (2026-12-05).** Plain "accept RSA or PQ" let forged RSA receipts through (downgrade), and pq-only rejected every genuine pre-switch RSA receipt. Now, on switching to `hybrid`, the bank stops signing RSA and publishes the SHA-256 fingerprints of every RSA receipt it issued, as a JWS signed with the PQ key (`GET /api/bank/legacy-receipts`). The merchant accepts an RSA receipt only if its RSA signature verifies **and** it is on that PQ-signed list; a forged RSA receipt is not on it. The bank UI shows classical → hybrid; `pq-only` is commented out in `frontend/src/storefront/bank-console.tsx` (backend still supports it). The merchant screen has "Re-check with today's bank keys" (`POST /api/merchant/recheck`): after the switch, genuine old RSA receipts stay valid and receipts forged earlier turn invalid.
- **The merchant trusts whatever the bank publishes in its JWKS.** That is what makes the bank's switch visible at the merchant without a merchant redeploy.
- **The RSA key is a toy (80-bit modulus by default, `SEAL_RSA_BITS`) with a truncated SHA-256 encoding**, ported from storefront-demo-v2's Seal Lab, so the browser can factor it live with Pollard's rho. It stands in for RSA-2048 against a quantum computer. Real RSA-2048 is not broken; say so if asked.
- **PQ algorithms:** ML-DSA-44/65/87 (FIPS 204) and SLH-DSA-SHA2-128f (FIPS 205) via `@noble/post-quantum` (unaudited, PoC only). JOSE shape follows the IETF drafts (`kty: "AKP"`).
- **"Signature", not "encryption":** receipts are signed, not encrypted. The quantum threat in this demo is to authenticity.
- **Backend layout:** `seal/` (algorithm strategy registry, compact JWS, keyring), `bank/` (policy, payments, receipts, reconciliation, benchmark), `merchant/` (verification pipeline, orders, deliveries), `shop/` (catalog, checkout); composed in `storefront.ts`. State is in memory; `POST /api/demo/reset` clears it.
- **Product images:** the team's own `frontend/public/products/ttt1.jpg` … `ttt9.jpg` (Tung Tung Tung Sahur figures and plush). The earlier Wikimedia Commons images were dropped.

## 2026-12-05: Shop rebrand to "brain.rot" and restyle

- The shop is now called **brain.rot** (display name only). Account ids stay `merchant-bank/brainrot-bazaar` so existing `.env` files and mock databases keep working; the receipt audience default is now `brain.rot` (`RECEIPT_AUDIENCE`).
- Catalog rebuilt around the `ttt*` photos: 8 products, ttt1 is the hero image. Ratings and review counts were removed (made-up numbers).
- Restyle follows `.claude/skills/anti-slop-design`: neutral warm canvas that lets the photos lead, one near-black accent, SVG icons instead of emoji, one "Buy now!" button per product (no cart: checkout is always a single item), order summary in checkout, focus rings and reduced-motion support. Shop styles live in `frontend/src/storefront/shop.css` (scoped tokens under `.sf-shop`), so the merchant and bank screens are unchanged.
- Bank console restyled with the same skill (dense technical layout, light theme: white panels on a cool grey canvas, amber for forgeable modes, green for post-quantum): sentence-case header with balances, the three migration modes as one connected track that states the forgery outcome per step, a "now signing / merchants trust" status line under the switch, flat signature bars, dot-plus-text state instead of pills, SVG icons. Styles in `frontend/src/storefront/bank.css`, scoped under `.sf-bank`; `storefront.css` is now imported first in `root.tsx` so per-screen styles win ties.

## 2026-12-05: Three distinct site identities (shop, merchant, bank)

- **Goal:** when the presenter flips between windows, the audience sees at a glance that these are three different organisations' websites.
- **brainrot.store (shop, `#/shop`):** warm cream canvas, magenta brand (`#d1145a`) on primary buttons and product tags, pill-shaped buttons, heavy lowercase wordmark, spiral logo mark. The OTP step shows a small Dystopia Bank strip, like a real 3-D Secure page.
- **brainrot.store Seller console (merchant, `#/merchant`):** same brand as the shop: same spiral logo, magenta, cream canvas, sticky header, container width, pill buttons and footer (the page root is `.sf-shop.sf-merchant`, so it reuses the shop tokens and `sf-shop-*` primitives). What marks it as the back office: a dark "Seller console" chip with a lock next to the wordmark, a sunken staff bar under the header ("Staff view. Customers never see this page." + the bank keys the merchant trusts), "View storefront" in place of the shop's "Attacker" button, a data-dense layout (KPIs, receipt list, verdict, orders table), a dark dot on the favicon and in the demo nav, and its own tab title. Verdict colours: green valid, red rejected, amber defrauded. Emojis replaced with SVG icons; verdict titles in sentence case; "Re-check with today's bank keys" sits in the page header (it acts on every receipt). Styles in `frontend/src/storefront/merchant.css`.
- **Dystopia Bank (bank, `#/bank`):** navy masthead (`#0b2545`) with a brass rule, serif wordmark and H1, brass bank-building emblem; navy headings and outline buttons. Amber/green keep their forgeable/post-quantum meaning.
- **Logos and tab identity** live in `frontend/src/storefront/brand.tsx` (one definition per mark). Each screen sets its own browser tab title, favicon and `theme-color` (`useSiteIdentity`), so side-by-side windows are distinguishable from the tab bar too. The demo switcher at the top is neutral "browser chrome" with each site's mini logo.

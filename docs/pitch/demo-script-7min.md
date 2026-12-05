# 7-minute pitch script

Dec 5, 2026. The deck is the live HTML deck in `storefront-demo-v2/storefront-demo/presentation/` (`npm run demo`, then http://localhost:3400). Jury answers: `presentation/QA.md`. This file is what we say and click.

**Problem in one line:** the store ships when the bank says "paid"; if someone can fake the bank's signature, the store ships and no money moves.
**Solution in one line:** one switch per system (old, either, new) to change the signature without stopping payments. Change the signature, not the payment.

Two speakers: **Narrator** (talks, owns the clock) and **Driver** (clicks, silent unless asked). Everything live runs on the OBP sandbox, a local Stripe mock and Seal Lab (the forgery demo service; its name isn't on the slides).

## Timing

| Time | Slide | Live action | Criteria hit |
|---|---|---|---|
| 0:00–0:50 | 1 · The store ships when the bank says paid | Run the payment | Relevance, execution |
| 0:50–1:25 | 2 · The bank signs every confirmation | Animation | Clarity |
| 1:25–3:00 | 3 · Split n, and you can sign | Factor & forge, send | Security, execution |
| 3:00–3:40 | 4 · Swap it without stopping payments | Animation (plan) | Impact |
| 3:40–5:20 | 5 · One switch per system: old, either, new | Old → Transition → New, test each | Execution, originality |
| 5:20–6:00 | 6 · The algorithm is the easy part | – | Impact |
| 6:00–6:40 | 7 · Be ready to change again | – | Originality |
| 6:40–7:00 | Buffer | – | – |

## Script

### 0:00 · Slide 1: The store ships when the bank says paid

> "When you pay online, the store ships because the bank sends a signed message: payment succeeded. Let's pay."

Driver: **Run the payment**. Wait for the Stripe charge and both balances.

> "Real Stripe SDK, real settlement on the Open Bank Project sandbox. Alice paid 1,299 euros; the merchant got it.
> This week, US and UK cyber agencies confirmed that AI labs found weaknesses in cryptography we use today. They didn't say which, and they say there's no immediate threat. So in the next three minutes we'll fake that bank message live, and then show how to change the signature without stopping a single payment."

### 0:50 · Slide 2: The bank signs every confirmation

> "The bank signs each confirmation with a secret key. Anyone can check it with the public key.
> With RSA, the public key contains one huge number, n. Behind it are two secret primes, p and q. Multiplying them is easy. Splitting n back apart is what's supposed to be impossible."

### 1:25 · Slide 3: Split n, and you can sign

> "So: download the public key. Anyone can. Split n into its two primes. That rebuilds the secret key. Watch."

Driver: **Factor & forge**. Read the result line out loud (bits and milliseconds).

> "This is a toy 80-bit key, so it splits live. Same steps as RSA-2048, and nobody has publicly split one of those. But if someone does, this is what happens."

Driver: **Send forged signature**.

> "The store checks the signature. Valid. It ships 1,299 euros of goods.
> **The store ships. The bank moves nothing.**
> There's no payment to charge back. And every merchant trusting that key is exposed at once."

Slow down here. This is the moment the jury remembers.

### 3:00 · Slide 4: Swap it without stopping payments

> "So you replace RSA. But payments can't stop for a weekend. This is the rollout plan, four steps, each reversible: lock the connection with classical and post-quantum key exchange together; re-lock stored keys; sign every message twice, classical and post-quantum; send old RSA-only banks through one gateway.
> This animation is a model. The part we built is next."

### 3:40 · Slide 5: One switch per system

> "No big-bang deploy. One switch, three positions."

Driver, in order, reading the result line each time:
1. **Old** → **Test the old RS256 signature**: accepted.
   > "Old: RSA only. The forgery passes."
2. **Transition** → test: accepted.
   > "Transition: we accept either signature, old or new. Real payments keep working while every system catches up. But the forgery still passes. Transition is a bridge, not a destination."
3. **New** → test: rejected.
   > "New: new signature only. Same forgery, rejected. Payments kept settling the whole time."

> "In this demo the new algorithm is ES256. The switch takes any algorithm, post-quantum included."

### 5:20 · Slide 6: The algorithm is the easy part

> "Swapping the algorithm is one line of code. The work is finding every key and who checks it, publishing old and new keys side by side, and retiring the old one when the data shows nobody uses it."

### 6:00 · Slide 7: Be ready to change again

> "Nobody knows which algorithm falls next. Not even the one we moved to.
> The next break may be a new idea, not a quantum computer.
> That's crypto-agility: rotate the algorithm the way you rotate a key.
> Change the signature, not the payment. Thank you."

Stop talking.

## Rules for speakers

- Never say "RSA is broken", or that any named algorithm is broken. Say: agencies confirm new findings; nobody outside knows which algorithms.
- Never call the Transition position "hybrid". Hybrid means two signatures that must both verify.
- Say "toy key" before the jury asks. Say "this animation is a model" on slide 4.
- The thing we forge is a **payment confirmation**, not a payment instruction.
- Banned words: seal, revolutionary, seamless, leverage, empower, cutting-edge, game-changer, unbreakable, quantum-proof.
- At 5:00 and not past slide 5: skip slide 6.

## Before 15:45

- [ ] `npm run rehearse`: all five services up, bank and Seal Lab reset
- [ ] Switch starts on **Old**; Alice at €2,500
- [ ] Backup video: `bash scripts/record-demo.sh`, saved in `demo/recordings/`
- [ ] Two timed rehearsals, one with the video instead of the live deck
- [ ] Notifications off, browser full screen on :3400

# Pitch deck

A light, fixed 16:9 deck, implemented in HTML with live data and canvas animation.

A static copy of all six slides is in [slides.pdf](slides.pdf) (screenshots of the deck, without the live parts).

| # | Slide | What runs |
| --- | --- | --- |
| 1 | A payment is an instruction | Real Stripe charge → OBP settlement |
| 2 | The seal is math | Animated p × q → n → sign → verify |
| 3 | Factor n, and the seal is yours | Live factor-and-forge, then send to Seal Lab |
| 4 | Change the seal in flight | Four migration lanes, classical + PQC, zero dropped |
| 5 | Attach the change with a flag | Classical → hybrid → enforced, live |
| 6 | The algorithm is the easy part | Key lifecycle, JWKS rotation, deprecation |
| 7 | The answer is agility | Closing |

## Run

From the repo root:

```bash
node demo/slides/server.js   # :3400
```

Open http://localhost:3400. The slides and animations work on their own. The
live parts proxy to the storefront (`/api/store/*`, `STORE_URL`, default :3300)
and Seal Lab (`/api/seal/*`, `SEAL_URL`, default :3200) from the earlier
prototype, which is not in this repo; without them the live buttons return an
error. Spoken script: [docs/pitch/demo-script-7min.md](../../docs/pitch/demo-script-7min.md).

## Controls

`←` / `→` or `Space` navigate. **Run the payment** charges the watch through
Stripe and settles it in OBP. **Factor & forge** runs Pollard's rho in the
browser, then **Send forged seal** posts the forged JWT to Seal Lab.

On slide 5, the three states are a real backend flag: **Classical** accepts only
RS256, **Hybrid** accepts RS256 and ES256, **Enforced** accepts only ES256.
**Test the old RS256 seal** forges a fresh token and shows whether the policy
accepts it. If Alice cannot cover a payment, the deck reseeds the bank first.

## Files

```
demo/slides/
  slides.pdf             static copy of the deck, one page per slide
  server.js              static server + proxy to storefront and Seal Lab
  public/index.html      seven slides
  public/styles.css      the light deck language
  public/app.js          navigation + live actions
  public/animations.js   the seven canvas scenes
  public/bench.js        in-browser Pollard rho + seal forgery
  QA.md                  the answers to have ready
```

# 7-minute demo script – Hackathon

Dec 4, 2026 · @nic

## How to use this script

The demo lasts 7:00 and is split into six blocks: hook, problem, solution, live demo (about half the time), trust and security, close. Each block has a time slot, what to say, what to show and the criteria it covers.

The script is generic: wherever you see **[CONCEPT]**, **[USER]** or **[ACTION]**, replace it with the team's chosen idea. As a reference example I use the idea already proposed in the project: an AI agent that shops under a mandate signed by the user, with risk checks and an authorization log.

Assumptions (to verify Saturday at 09:00, when the organizers announce the final format):

- *Assumption:* the 7 minutes include setup and screen switching, but not the jury's questions.
- *Assumption:* there's a projector with a single shared screen and a visible timer.
- *Assumption:* two people speak (narrator and demo driver).
- *Assumption:* the jury weighs the five criteria equally.

## Timed outline

The live demo takes 3:00 out of 7:00; 15 seconds are left as buffer for surprises.

| Time | Block | What to say | What to show | Example (shopping agent) |
| --- | --- | --- | --- | --- |
| 0:00–0:30 | 1. Hook | A concrete scene in one sentence: [USER] wants to [ACTION] and today risks [HARM]. | Title + a single image or number. | "You give your AI assistant your card to buy train tickets. Who makes sure it doesn't buy anything else?" |
| 0:30–1:15 | 2. Problem | Who suffers, how often, what it costs. One sourced figure. Why current solutions fall short. | 1 slide: pain + figure. | Today an agent uses the user's credentials: the bank can't tell whether the human or the AI is paying, nor within which limits. *Figure to find.* |
| 1:15–2:00 | 3. Solution | [CONCEPT] in one sentence, then its 3 main pieces. Who it's for (user, bank, merchant). | 1 simple diagram: actors and flow. | Signed mandate (limits, merchants, expiry) + risk engine + authorization log, on the Open Bank Project sandbox. |
| 2:00–3:00 | 4a. Demo: happy path | [USER] sets up the control and the action succeeds. Narrate what's happening while doing it. | Live app: setup + successful transaction on the sandbox. | The user signs the mandate "max €80, Trenitalia only, 7 days"; the agent buys a €45 ticket; payment approved. |
| 3:00–4:15 | 4b. Demo: the risky case | The "wow" moment: a suspicious action is stopped or asks for confirmation, proportionately. | Same app: block or confirmation request, with a readable reason. | The agent tries to spend €300 on a new site: blocked; the user gets a notification and confirms or rejects. |
| 4:15–5:00 | 4c. Demo: trace and control | Show who authorised what, and that the user can revoke. | Log / history + revoke button. | Log with the mandate signature, transactions, blocked attempt; mandate revoked in one click, the next payment fails. |
| 5:00–6:15 | 5. Trust and security | How you handle consent, privacy, identity and fraud, and what's real now versus simulated. | 1 slide with 4 lines, one per topic. | Consent = signed mandate; privacy = the agent never sees the card number; identity = agent distinguished from human; fraud = risk score. |
| 6:15–6:45 | 6. Close | Impact in one sentence, a realistic next step, what you built today. | Final slide: name, tagline, team. | "Agents will pay for us: we decide how." |
| 6:45–7:00 | Buffer | No content: used if the demo slows down. | — | — |

Rules for speakers:

- One idea per slide, at most 4 slides besides the demo.
- During the demo, talk about what the user sees, not about the code.
- Always say out loud what's simulated (sandbox, fake data): the jury appreciates this more than discovering it during questions.

## Judging criteria coverage

Every criterion is covered by at least two blocks; "Security and trust" has four because it's the heart of the theme.

| Criterion | Blocks covering it | What the jury must see |
| --- | --- | --- |
| Technical execution | 4a, 4b, 4c | A flow that works from start to finish on a sandbox (OBP or mock), with no slides in place of the product. |
| Relevance (cyber risk + payments + commerce) | 2, 3, 4b | A real security risk tied to a payment in a shopping context. |
| Security and trust (consent, privacy, identity, fraud) | 4a, 4b, 4c, 5 | Explicit consent, minimised data, the acting party is identifiable, checks proportionate to risk. |
| Practical impact and originality | 1, 2, 6 | A problem that really happens and a new or simpler way to solve it. |
| Demo clarity | All, especially 1 and 4 | The idea is clear by minute 2 and the demo tells a story with a single protagonist. |

Likely jury questions to prepare (*assumption*): what's real and what's simulated; how it would work with a real bank (PSD2 / open banking); who's liable if the agent makes a mistake; how you avoid too many false positives; how the system behaves if the agent is compromised.

## Plan B and rehearsals

The live demo is the most fragile part: record it as a backup video before the 15:45 submission.

- [ ] By 14:30: flow 4a–4c working on the sandbox, with fake data preloaded
- [ ] By 15:15: backup demo video (about 3 minutes, no audio) saved locally
- [ ] By 15:30: two full timed rehearsals, one using the video instead of the live demo
- [ ] Logins already done, browser tabs already open, computer notifications off
- [ ] If the OBP sandbox doesn't respond: switch to the local mock without commenting, then mention it in block 5
- [ ] If you overrun at minute 5:30: cut block 5 to 3 lines and go to the close

The final format and submission instructions arrive Saturday at 09:00: adapt timings and plan B if they change.

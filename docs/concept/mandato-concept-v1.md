# Mandate-bound shopping agent: concept v1

Dec 4, 2026 · @nic

## Summary

An AI agent shops and pays on the user's behalf, but only within a **mandate signed** by the user: spending cap, allowed categories, merchants, expiry. Every payment goes through a rules engine that decides whether to proceed on its own, ask the user for confirmation, or block, in proportion to the risk. Every decision ends up in a **readable log** that answers one question: who authorised this payment, and on what basis?

Line for the judges (draft): *"The agent can only spend your money within the limits you signed, and every euro has a receipt saying who authorised it."*

Working name: **Mandato** (Italian for "mandate"; placeholder, to be chosen with the team).

## Problem

AI agents are starting to shop online on people's behalf, but today's payments are designed for a human clicking "Pay". With an agent in the middle, three gaps open up:

- **Control**: the user either hands the agent the whole card (unlimited risk) or has to approve every single purchase (the agent becomes pointless).
- **Intent**: the bank can't tell whether a payment really reflects what the user wanted, or whether the agent made a mistake, was manipulated (prompt injection from a website) or was compromised.
- **Accountability**: after the fact, nobody can reconstruct who authorised what: the user, the agent or an attacker. Disputes and refunds become one person's word against another's.

The project answers three of the brief's questions: how an agent can pay while the user stays in control, how to keep verification proportionate to risk, and how to create a clear record of who authorised a transaction.

*Assumption to validate*: we have no data on how many users already delegate purchases to agents. For the pitch, one concrete example is enough (weekly groceries, subscription top-ups, household supplies).

## User flow

The user signs the mandate once, then only steps in when the risk calls for it. Demo example: Giulia delegates household shopping to the agent.

1. **Signing the mandate.** In an app, Giulia chooses: max €150 per week, max €60 per purchase, categories "groceries" and "household", verified merchants only, 30-day expiry. She confirms with a second factor (the sandbox OTP). The mandate becomes a signed document with an ID.
2. **Natural-language request.** "Reorder detergent and coffee, same as last time."
3. **The agent builds the cart** on a fake (mock) shop and produces a *payment intent*: merchant, amount, category, items, mandate ID, the user's original sentence.
4. **Mandate and risk check.** The rules engine compares the intent with the mandate and computes a risk score (see the section on checks).
5. **Proportionate outcome.**
   - Low risk: the payment goes through on its own and Giulia gets a notification.
   - Medium risk: Giulia gets a confirmation request with a readable summary ("The agent wants to pay €48 to ShopX for coffee and detergent") and approves with an OTP.
   - Out of mandate or high risk: the payment is blocked and the agent explains why.
6. **Payment** via a transaction request on the OBP sandbox (or on the mock).
7. **Log.** Every step is written to the log: who asked, which mandate covered it, which rule decided, who confirmed. Giulia views it as a timeline and can revoke the mandate with one tap.

*Assumption*: amounts, categories and the "Giulia" persona are examples. The interface can be a simple web app or a chat; to be decided based on the team's skills.

## Architecture

The agent never touches the account directly: it can only propose a payment intent, and only the rules engine can turn it into a transaction request.

[embedded content: architecture · 6 components]

| Component | What it does | Real or mock |
| --- | --- | --- |
| User app | signs and revokes the mandate, OTP confirmations, log timeline | real (simple web app) |
| AI agent | understands the request, picks products, produces the payment intent | real (LLM with tools) |
| Mock shop | fake catalog with a "malicious" merchant for the prompt-injection demo | mock |
| Rules engine | verifies the mandate's signature and limits, computes risk, decides the outcome | real, the core of the project |
| Authorization log | writes every event append-only, with chained hashes to make it verifiable | real (even a simple database) |
| Payments | creates the transaction request on the test account | OBP sandbox, with a fallback mock |

**On the Open Bank Project sandbox** (to be verified on the day): OBP offers *transaction requests* with a threshold above which a *challenge* (extra authentication) kicks in, *consents* with a challenge-based confirmation flow, and fields for payee limits (*counterparty limits*) and variable recurring payment consents (VRP). The mandate could therefore map onto an OBP consent with limits, instead of our own JWT. Source: [OBP sandbox glossary](https://apiexplorersandbox.openbankproject.com/glossary); I haven't tested the endpoint and limit details.

## Proportionate risk checks

First the mandate is verified (hard rules, yes or no), then risk is computed (a score), and the score decides how much friction to add.

**Hard mandate rules** (if one fails, block):

- amount below the per-purchase cap and below the remaining weekly budget;
- category and merchant allowed;
- mandate valid, not expired, not revoked;
- mandate signature valid (the agent cannot modify it).

**Risk signals** (add up points):

| Signal | Example | Weight (assumption) |
| --- | --- | --- |
| Never-used merchant | first purchase on a new site | medium |
| Unusual amount | 3 times the average of recent spending | medium |
| Velocity | 4 purchases in 10 minutes | high |
| Inconsistent intent | the user asked for coffee, the cart contains a gift card | high |
| Possible prompt injection | the shop page contains instructions for the agent | high |
| IBAN or payee changed | same merchant, different account | high |

**Outcome**:

| Level | Action | Who authorises |
| --- | --- | --- |
| Low | pay and notify | the mandate |
| Medium | ask for confirmation with readable summary + OTP | the user |
| High or out of mandate | block and explain | nobody |

The consistency check between request and cart can use a second AI model that never sees the shop page, so a malicious site can't influence it. *Assumption*: weights are set by hand for the demo; no trained fraud model is needed.

## 7-minute demo: script

Three purchases, three different outcomes: in a few minutes the audience sees the whole proportionate logic.

| Minute | What's shown | Message |
| --- | --- | --- |
| 0:00–1:00 | The problem: an agent holding the card | either unlimited risk or no usefulness |
| 1:00–2:00 | Giulia signs the mandate with OTP | the user sets the boundaries once |
| 2:00–3:00 | Purchase 1: coffee and detergent, €18, known merchant | low risk, pays on its own, notification |
| 3:00–4:00 | Purchase 2: €55 at a new merchant | medium risk, Giulia confirms from her phone |
| 4:00–5:00 | Purchase 3: the shop contains a hidden instruction and the agent tries to buy a €200 gift card | blocked: out of mandate and inconsistent intent |
| 5:00–6:00 | The log: timeline of the three payments, who authorised each, mandate revocation | every euro has a receipt |
| 6:00–7:00 | Architecture in one slide and judging criteria | what's real (OBP sandbox) and what's mock |

*Demo risk*: if the OBP sandbox is slow or down, the mock must be able to replace it with a switch. Worth recording a backup video by 15:30.

## Mapping to the judging criteria

The project covers all five criteria; the weakest point is technical execution, because it depends on the sandbox.

| Criterion | How we cover it | Risk |
| --- | --- | --- |
| Technical execution | working end-to-end flow: mandate, agent, rules, payment on OBP sandbox, log | unstable sandbox: fallback mock |
| Relevance (cyber, payments, commerce) | agent that shops (commerce), pays via open banking (payments), resists prompt injection (cyber) | low |
| Security and trust | explicit and revocable consent, signed mandate, OTP only when needed, verifiable log, no real data | explaining the signature well without getting lost in technicalities |
| Impact and originality | bounded delegation is a new and concrete problem; the blocked prompt-injection attack is the memorable moment | other teams might pick the same brief question |
| Demo clarity | three purchases, three outcomes, one timeline | too many screens: keep three at most |

## Assumptions and open questions

These choices change the project's scope and must be decided before Saturday.

- [ ] The team: how many people and with which skills (backend, frontend, AI, security)? This determines how much of the OBP sandbox we actually use.
- [ ] Real OBP sandbox or mock only? Proposal: real payment on the sandbox, everything else (shop, scoring) mocked.
- [ ] Interface: web app or chat (e.g. Telegram)? Chat makes the demo feel more natural; the web app shows the log better.
- [ ] Which AI model for the agent, and do we need a second model for the consistency check?
- [ ] Mandate as a signed JWT or as an OBP consent? JWT is simpler; the OBP consent is more "banking-grade" but needs verifying in the sandbox.
- [ ] Do we want to add "distinguish human from agent" (the payment declares whether an agent initiated it)? It's cheap and touches another brief question.
- [ ] Product name.

All amounts, risk weights and the demo persona are my own assumptions, not taken from the brief.

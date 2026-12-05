# stripe-hackaton-2026

Hackathon project: **Mandato**, an AI shopping agent that can only spend inside a mandate the user signed, with risk-proportionate checks and an auditable record of who authorised every payment. Built on the Open Bank Project sandbox.

## Docs

| Doc | What's in it |
|-----|--------------|
| [Challenge brief](docs/brief/challenge-brief.md) | Theme, guiding questions, rules, judging criteria, agenda |
| [Concept v1](docs/concept/mandato-concept-v1.md) | Problem, user flow, architecture, risk rules, open questions |
| [Alternative ideas: PQC & cyber](docs/concept/obp-post-quantum-cyber-hackathon-ideas.md) | Idea pool on OBP: post-quantum signing, agentic AI, DORA (not chosen) |
| [OBP sandbox guide](docs/guides/obp-sandbox-guide.md) | Account, API key, Direct Login, test payments |
| [7-minute demo script](docs/pitch/demo-script-7min.md) | Timed pitch outline and plan B |

## Layout

```
docs/     brief, concept, guides, pitch
src/      application code
scripts/  helper scripts (OBP smoke tests, seeding)
data/     fake test data only
demo/     slides, recordings, screenshots
notes/    team notes and decisions
context/  raw reference material
```

## Setup

```bash
cp .env.example .env   # fill in sandbox-only credentials, see the OBP guide
```

Only test environments and fake data. Never commit `.env`.

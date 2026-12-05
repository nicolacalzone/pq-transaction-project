---
name: backend-best-practices
description: Backend coding standard for this repo (TypeScript, Node, Express 5). Use whenever writing, refactoring or reviewing backend code in backend/ - new routes, services, payment clients, rules engine, authorization log, agent tools - or when asked to "clean up", "review", "refactor" or "check for anti-patterns" in server code. Enforces design patterns, modular layout, an easy-to-call and easy-to-test API, an anti-pattern check, and comment-free code.
---

# Backend best practices

Apply these rules to every backend file you create or change. When reviewing, report violations with `file:line` and fix them unless told otherwise.

## Workflow

1. **Read before writing.** Open the module you are touching and its neighbours. Reuse existing types, errors and helpers (`PaymentsClient`, `PaymentsError`, `config`) instead of adding parallel ones.
2. **Place the code in the right layer** (see Architecture).
3. **Write it** following Design and API rules.
4. **Run the anti-pattern checklist** on everything you changed.
5. **Strip comments** from every file you touched (see No comments).
6. **Verify:** `npm run typecheck` must pass. Run the build or a quick request against the endpoint if you changed behaviour.

## Architecture

One direction of dependency: `http -> service -> port <- adapter`. Inner layers never import outer ones.

| Layer | Responsibility | Must not |
|---|---|---|
| `http` (routes, controllers) | Parse and validate input, call one service function, map the result to a status code and JSON | Contain business rules, talk to SQLite or OBP directly |
| `service` (domain logic) | Business rules: mandate checks, risk scoring, decisions | Know about `req`, `res`, Express or HTTP status codes |
| `port` (interfaces) | Contracts such as `PaymentsClient`, `AuthzLog`, `Clock` | Contain implementation |
| `adapter` (obp, mock, sqlite) | Implement a port against one external system | Leak vendor shapes past the port; always return normalized types |

Module layout per feature:

```
src/<feature>/
  types.ts        domain types and port interfaces
  <feature>.ts    service: pure logic, dependencies passed in
  <adapter>.ts    one file per implementation (obp.ts, mock.ts, sqlite.ts)
  routes.ts       Express router for this feature
  index.ts        public surface: re-exports and the factory
```

- Import a feature only through its `index.ts`. Never reach into another feature's internals.
- One composition root (`src/index.ts` or `src/app.ts`) builds concrete adapters from `config` and wires them in. No other file reads `process.env`.
- Keep files under ~300 lines and functions under ~40. Split by responsibility when they grow.

## Design patterns to prefer

| Pattern | Use it for | Shape in this codebase |
|---|---|---|
| Ports and adapters | Swappable external systems (OBP vs mock bank, RS256 vs ML-DSA) | `interface PaymentsClient` + `createObpClient` / `createMockClient` |
| Factory function | Building a dependency from config | `createX(deps): X` returning a plain object; avoid `new` plus mutable class state |
| Dependency injection by parameter | Testability | Services take `{ payments, log, clock, ids }` as an argument instead of importing singletons |
| Strategy | Interchangeable algorithms (risk rules, signing algorithms) | `type RiskRule = (intent, mandate) => RiskSignal`; engine runs an array of rules |
| Chain / pipeline | Ordered checks that can short-circuit | Mandate validation as a list of steps, each returning ok or a typed rejection |
| Repository | Persistence behind a domain-shaped interface | `MandateRepo.get(id)`, `LogRepo.append(event)`; SQL stays inside the adapter |
| Discriminated union result | Expected outcomes that are not exceptions | `type Decision = { kind: 'approve' } \| { kind: 'confirm'; reason } \| { kind: 'block'; reason }` |
| Value object | Money, IDs, amounts | Validate once at the boundary, then pass a typed value; never re-parse strings deep inside |

Do not add a pattern without a second implementation or a test that needs it. A plain function beats an abstract class with one subclass.

## API design: easy to call

- REST resources, plural nouns, nesting only for ownership: `GET /api/accounts/:bankId/:accountId/payments`.
- Verbs only for actions that are not CRUD: `POST /api/payments/:id/challenge`.
- Accept and return JSON with the same normalized shapes as `backend/src/payments/types.ts`. Keep `frontend/src/types.ts` in sync in the same change.
- One error shape everywhere, produced by one error middleware: `{ "error": { "code": "INVALID_INPUT", "message": "human-readable, says how to fix it" } }`.
- Status codes: 200 read, 201 created, 400 invalid input, 401/403 auth, 404 missing, 409 conflict or state violation, 422 rule rejection, 502 upstream (OBP) failure. Never 200 with an error body.
- Validate every input at the boundary with a small typed parser (`parseAmount(body.amount): Amount`). Downstream code receives typed values only.
- Idempotency for anything that moves money: accept an `idempotencyKey`, store it, return the original result on replay.
- Money is a decimal string plus ISO currency, never a JS float.

## Testability

- Export `createApp(deps)` that returns the Express app without calling `listen`. `src/index.ts` builds real deps and listens. Tests build fakes and call the app with `supertest` or `fetch`.
- Inject non-determinism: `clock.now()`, `ids.next()`, random, crypto keys. No `Date.now()` or `crypto.randomUUID()` inside services.
- Services are pure where possible: input in, decision out. Side effects (pay, append log, notify) happen in the caller after the decision.
- Fakes over mocks: an in-memory implementation of the port, reused across tests and as the demo fallback.
- Every exported service function should be callable in a test with three lines of setup.

## Anti-pattern checklist

Check each changed file. Any hit is a defect to fix.

**Structure**
- [ ] God file or god function doing parsing, rules, persistence and response in one place
- [ ] Business logic inside a route handler
- [ ] Route or service importing an adapter directly (`./obp.js`) instead of the port
- [ ] `process.env` read outside `config.ts`
- [ ] Circular imports between features
- [ ] Module-level mutable state shared across requests (except the composed singletons from the composition root)

**Errors**
- [ ] Swallowed errors: empty `catch`, `catch` that only logs and continues where failure matters
- [ ] Throwing strings or plain objects instead of a typed error class with `status` and `code`
- [ ] Exceptions used for expected outcomes (rule rejected, OTP needed) instead of a result union
- [ ] Leaking stack traces, SQL or upstream response bodies to the client
- [ ] Unhandled promise: missing `await`, floating `.then()` without error path

**Types and data**
- [ ] `any`, non-null `!` assertions, or `as` casts to silence the compiler
- [ ] Stringly-typed status or kind where a union type belongs
- [ ] Floats for money
- [ ] Primitive obsession: passing `(bankId, accountId, amount, currency)` instead of `AccountRef` and `Money`
- [ ] Vendor (OBP) field names leaking past the adapter

**Security (fintech-specific)**
- [ ] Unvalidated input reaching SQL, URLs or shell; string-concatenated SQL instead of parameters
- [ ] Credentials, tokens or Direct Login logic anywhere near frontend code
- [ ] Secrets or full tokens in logs
- [ ] The agent able to create a payment without passing through the rules engine
- [ ] Authorization log rows updated or deleted (it is append-only)
- [ ] Missing body size limit or missing upper bounds on amounts and string lengths

**Code smells**
- [ ] Duplicated logic across obp and mock instead of shared helpers
- [ ] Magic numbers and strings (risk weights, limits, timeouts) inline instead of named config
- [ ] Boolean flag parameters that switch behaviour (`pay(x, true)`); split into two functions or pass an options object
- [ ] Dead code, unused exports, commented-out code
- [ ] Premature abstraction: interfaces, generics or classes with a single use and no test need
- [ ] Deep nesting; prefer guard clauses and early returns

## No comments

Code ships with **zero comments**. Names, types and small functions carry the meaning.

- Remove every `//`, `/* */` and `/** */` comment in files you create or touch, including JSDoc on types, section banners (`// ---- routes ----`) and commented-out code.
- Before deleting a comment, move its information into the code:
  - Explains *what* a block does: extract a function whose name says it (`issueAuthorizationIfCompleted`).
  - Explains a value: name a constant (`const SANDBOX_OTP_MAX_ATTEMPTS = 3`).
  - Explains a field's unit or sign: encode it in the type or name (`signedAmount`, `balance: Money | null` with a named type `UnreadableBalance` if needed).
  - Explains *why* (a sandbox quirk, a security reason): put it in the error message, a well-named constant, or `notes/decisions.md` / `docs/guides/obp-sandbox-guide.md`.
- Allowed, because they are tool directives rather than comments: shebang lines, `// @ts-expect-error <reason>`, `/// <reference ... />`, and lint disable directives. Use them only when unavoidable.
- When asked to strip comments from existing code, change nothing else in the same pass, then run `npm run typecheck`.

## Done means

- Typecheck passes.
- No item from the anti-pattern checklist in the changed code.
- No comments in the changed files.
- New behaviour reachable through a route that follows the API rules, and its service callable in isolation with injected fakes.

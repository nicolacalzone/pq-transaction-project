# Open Bank Project (OBP) sandbox guide

Dec 4, 2026 · @nic

Step-by-step guide to setting up access to the public Open Bank Project sandbox ahead of the hackathon: account, API key, token, account listing and a test transaction. All values are test values: no real data, no production credentials.

**Legend:** ✅ verified today on the sandbox or the official portal · ⚠️ from the documentation, to be confirmed with your own token · 👤 step you (or each team member) must do in person.

## 0. Useful addresses

| What | URL |
| --- | --- |
| API host (base for calls) | `https://apisandbox.openbankproject.com` ✅ |
| Developer portal (sign-up, API key, docs) | https://apisandbox-portal.openbankproject.com |
| API Explorer (try endpoints from the browser) | https://apiexplorer-ii-sandbox.openbankproject.com |
| API Manager (consumers, roles) | https://apimanagersandbox.openbankproject.com |
| Current API version | `v6.0.0` (earlier versions, e.g. `v5.1.0`, remain available) |

General rules: no trailing slash in URLs (gives 404), header `Content-Type: application/json`, JSON in UTF-8.

## 1. Create the portal account 👤

1. Go to https://apisandbox-portal.openbankproject.com/register
2. Fill in first name, last name, email, username and password (phone is optional).
3. Use a password **created just for the sandbox**, never one you use elsewhere: with Direct Login it will end up in environment variables and scripts.
4. Log in at https://apisandbox-portal.openbankproject.com/login

Each team member can have their own account; for the demo one "payer" user is enough, but two users make the scenario more credible (e.g. an AI agent paying a merchant).

## 2. Get the API key (consumer key) 👤

1. While logged in, open **Get API Key**: https://apisandbox-portal.openbankproject.com/consumers/register
2. Fill in: App Name (e.g. `striple-hackathon`), App Type, Description, Developer Email, Redirect URL (only needed for OAuth2; for Direct Login a dummy value like `http://localhost:3000/callback` is fine).
3. Submit: you receive a `consumer_key` and `consumer_secret`.
4. Note from the portal: depending on configuration, the consumer **may require administrator approval** before it works. So do this a few days before Saturday.
5. You can review your apps under "My Consumers" on the portal.

Save everything in a local `.env` file (and add `.env` to `.gitignore`):

```bash
OBP_HOST=https://apisandbox.openbankproject.com
OBP_USERNAME=your_sandbox_username
OBP_PASSWORD=your_sandbox_password
OBP_CONSUMER_KEY=your_consumer_key
```

## 3. Get the token (Direct Login) ⚠️

Direct Login is the method designed for hackathons and testing: you exchange username, password and consumer key for a token in a single call.

```bash
set -a; source .env; set +a

curl -s -X POST "$OBP_HOST/my/logins/direct" \
  -H 'Content-Type: application/json' \
  -H "DirectLogin: username=\"$OBP_USERNAME\",password=\"$OBP_PASSWORD\",consumer_key=\"$OBP_CONSUMER_KEY\""
```

Expected response:

```json
{ "token": "eyJhbGciOiJIUzI1NiJ9..." }
```

Save it in a variable:

```bash
export OBP_TOKEN=$(curl -s -X POST "$OBP_HOST/my/logins/direct" \
  -H 'Content-Type: application/json' \
  -H "DirectLogin: username=\"$OBP_USERNAME\",password=\"$OBP_PASSWORD\",consumer_key=\"$OBP_CONSUMER_KEY\"" \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')
```

In all subsequent calls use the header `DirectLogin: token=$OBP_TOKEN` (alternatively `Authorization: DirectLogin token=...`). The token is long-lived; when it expires, request a new one. Never use Direct Login in code that runs in the browser: the password would be exposed. Call it from the backend.

## 4. List banks and accounts

**Banks (public, no token) ✅**: verified today, returns the list of test banks (e.g. `test-bank`, `obp-bankx-m`, `obp-banky-m`, `rbs`, `nordea`):

```bash
curl -s "$OBP_HOST/obp/v6.0.0/banks" -H 'Content-Type: application/json'
```

**Your accounts, across all banks ⚠️**

```bash
curl -s "$OBP_HOST/obp/v5.1.0/my/accounts" \
  -H 'Content-Type: application/json' \
  -H "DirectLogin: token=$OBP_TOKEN"
```

**Accounts at a specific bank ⚠️**

```bash
curl -s "$OBP_HOST/obp/v6.0.0/banks/BANK_ID/accounts" \
  -H 'Content-Type: application/json' \
  -H "DirectLogin: token=$OBP_TOKEN"
```

**Account details, balance and transactions ⚠️** (the `owner` view is the account holder's)

```bash
curl -s "$OBP_HOST/obp/v6.0.0/banks/BANK_ID/accounts/ACCOUNT_ID/owner/account" -H "DirectLogin: token=$OBP_TOKEN"
curl -s "$OBP_HOST/obp/v5.1.0/banks/BANK_ID/accounts/ACCOUNT_ID/views/owner/balances" -H "DirectLogin: token=$OBP_TOKEN"
curl -s "$OBP_HOST/obp/v6.0.0/banks/BANK_ID/accounts/ACCOUNT_ID/owner/transactions" -H "DirectLogin: token=$OBP_TOKEN"
```

### 4b. If you don't have any accounts yet ⚠️

A newly registered user may have zero accounts. The **Create Account** endpoint documentation says a user can create an account for themselves (without specifying `user_id`), with an initial balance that **must be zero**:

```bash
curl -s -X PUT "$OBP_HOST/obp/v5.0.0/banks/test-bank/accounts/striple-payer-01" \
  -H 'Content-Type: application/json' \
  -H "DirectLogin: token=$OBP_TOKEN" \
  -d '{
    "label": "Demo payer account",
    "product_code": "1234BW",
    "balance": { "currency": "EUR", "amount": "0" },
    "branch_id": "",
    "account_routings": []
  }'
```

Watch out, two open points:

- The endpoint page also lists the `CanCreateAccount` role. If you get a missing-role error (OBP-20006), you can request the role from the API Manager or via `POST /obp/v3.0.0/entitlement-requests` with body `{"bank_id":"test-bank","role_name":"CanCreateAccount"}`; approval depends on the sandbox administrators.
- A new account starts at €0, so a payment may fail for insufficient funds. Ask the organizers, before Saturday, whether they provide pre-funded test users or accounts (this is often the case at OBP hackathons).

## 5. Make a test transaction (SANDBOX\_TAN) ⚠️

Payments in OBP are made with **Transaction Requests**. `SANDBOX_TAN` is the type designed for transfers between accounts in the same sandbox.

**5.1 Check the payment types available for the account**

```bash
curl -s "$OBP_HOST/obp/v6.0.0/banks/BANK_ID/accounts/ACCOUNT_ID/owner/transaction-request-types" \
  -H "DirectLogin: token=$OBP_TOKEN"
```

**5.2 Create the payment request**

```bash
curl -s -X POST "$OBP_HOST/obp/v6.0.0/banks/BANK_ID/accounts/ACCOUNT_ID/owner/transaction-request-types/SANDBOX_TAN/transaction-requests" \
  -H 'Content-Type: application/json' \
  -H "DirectLogin: token=$OBP_TOKEN" \
  -d '{
    "to": { "bank_id": "PAYEE_BANK_ID", "account_id": "PAYEE_ACCOUNT_ID" },
    "value": { "currency": "EUR", "amount": "10.00" },
    "description": "Hackathon test payment"
  }'
```

The amount must be greater than zero (otherwise OBP-40008). If your deployment doesn't accept `v6.0.0` for this type, the same call is also documented on `v2.1.0`.

**5.3 Read the status in the response**

- `"status": "COMPLETED"`: payment executed, the ids are in `transaction_ids`.
- `"status": "INITIATED"` with a `challenge` object: a confirmation (OTP-style) is required, usually above an amount threshold.

**5.4 Answer the challenge (only if INITIATED)**

```bash
curl -s -X POST "$OBP_HOST/obp/v4.0.0/banks/BANK_ID/accounts/ACCOUNT_ID/owner/transaction-request-types/SANDBOX_TAN/transaction-requests/TRANSACTION_REQUEST_ID/challenge" \
  -H 'Content-Type: application/json' \
  -H "DirectLogin: token=$OBP_TOKEN" \
  -d '{ "id": "CHALLENGE_ID", "answer": "123" }'
```

In the sandbox, the documentation says any string convertible to a positive integer is accepted, and that with a dummy OTP the answer must be `123`. You have 3 attempts. This step is perfect to show in the demo as a "proportionate check": below the threshold it goes through, above it human confirmation is required.

**5.5 Verify**

```bash
curl -s "$OBP_HOST/obp/v6.0.0/banks/BANK_ID/accounts/ACCOUNT_ID/owner/transaction-requests" -H "DirectLogin: token=$OBP_TOKEN"
curl -s "$OBP_HOST/obp/v6.0.0/banks/BANK_ID/accounts/ACCOUNT_ID/owner/transactions" -H "DirectLogin: token=$OBP_TOKEN"
```

Possible statuses: `INITIATED`, `NEXT_CHALLENGE_PENDING` (multiple signers), `COMPLETED`, `FAILED`.

## 6. What you must do in person 👤

- [ ] Register an account on the portal (one per team member, or at least one payer and one payee).
- [ ] Create the consumer and save the consumer key in `.env`; check that it isn't stuck "pending approval".
- [ ] Try the Direct Login call and `my/accounts` with your token.
- [ ] If you have no accounts: try account creation (4b) and, on a role error, ask the organizers for the role or for funded accounts.
- [ ] Make an end-to-end test payment before Saturday.

I neither used nor asked for credentials: all the authenticated calls above must be run by you.

## 7. Common errors

| Symptom | Likely cause |
| --- | --- |
| 404 on a correct URL | Trailing slash in the URL, or wrong API version |
| OBP-10001 Incorrect json format | Malformed JSON body or missing Content-Type header |
| OBP-20001 / user not logged in | Token missing, expired or header misspelled |
| Invalid consumer | Consumer not yet approved, or consumer key copied incorrectly |
| OBP-20006 missing role | A role is required (e.g. `CanCreateAccount`) and must be requested |
| OBP-40008 | Zero or negative amount |
| 429 Too Many Requests | Rate limit: wait and retry |

Every OBP-xxxxx code can be looked up in the API Explorer Glossary.

## 8. Plan B: mock

The rules allow a mock in place of the sandbox. Write the code behind a small client (`listAccounts`, `createPayment`, `answerChallenge`) with two implementations, real OBP and an in-memory mock returning the same JSON responses. That way, if on Saturday the sandbox is slow or a consumer isn't approved, the 7-minute demo doesn't stop.

## Sources

- OBP portal, Getting Started: https://apisandbox-portal.openbankproject.com/developers/getting-started
- Consumer Creation: https://apisandbox-portal.openbankproject.com/developers/consumer-creation
- Direct Login: https://apisandbox-portal.openbankproject.com/developers/direct-login
- Access to Accounts: https://apisandbox-portal.openbankproject.com/developers/access-to-accounts
- Transaction Requests: https://apisandbox-portal.openbankproject.com/developers/transaction-requests
- Resource docs for SANDBOX\_TAN and challenge: https://apisandbox.openbankproject.com/obp/v5.1.0/resource-docs/v5.1.0/obp?functions=createTransactionRequestSandboxTan,answerTransactionRequestChallenge
- Create Account code (v5.0.0): https://github.com/OpenBankProject/OBP-API
- OBP wiki, Transaction Requests: https://github.com/OpenBankProject/OBP-API/wiki/Transaction-Requests

// Local OBP-compatible sandbox.
//
// Implements the subset of the Open Bank Project API used by the hackathon
// demos: DirectLogin, banks, accounts, transactions, transaction requests
// (with a risk-based OTP challenge), account-access consents and VRP
// consents. Paths and payload shapes follow OBP v6.0.0 so the same client
// code can point at the cloud sandbox by changing OBP_BASE_URL.
//
// Beyond OBP it exposes /local/audit and /local/state for the demo UI.

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { SandboxStore } from './store.js';

const configuration = {
  port: Number(process.env.SANDBOX_PORT ?? 4010),
  dataFile: process.env.SANDBOX_DATA_FILE ?? './data/sandbox.json',
  password: process.env.SANDBOX_PASSWORD ?? 'etri-sandbox-123',
  jwtSecret: process.env.SANDBOX_JWT_SECRET ?? 'change-me',
  scaThreshold: Number(process.env.SANDBOX_SCA_THRESHOLD ?? 50),
  otp: process.env.SANDBOX_OTP ?? '123456',
};

const store = new SandboxStore({
  dataFile: configuration.dataFile,
  password: configuration.password,
});

// --- token helpers ---------------------------------------------------------

function encodeToken(username) {
  const payload = { sub: username, exp: Date.now() + 24 * 60 * 60 * 1000 };
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

function decodeToken(token) {
  try {
    const payload = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return store.findUser(payload.sub) ?? null;
  } catch {
    return null;
  }
}

function signConsent(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', configuration.jwtSecret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verifyConsent(token) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = createHmac('sha256', configuration.jwtSecret)
    .update(`${header}.${body}`)
    .digest('base64url');
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function readDirectLoginHeader(request) {
  const authorization = request.headers.authorization ?? '';
  const directLogin = request.headers.directlogin ?? '';
  const source = authorization.toLowerCase().startsWith('directlogin')
    ? authorization.slice('directlogin'.length)
    : directLogin;
  const fields = {};
  for (const match of source.matchAll(/(\w+)="([^"]*)"/g)) {
    fields[match[1]] = match[2];
  }
  return fields;
}

function readToken(request) {
  const authorization = request.headers.authorization ?? '';
  if (authorization.toLowerCase().startsWith('directlogin token=')) {
    return authorization.slice('directlogin token='.length).trim();
  }
  const directLogin = request.headers.directlogin ?? '';
  if (directLogin.toLowerCase().startsWith('token=')) {
    return directLogin.slice('token='.length).trim();
  }
  return null;
}

// --- HTTP helpers ----------------------------------------------------------

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, DirectLogin, Consent-JWT',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  });
  response.end(body);
}

function sendError(response, status, code, message) {
  sendJson(response, status, { code, message });
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

function accountResponse(account) {
  return {
    id: account.account_id,
    label: account.label,
    number: account.number,
    owners: account.owners,
    type: account.type,
    balance: account.balance,
    views_available: account.views.map((viewId) => ({ id: viewId, is_public: viewId === 'public' })),
    account_routings: [
      { scheme: 'IBAN', address: account.iban },
      { scheme: 'AccountId', address: account.account_id },
    ],
  };
}

// --- route handlers --------------------------------------------------------

function handleDirectLogin(request, response) {
  const fields = readDirectLoginHeader(request);
  const user = store.findUser(fields.username);
  if (!user || user.password !== fields.password) {
    return sendError(response, 401, 401, 'OBP-20004: Invalid login credentials. Check username/password.');
  }
  store.appendAudit({
    actor: user.username,
    actor_type: user.kind,
    on_behalf_of: null,
    action: 'LOGIN',
    consent_reference_id: null,
    details: { consumer_key: fields.consumer_key ?? null },
  });
  sendJson(response, 200, { token: encodeToken(user.username) });
}

function handleCurrentUser(request, response, context) {
  const user = context.user;
  sendJson(response, 200, {
    user_id: user.user_id,
    email: user.email,
    provider_id: user.username,
    provider: 'local-sandbox',
    username: user.username,
    entitlements: { list: [{ role_name: 'CanCreateAnyTransactionRequest', bank_id: null }] },
    views: { list: [] },
    ...(context.consent ? { on_behalf_of: { user_id: user.user_id, username: user.username } } : {}),
  });
}

function handleListBanks(request, response) {
  sendJson(response, 200, {
    banks: store.state.banks.map((bank) => ({
      bank_id: bank.bank_id,
      bank_code: bank.short_name,
      full_name: bank.full_name,
      logo: bank.logo,
      website: bank.website,
      bank_routings: [{ scheme: 'OBP', address: bank.bank_id }],
      attributes: [],
    })),
  });
}

function handleListMyAccounts(request, response, context, bankId) {
  const accounts = store
    .accountsForUser(context.actingUsername)
    .filter((account) => account.bank_id === bankId);
  sendJson(response, 200, { accounts: accounts.map(accountResponse) });
}

function handleGetAccount(request, response, context, bankId, accountId) {
  const account = store.findAccount(bankId, accountId);
  if (!account || !account.owners.includes(context.actingUsername)) {
    return sendError(response, 404, 404, 'OBP-30001: Bank or account not found.');
  }
  sendJson(response, 200, accountResponse(account));
}

function handleListTransactions(request, response, context, bankId, accountId, viewId) {
  const account = store.findAccount(bankId, accountId);
  if (!account || !account.views.includes(viewId)) {
    return sendError(response, 404, 404, 'OBP-30001: Bank, account or view not found.');
  }
  const transactions = store.transactionsFor(bankId, accountId).map((transaction) => ({
    id: transaction.transaction_id,
    this_account: { id: accountId, bank_id: bankId },
    counterparty: transaction.counterparty,
    details: transaction.details,
  }));
  sendJson(response, 200, { transactions });
}

function handleTransactionRequestTypes(request, response, context, bankId, accountId, viewId) {
  const account = store.findAccount(bankId, accountId);
  if (!account || !account.views.includes(viewId)) {
    return sendError(response, 404, 404, 'OBP-30001: Bank, account or view not found.');
  }
  sendJson(response, 200, {
    transaction_request_types: [
      { transaction_request_type: 'ACCOUNT', supported_charge_policies: ['SHARED', 'DEBTOR'] },
      { transaction_request_type: 'ACCOUNT_OTP', supported_charge_policies: ['SHARED', 'DEBTOR'] },
      { transaction_request_type: 'SANDBOX_TAN', supported_charge_policies: ['SHARED', 'DEBTOR'] },
    ],
  });
}

function requiresChallenge(type, amount) {
  return type.endsWith('_OTP') || amount >= configuration.scaThreshold;
}

function createChallenge() {
  return {
    id: `challenge-${randomUUID()}`,
    challenge_type: 'OBP_TRANSACTION_REQUEST_CHALLENGE',
    allowed_attempts: 3,
    remaining_attempts: 3,
  };
}

async function handleCreateTransactionRequest(
  request,
  response,
  context,
  bankId,
  accountId,
  viewId,
  type,
) {
  const account = store.findAccount(bankId, accountId);
  if (!account || !account.views.includes(viewId)) {
    return sendError(response, 404, 404, 'OBP-30001: Bank, account or view not found.');
  }

  const body = await readBody(request);
  const amount = Number(body?.value?.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return sendError(response, 400, 400, 'OBP-10001: Incorrect json format: value.amount is required.');
  }

  const payerUsername = context.actingUsername;
  if (!account.owners.includes(payerUsername)) {
    return sendError(response, 403, 403, 'OBP-20006: User is not the owner of this account.');
  }

  // Consent-scoped payments: enforce account scope and VRP limits.
  if (context.consent) {
    const scope = context.consent.account_access ?? [];
    const covered = scope.some(
      (entry) =>
        entry.account_routing?.address === accountId && (entry.view_id ?? 'owner') === viewId,
    );
    if (!covered) {
      return sendError(response, 403, 403, 'OBP-35000: Consent does not cover this account or view.');
    }
    const limitError = checkConsentLimits(context.consent, amount);
    if (limitError) return sendError(response, 403, 403, limitError);
  }

  const transactionRequest = {
    id: `txn-req-${randomUUID()}`,
    type,
    bank_id: bankId,
    account_id: accountId,
    view_id: viewId,
    body,
    status: 'INITIATED',
    challenge: null,
    created_by: payerUsername,
    consent_reference_id: context.consent?.jti ?? null,
    actor: context.actor,
    actor_type: context.actorType,
    on_behalf_of: context.onBehalfOf,
    created_at: new Date().toISOString(),
  };

  if (requiresChallenge(type, amount)) {
    transactionRequest.challenge = createChallenge();
  }

  store.state.transaction_requests.push(transactionRequest);
  store.appendAudit({
    actor: context.actor,
    actor_type: context.actorType,
    on_behalf_of: context.onBehalfOf,
    action: 'TRANSACTION_REQUEST_CREATED',
    consent_reference_id: context.consent?.jti ?? null,
    details: { transaction_request_id: transactionRequest.id, amount, currency: body?.value?.currency },
  });

  if (!transactionRequest.challenge) {
    const result = executeTransactionRequest(transactionRequest);
    if (!result.ok) return sendError(response, 400, 400, result.message);
  }

  store.save();

  sendJson(response, 201, transactionRequestResponse(transactionRequest));
}

function transactionRequestResponse(transactionRequest) {
  const response = {
    id: transactionRequest.id,
    type: transactionRequest.type,
    status: transactionRequest.status,
    from: {
      bank_id: transactionRequest.bank_id,
      account_id: transactionRequest.account_id,
    },
    body: transactionRequest.body,
    created_at: transactionRequest.created_at,
  };
  if (transactionRequest.challenge) {
    response.challenge = transactionRequest.challenge;
  }
  return response;
}

function checkConsentLimits(consent, amount) {
  const payload = consent;
  if (payload.max_single_amount != null && amount > payload.max_single_amount) {
    return `OBP-35010: Payment exceeds the consent max_single_amount (${payload.max_single_amount}).`;
  }
  const usage = store.state.consent_usage[payload.jti] ?? { month: '', total: 0, count: 0 };
  const month = new Date().toISOString().slice(0, 7);
  if (usage.month !== month) {
    usage.month = month;
    usage.total = 0;
    usage.count = 0;
  }
  if (payload.max_monthly_amount != null && usage.total + amount > payload.max_monthly_amount) {
    return `OBP-35011: Payment exceeds the consent max_monthly_amount (${payload.max_monthly_amount}).`;
  }
  if (
    payload.max_number_of_monthly_transactions != null &&
    usage.count + 1 > payload.max_number_of_monthly_transactions
  ) {
    return 'OBP-35012: Payment exceeds the consent max_number_of_monthly_transactions.';
  }
  return null;
}

function recordConsentUsage(consent, amount) {
  const month = new Date().toISOString().slice(0, 7);
  const usage = store.state.consent_usage[consent.jti] ?? { month, total: 0, count: 0 };
  if (usage.month !== month) {
    usage.month = month;
    usage.total = 0;
    usage.count = 0;
  }
  usage.total += amount;
  usage.count += 1;
  store.state.consent_usage[consent.jti] = usage;
}

function executeTransactionRequest(transactionRequest) {
  const body = transactionRequest.body;
  const amount = Number(body.value.amount);
  const currency = body.value.currency ?? 'EUR';
  const debitAccount = store.findAccount(transactionRequest.bank_id, transactionRequest.account_id);
  if (Number(debitAccount.balance.amount) < amount) {
    transactionRequest.status = 'FAILED';
    store.save();
    return { ok: false, message: 'OBP-40001: Insufficient funds.' };
  }

  const target = body.to ?? {};
  const targetAccount =
    target.account_id != null
      ? store.findAccount(target.bank_id ?? transactionRequest.bank_id, target.account_id)
      : null;

  const counterpartyName = targetAccount
    ? targetAccount.label
    : target.iban ?? target.name ?? 'External payee';

  store.appendTransaction({
    bankId: transactionRequest.bank_id,
    accountId: transactionRequest.account_id,
    value: -amount,
    description: body.description ?? 'Payment',
    counterparty: { name: counterpartyName },
  });

  if (targetAccount) {
    store.appendTransaction({
      bankId: targetAccount.bank_id,
      accountId: targetAccount.account_id,
      value: amount,
      description: body.description ?? 'Incoming payment',
      counterparty: { name: debitAccount.label },
    });
  }

  transactionRequest.status = 'COMPLETED';
  transactionRequest.completed_at = new Date().toISOString();

  if (transactionRequest.consent_reference_id) {
    const consent = store.findConsent(transactionRequest.consent_reference_id);
    if (consent) recordConsentUsage(consent, amount);
  }

  store.appendAudit({
    actor: transactionRequest.actor,
    actor_type: transactionRequest.actor_type,
    on_behalf_of: transactionRequest.on_behalf_of,
    action: 'PAYMENT_COMPLETED',
    consent_reference_id: transactionRequest.consent_reference_id,
    details: {
      transaction_request_id: transactionRequest.id,
      amount: amount.toFixed(2),
      currency,
      from: transactionRequest.account_id,
      to: counterpartyName,
    },
  });
  store.save();
  return { ok: true };
}

async function handleAnswerTransactionChallenge(
  request,
  response,
  context,
  bankId,
  accountId,
  viewId,
  type,
  requestId,
) {
  const transactionRequest = store.findTransactionRequest(requestId);
  if (!transactionRequest || transactionRequest.bank_id !== bankId) {
    return sendError(response, 404, 404, 'OBP-30001: Transaction request not found.');
  }
  if (transactionRequest.status !== 'INITIATED' || !transactionRequest.challenge) {
    return sendError(response, 400, 400, 'OBP-10002: Transaction request has no pending challenge.');
  }

  const body = await readBody(request);
  const challenge = transactionRequest.challenge;
  if (challenge.remaining_attempts <= 0) {
    return sendError(response, 403, 403, 'OBP-10003: Challenge attempts exhausted.');
  }
  if (body.answer !== configuration.otp) {
    challenge.remaining_attempts -= 1;
    store.save();
    return sendError(response, 403, 403, 'OBP-10004: Challenge answer is incorrect.');
  }

  const result = executeTransactionRequest(transactionRequest);
  if (!result.ok) return sendError(response, 400, 400, result.message);

  store.appendAudit({
    actor: context.actor,
    actor_type: 'human',
    on_behalf_of: null,
    action: 'CHALLENGE_ANSWERED',
    consent_reference_id: transactionRequest.consent_reference_id,
    details: { transaction_request_id: transactionRequest.id },
  });
  store.save();
  sendJson(response, 200, transactionRequestResponse(transactionRequest));
}

function handleListTransactionRequests(request, response, context, bankId, accountId, viewId) {
  const requests = store.state.transaction_requests.filter(
    (transactionRequest) =>
      transactionRequest.bank_id === bankId &&
      transactionRequest.account_id === accountId &&
      transactionRequest.view_id === viewId,
  );
  sendJson(response, 200, {
    transaction_requests_with_charges: requests.map(transactionRequestResponse),
  });
}

async function handleCreateConsent(request, response, context, bankId, scaMethod) {
  const body = await readBody(request);
  const consentId = `consent-${randomUUID()}`;
  const accountAccess = body.account_access ?? [];
  const timeToLive = Number(body.time_to_live ?? 3600);

  const consent = {
    consent_id: consentId,
    bank_id: bankId,
    granted_by: context.user.username,
    client_name: body.client_name ?? 'agent',
    account_access: accountAccess,
    entitlements: body.entitlements ?? [],
    consumer_id: body.consumer_id ?? null,
    status: scaMethod === 'IMPLICIT' ? 'ACCEPTED' : 'INITIATED',
    sca_method: scaMethod,
    challenge: scaMethod === 'IMPLICIT' ? null : { id: `challenge-${randomUUID()}`, allowed_attempts: 3 },
    created_at: new Date().toISOString(),
    valid_from: body.valid_from ?? new Date().toISOString(),
    time_to_live: timeToLive,
    jwt: null,
  };

  if (consent.status === 'ACCEPTED') {
    consent.jwt = signConsent(buildConsentPayload(consent));
  }

  store.state.consents.push(consent);
  store.appendAudit({
    actor: context.user.username,
    actor_type: 'human',
    on_behalf_of: null,
    action: 'CONSENT_CREATED',
    consent_reference_id: consentId,
    details: { client_name: consent.client_name, sca_method: scaMethod, status: consent.status },
  });
  store.save();

  sendJson(response, 201, consentResponse(consent));
}

function buildConsentPayload(consent) {
  const payload = {
    jti: consent.consent_id,
    sub: consent.granted_by,
    bank_id: consent.bank_id,
    client_name: consent.client_name,
    account_access: consent.account_access,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + consent.time_to_live,
  };
  for (const field of [
    'max_single_amount',
    'max_monthly_amount',
    'max_number_of_monthly_transactions',
  ]) {
    if (consent[field] != null) payload[field] = consent[field];
  }
  return payload;
}

function consentResponse(consent) {
  return {
    consent_id: consent.consent_id,
    bank_id: consent.bank_id,
    status: consent.status,
    sca_method: consent.sca_method,
    account_access: consent.account_access,
    client_name: consent.client_name,
    granted_by: consent.granted_by,
    created_at: consent.created_at,
    jwt: consent.jwt,
    ...(consent.challenge ? { challenge: consent.challenge } : {}),
    ...(consent.max_single_amount != null ? { max_single_amount: consent.max_single_amount } : {}),
    ...(consent.max_monthly_amount != null ? { max_monthly_amount: consent.max_monthly_amount } : {}),
  };
}

async function handleAnswerConsentChallenge(request, response, context, bankId, consentId) {
  const consent = store.findConsent(consentId);
  if (!consent || consent.bank_id !== bankId) {
    return sendError(response, 404, 404, 'OBP-30001: Consent not found.');
  }
  if (consent.status !== 'INITIATED') {
    return sendError(response, 400, 400, 'OBP-10002: Consent is not awaiting a challenge.');
  }
  const body = await readBody(request);
  if (body.answer !== configuration.otp) {
    return sendError(response, 403, 403, 'OBP-10004: Challenge answer is incorrect.');
  }
  consent.status = 'ACCEPTED';
  consent.challenge = null;
  consent.jwt = signConsent(buildConsentPayload(consent));
  store.appendAudit({
    actor: consent.granted_by,
    actor_type: 'human',
    on_behalf_of: null,
    action: 'CONSENT_ACCEPTED',
    consent_reference_id: consent.consent_id,
    details: { client_name: consent.client_name },
  });
  store.save();
  sendJson(response, 200, consentResponse(consent));
}

function handleListConsents(request, response, context, bankId) {
  const consents = store.state.consents.filter(
    (consent) => consent.bank_id === bankId && consent.granted_by === context.user.username,
  );
  sendJson(response, 200, { consents: consents.map(consentResponse) });
}

function handleRevokeConsent(request, response, context, bankId, consentId) {
  const consent = store.findConsent(consentId);
  if (!consent || consent.bank_id !== bankId) {
    return sendError(response, 404, 404, 'OBP-30001: Consent not found.');
  }
  consent.status = 'REVOKED';
  consent.jwt = null;
  store.appendAudit({
    actor: context.user.username,
    actor_type: 'human',
    on_behalf_of: null,
    action: 'CONSENT_REVOKED',
    consent_reference_id: consent.consent_id,
    details: { client_name: consent.client_name },
  });
  store.save();
  sendJson(response, 200, consentResponse(consent));
}

async function handleCreateVrpConsent(request, response, context) {
  const body = await readBody(request);
  const bankId = body.from_account?.bank_routing?.address ?? body.account_routing?.bank_id;
  const accountId = body.from_account?.account_routing?.address;
  const consentId = `vrp-${randomUUID()}`;

  const consent = {
    consent_id: consentId,
    bank_id: bankId,
    granted_by: context.user.username,
    client_name: body.client_name ?? 'agent',
    account_access: [
      {
        account_routing: { scheme: 'AccountId', address: accountId },
        view_id: body.view_id ?? 'owner',
      },
    ],
    status: 'ACCEPTED',
    sca_method: 'IMPLICIT',
    challenge: null,
    created_at: new Date().toISOString(),
    valid_from: body.valid_from ?? new Date().toISOString(),
    time_to_live: 60 * 60 * 24 * 30,
    max_single_amount: body.max_single_amount ?? null,
    max_monthly_amount: body.max_monthly_amount ?? null,
    max_number_of_monthly_transactions: body.max_number_of_monthly_transactions ?? null,
    to_account: body.to_account ?? null,
  };
  consent.jwt = signConsent(buildConsentPayload(consent));

  store.state.consents.push(consent);
  store.appendAudit({
    actor: context.user.username,
    actor_type: 'human',
    on_behalf_of: null,
    action: 'VRP_CONSENT_CREATED',
    consent_reference_id: consentId,
    details: {
      client_name: consent.client_name,
      max_single_amount: consent.max_single_amount,
      max_monthly_amount: consent.max_monthly_amount,
    },
  });
  store.save();

  sendJson(response, 201, consentResponse(consent));
}

function handleAudit(request, response) {
  sendJson(response, 200, { audit: store.state.audit.slice(-200) });
}

function handleState(request, response) {
  sendJson(response, 200, {
    banks: store.state.banks,
    users: store.state.users.map(({ username, user_id, email, kind }) => ({
      username,
      user_id,
      email,
      kind,
    })),
    accounts: store.state.accounts,
    consents: store.state.consents.map(consentResponse),
    transaction_requests: store.state.transaction_requests,
  });
}

function handleReset(request, response) {
  store.reset();
  sendJson(response, 200, { status: 'reset' });
}

// --- routing ---------------------------------------------------------------

function resolveContext(request) {
  const consentToken = request.headers['consent-jwt'];
  if (consentToken) {
    const consentPayload = verifyConsent(consentToken);
    if (!consentPayload) return { error: [401, 401, 'OBP-20001: Invalid or expired Consent-JWT.'] };
    const consent = store.findConsent(consentPayload.jti);
    if (!consent || consent.status !== 'ACCEPTED') {
      return { error: [401, 401, 'OBP-20001: Consent is not active.'] };
    }
    const grantedBy = store.findUser(consentPayload.sub);
    if (!grantedBy) return { error: [401, 401, 'OBP-20001: Consent owner not found.'] };
    return {
      user: grantedBy,
      actingUsername: grantedBy.username,
      actor: `agent:${consentPayload.client_name ?? 'agent'}`,
      actorType: 'agent',
      onBehalfOf: grantedBy.username,
      consent: consentPayload,
    };
  }

  const token = readToken(request);
  if (!token) return { error: [401, 401, 'OBP-20001: Authentication is required.'] };
  const user = decodeToken(token);
  if (!user) return { error: [401, 401, 'OBP-20001: Invalid or expired token.'] };
  return {
    user,
    actingUsername: user.username,
    actor: user.username,
    actorType: user.kind,
    onBehalfOf: null,
    consent: null,
  };
}

const routeTable = [
  { method: 'POST', pattern: /^\/my\/logins\/direct$/, handler: handleDirectLogin, auth: false },
  { method: 'GET', pattern: /^\/health$/, handler: (request, response) => sendJson(response, 200, { status: 'ok' }), auth: false },
  { method: 'GET', pattern: /^\/local\/audit$/, handler: handleAudit, auth: false },
  { method: 'GET', pattern: /^\/local\/state$/, handler: handleState, auth: false },
  { method: 'POST', pattern: /^\/local\/reset$/, handler: handleReset, auth: false },
  { method: 'GET', pattern: /^\/obp\/v6\.0\.0\/users\/current$/, handler: handleCurrentUser },
  { method: 'GET', pattern: /^\/obp\/v6\.0\.0\/banks$/, handler: handleListBanks, auth: false },
  { method: 'GET', pattern: /^\/obp\/v6\.0\.0\/my\/banks\/([^/]+)\/accounts$/, handler: handleListMyAccounts },
  { method: 'GET', pattern: /^\/obp\/v6\.0\.0\/my\/banks\/([^/]+)\/accounts\/([^/]+)\/account$/, handler: handleGetAccount },
  { method: 'GET', pattern: /^\/obp\/v6\.0\.0\/my\/banks\/([^/]+)\/accounts\/([^/]+)\/([^/]+)\/transactions$/, handler: handleListTransactions },
  { method: 'GET', pattern: /^\/obp\/v6\.0\.0\/banks\/([^/]+)\/accounts\/([^/]+)\/([^/]+)\/transaction-request-types$/, handler: handleTransactionRequestTypes },
  { method: 'POST', pattern: /^\/obp\/v6\.0\.0\/banks\/([^/]+)\/accounts\/([^/]+)\/([^/]+)\/transaction-request-types\/([^/]+)\/transaction-requests$/, handler: handleCreateTransactionRequest },
  { method: 'POST', pattern: /^\/obp\/v6\.0\.0\/banks\/([^/]+)\/accounts\/([^/]+)\/([^/]+)\/transaction-request-types\/([^/]+)\/transaction-requests\/([^/]+)\/challenge$/, handler: handleAnswerTransactionChallenge },
  { method: 'GET', pattern: /^\/obp\/v6\.0\.0\/banks\/([^/]+)\/accounts\/([^/]+)\/([^/]+)\/transaction-requests$/, handler: handleListTransactionRequests },
  { method: 'POST', pattern: /^\/obp\/v6\.0\.0\/banks\/([^/]+)\/my\/consents\/([^/]+)$/, handler: handleCreateConsent },
  { method: 'POST', pattern: /^\/obp\/v6\.0\.0\/banks\/([^/]+)\/consents\/([^/]+)\/challenge$/, handler: handleAnswerConsentChallenge },
  { method: 'GET', pattern: /^\/obp\/v6\.0\.0\/banks\/([^/]+)\/my\/consents$/, handler: handleListConsents },
  { method: 'DELETE', pattern: /^\/obp\/v6\.0\.0\/banks\/([^/]+)\/my\/consents\/([^/]+)$/, handler: handleRevokeConsent },
  { method: 'POST', pattern: /^\/obp\/v5\.1\.0\/consumer\/vrp-consent-requests$/, handler: handleCreateVrpConsent },
];

const server = createServer(async (request, response) => {
  if (request.method === 'OPTIONS') {
    response.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, DirectLogin, Consent-JWT',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    });
    return response.end();
  }

  const url = new URL(request.url, `http://${request.headers.host ?? 'localhost'}`);
  for (const route of routeTable) {
    if (route.method !== request.method) continue;
    const match = route.pattern.exec(url.pathname);
    if (!match) continue;

    try {
      if (route.auth === false) {
        return await route.handler(request, response, null, ...match.slice(1));
      }
      const context = resolveContext(request);
      if (context.error) {
        const [status, code, message] = context.error;
        return sendError(response, status, code, message);
      }
      return await route.handler(request, response, context, ...match.slice(1));
    } catch (error) {
      console.error('[sandbox] handler error', error);
      return sendError(response, 500, 500, `OBP-50000: ${error.message}`);
    }
  }

  sendError(response, 404, 404, `OBP-10000: No route for ${request.method} ${url.pathname}`);
});

server.listen(configuration.port, () => {
  console.log(`[sandbox] OBP-compatible sandbox listening on http://localhost:${configuration.port}`);
  console.log(`[sandbox] data file: ${configuration.dataFile}`);
  console.log(`[sandbox] SCA threshold: ${configuration.scaThreshold} EUR, OTP: ${configuration.otp}`);
});

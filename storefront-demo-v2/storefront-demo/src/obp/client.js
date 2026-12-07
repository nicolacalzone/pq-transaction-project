// OBP API client. Works against the cloud sandbox
// (https://apisandbox.openbankproject.com) and the local OBP-compatible
// sandbox (http://localhost:4010) — same code, different base URL.

class ObpError extends Error {
  constructor(status, code, message) {
    super(`${message} (HTTP ${status}${code ? `, OBP ${code}` : ''})`);
    this.name = 'ObpError';
    this.status = status;
    this.code = code;
  }
}

class ObpClient {
  #token = null;

  constructor({ baseUrl, username, password, consumerKey, consentJwt = null }) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.username = username;
    this.password = password;
    this.consumerKey = consumerKey;
    this.consentJwt = consentJwt;
  }

  static fromEnvironment(overrides = {}) {
    return new ObpClient({
      baseUrl: overrides.baseUrl ?? process.env.SANDBOX_BASE_URL ?? 'http://localhost:4010',
      username: overrides.username ?? process.env.OBP_USERNAME,
      password: overrides.password ?? process.env.OBP_PASSWORD,
      consumerKey: overrides.consumerKey ?? process.env.OBP_CONSUMER_KEY,
      consentJwt: overrides.consentJwt ?? null,
    });
  }

  get token() {
    return this.#token;
  }

  logout() {
    this.#token = null;
  }

  async login() {
    const authorization =
      `DirectLogin username="${this.username}",password="${this.password}",` +
      `consumer_key="${this.consumerKey}"`;
    const response = await fetch(`${this.baseUrl}/my/logins/direct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authorization },
    });
    const payload = await this.#parse(response);
    this.#token = payload.token;
    return payload.token;
  }

  async #parse(response) {
    const text = await response.text();
    let payload;
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      payload = { message: text };
    }
    if (!response.ok) {
      throw new ObpError(response.status, payload.code, payload.message ?? 'Request failed');
    }
    return payload;
  }

  async request(path, { method = 'GET', body = null, consentJwt = null } = {}) {
    if (!this.#token && !consentJwt && !this.consentJwt) {
      await this.login();
    }
    const headers = { 'Content-Type': 'application/json' };
    if (this.#token) headers.Authorization = `DirectLogin token=${this.#token}`;
    const jwt = consentJwt ?? this.consentJwt;
    if (jwt) headers['Consent-JWT'] = jwt;

    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    return this.#parse(response);
  }

  // --- read -----------------------------------------------------------------
  usersCurrent() {
    return this.request('/obp/v6.0.0/users/current');
  }

  banks() {
    return this.request('/obp/v6.0.0/banks');
  }

  myAccounts(bankId) {
    return this.request(`/obp/v6.0.0/my/banks/${bankId}/accounts`);
  }

  account(bankId, accountId) {
    return this.request(`/obp/v6.0.0/my/banks/${bankId}/accounts/${accountId}/account`);
  }

  transactions(bankId, accountId, viewId = 'owner') {
    return this.request(`/obp/v6.0.0/my/banks/${bankId}/accounts/${accountId}/${viewId}/transactions`);
  }

  transactionRequestTypes(bankId, accountId, viewId = 'owner') {
    return this.request(
      `/obp/v6.0.0/banks/${bankId}/accounts/${accountId}/${viewId}/transaction-request-types`,
    );
  }

  transactionRequests(bankId, accountId, viewId = 'owner') {
    return this.request(
      `/obp/v6.0.0/banks/${bankId}/accounts/${accountId}/${viewId}/transaction-requests`,
    );
  }

  listConsents(bankId) {
    return this.request(`/obp/v6.0.0/banks/${bankId}/my/consents`);
  }

  // --- payments -------------------------------------------------------------
  createTransactionRequest(bankId, accountId, viewId, type, payment, { consentJwt = null } = {}) {
    return this.request(
      `/obp/v6.0.0/banks/${bankId}/accounts/${accountId}/${viewId}/transaction-request-types/${type}/transaction-requests`,
      { method: 'POST', body: payment, consentJwt },
    );
  }

  answerTransactionChallenge(bankId, accountId, viewId, type, requestId, answer) {
    return this.request(
      `/obp/v6.0.0/banks/${bankId}/accounts/${accountId}/${viewId}/transaction-request-types/${type}/transaction-requests/${requestId}/challenge`,
      { method: 'POST', body: { id: requestId, answer } },
    );
  }

  // --- consents -------------------------------------------------------------
  createConsent(bankId, scaMethod, consent) {
    return this.request(`/obp/v6.0.0/banks/${bankId}/my/consents/${scaMethod}`, {
      method: 'POST',
      body: consent,
    });
  }

  answerConsentChallenge(bankId, consentId, answer) {
    return this.request(`/obp/v6.0.0/banks/${bankId}/consents/${consentId}/challenge`, {
      method: 'POST',
      body: { answer },
    });
  }

  revokeConsent(bankId, consentId) {
    return this.request(`/obp/v6.0.0/banks/${bankId}/my/consents/${consentId}`, {
      method: 'DELETE',
    });
  }

  createVrpConsent(vrpConsent) {
    return this.request('/obp/v5.1.0/consumer/vrp-consent-requests', {
      method: 'POST',
      body: vrpConsent,
    });
  }

  // --- local sandbox only ---------------------------------------------------
  audit() {
    return this.request('/local/audit');
  }

  state() {
    return this.request('/local/state');
  }
}

export { ObpClient, ObpError };

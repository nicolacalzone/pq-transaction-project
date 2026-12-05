// Stripe integration.
//
// Two explicit modes, chosen by configuration — not a fallback chain:
//
//   mock (default) — the real Stripe Node SDK pointed at stripe-mock, Stripe's
//                    own local API server. No network, no key, no real money.
//   live           — the same SDK against api.stripe.com, with STRIPE_SECRET_KEY.
//                    Set STRIPE_MODE=live to use it; it throws if the key is
//                    missing rather than silently dropping to the mock.

import Stripe from 'stripe';

function createStripeClient(environment = process.env) {
  const mode = environment.STRIPE_MODE ?? (environment.STRIPE_SECRET_KEY ? 'live' : 'mock');

  if (mode === 'live') {
    if (!environment.STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_MODE=live requires STRIPE_SECRET_KEY');
    }
    return { mode, client: new Stripe(environment.STRIPE_SECRET_KEY) };
  }

  const port = Number(environment.STRIPE_MOCK_PORT ?? 12111);
  const client = new Stripe('sk_test_local', {
    host: '127.0.0.1',
    port,
    protocol: 'http',
    maxNetworkRetries: 0,
  });
  return { mode: 'mock', client, port };
}

// A card charge. The mock accepts the standard Stripe test token `tok_visa`,
// which is what the local demo uses; the card form in the UI is illustrative.
async function chargeCard({ client, amountCents, currency, description, metadata }) {
  return client.charges.create({
    amount: amountCents,
    currency,
    source: 'tok_visa',
    description,
    metadata,
  });
}

export { chargeCard, createStripeClient };

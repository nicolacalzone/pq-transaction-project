import { config } from '../config.js';
import { createMockClient } from './mock.js';
import { createObpClient } from './obp.js';
import type { PaymentsClient } from './types.js';

export * from './types.js';

/** The single payments client, chosen by PAYMENTS_BACKEND=obp|mock. */
export const payments: PaymentsClient =
  config.paymentsBackend === 'mock' ? createMockClient(config.mock) : createObpClient(config.obp);

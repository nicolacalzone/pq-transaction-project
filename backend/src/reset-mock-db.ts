// Deletes the mock bank's SQLite file and the payment-authorization database (signing keys,
// policy, issued tokens), so the next backend start re-seeds fresh demo data and new keys.
// Stop the backend first: it keeps the files open.
import fs from 'node:fs';
import { config } from './config.js';

for (const [label, file] of [
  ['Mock bank', config.mock.dbPath],
  ['Payment authorizations', config.authz.dbPath],
] as const) {
  if (file === ':memory:') {
    console.log(`${label}: in memory, nothing to reset.`);
    continue;
  }
  let removed = 0;
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    if (fs.existsSync(file + suffix)) {
      fs.rmSync(file + suffix);
      removed++;
    }
  }
  console.log(removed ? `${label}: removed ${file}.` : `${label}: no database at ${file}.`);
}
console.log('The next backend start seeds fresh demo data and generates new signing keys.');

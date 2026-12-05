// Deletes the mock bank's SQLite file so the next backend start re-seeds the demo data.
// Stop the backend first: it keeps the file open.
import fs from 'node:fs';
import { config } from './config.js';

const file = config.mock.dbPath;
if (file === ':memory:') {
  console.log('MOCK_DB_PATH is :memory:, nothing to reset.');
} else {
  let removed = 0;
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    if (fs.existsSync(file + suffix)) {
      fs.rmSync(file + suffix);
      removed++;
    }
  }
  console.log(removed ? `Removed ${file}. The next start seeds fresh demo data.` : `No database at ${file}, nothing to reset.`);
}

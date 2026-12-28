// Creates an account:  npx tsx scripts/createAdmin.ts <username> <password> [admin|editor|writer]
// (the role is admin if left out). Other users are easier to add in the admin's Users tab.

import 'dotenv/config';
import { createAdmin } from '../src/services/auth.service';
import { db } from '../src/config/db';

async function main() {
  const username = process.argv[2];
  const password = process.argv[3];
  const role = (process.argv[4] ?? 'admin') as 'admin' | 'editor' | 'writer';

  if (!username || !password || !['admin', 'editor', 'writer'].includes(role)) {
    console.log('Usage: npx tsx scripts/createAdmin.ts <username> <password> [admin|editor|writer]');
    return;
  }

  await createAdmin(username, password, role);
  console.log(`User "${username}" created (${role})`);
}

main()
  .catch((err) => console.error('Failed:', err.message))
  .finally(() => db.end()); // close the database so the script can exit
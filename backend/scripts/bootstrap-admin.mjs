import { createDatabase } from '../src/database/connection.mjs';
import { bootstrapAdmin } from '../src/admin/bootstrap.mjs';
if (process.argv.length !== 3) {
  console.error('Usage: npm run admin:bootstrap -- university-email@rmutp.ac.th');
  process.exitCode = 1;
} else {
  const db = createDatabase(process.env);
  try {
    console.log(JSON.stringify(await bootstrapAdmin(db, process.argv[2])));
  } catch (error) {
    console.error('Administrator setup failed:', error.code ?? error.message);
    process.exitCode = 1;
  } finally { await db.close(); }
}

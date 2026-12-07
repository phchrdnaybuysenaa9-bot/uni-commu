import { migrate } from '../src/database/migrate.mjs';

await migrate({
  version: '20261204091000',
  name: 'password_resets',
  source: new URL('../../supabase/migrations/20261204091000_password_resets.sql', import.meta.url),
});

import { migrate } from '../src/database/migrate.mjs';
await migrate({
  version: '20261126090000', name: 'admin_memberships',
  source: new URL('../../supabase/migrations/20261126090000_admin_memberships.sql', import.meta.url),
});

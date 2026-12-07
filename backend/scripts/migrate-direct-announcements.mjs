import { migrate } from '../src/database/migrate.mjs';

await migrate({
  version: '20261205090000',
  name: 'direct_announcements',
  source: new URL('../../supabase/migrations/20261205090000_direct_announcements.sql', import.meta.url),
});

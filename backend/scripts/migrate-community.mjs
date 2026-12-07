import { migrate } from '../src/database/migrate.mjs';
await migrate({
  version: '20261121090000',
  name: 'community',
  source: new URL(
    '../../supabase/migrations/20261121090000_community.sql',
    import.meta.url,
  ),
});

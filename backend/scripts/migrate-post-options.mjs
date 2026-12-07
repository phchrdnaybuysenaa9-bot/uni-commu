import { migrate } from '../src/database/migrate.mjs';
await migrate({
  version: '20261123090000',
  name: 'post_options',
  source: new URL(
    '../../supabase/migrations/20261123090000_post_options.sql',
    import.meta.url,
  ),
});

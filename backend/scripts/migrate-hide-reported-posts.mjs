import { migrate } from '../src/database/migrate.mjs';

await migrate({
  version: '20261207100000',
  name: 'hide_reported_posts',
  source: new URL('../../supabase/migrations/20261207100000_hide_reported_posts.sql', import.meta.url),
});

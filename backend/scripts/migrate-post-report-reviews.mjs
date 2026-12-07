import { migrate } from '../src/database/migrate.mjs';

await migrate({
  version: '20261207090000',
  name: 'post_report_reviews',
  source: new URL('../../supabase/migrations/20261207090000_post_report_reviews.sql', import.meta.url),
});

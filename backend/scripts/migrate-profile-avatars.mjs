import { migrate } from '../src/database/migrate.mjs';

await migrate({
  version: '20261205100000',
  name: 'profile_avatars',
  source: new URL('../../supabase/migrations/20261205100000_profile_avatars.sql', import.meta.url),
});

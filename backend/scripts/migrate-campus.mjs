import { migrate } from '../src/database/migrate.mjs';
await migrate({version:'20261126120000',name:'north_campus_club',
  source:new URL('../../supabase/migrations/20261126120000_north_campus_club.sql',import.meta.url)});

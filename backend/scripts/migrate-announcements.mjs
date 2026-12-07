import {migrate} from '../src/database/migrate.mjs';
await migrate({version:'20261204090000',name:'post_announcements',source:new URL('../../supabase/migrations/20261204090000_post_announcements.sql',import.meta.url)});

import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createCommunityHandler } from '../../src/community/routes.mjs';
import { createSession } from '../../src/auth/session.mjs';

export async function communityFixture(storage = { ready: false }) {
  const pg = new PGlite();
  await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  for (const file of [
    '20261110072844_unicommu_auth.sql',
    '20261121090000_community.sql',
    '20261123090000_post_options.sql',
    '20261126090000_admin_memberships.sql',
    '20261126120000_north_campus_club.sql',
    '20261204090000_post_announcements.sql',
    '20261205090000_direct_announcements.sql',
    '20261205100000_profile_avatars.sql',
    '20261207090000_post_report_reviews.sql',
    '20261207100000_hide_reported_posts.sql',
  ])
    await pg.exec(
      await readFile(
        new URL(`../../../supabase/migrations/${file}`, import.meta.url),
        'utf8',
      ),
    );
  const adapter = (client) => ({
    dialect: 'postgres',
    users: 'unicommu.users',
    sessions: 'unicommu.sessions',
    now: 'CURRENT_TIMESTAMP',
    async execute(sql, values = []) {
      let i = 0;
      const result = await client.query(
        sql.replaceAll('?', () => `$${++i}`),
        values,
      );
      return [
        /^\s*SELECT/i.test(sql)
          ? result.rows
          : { affectedRows: result.affectedRows },
      ];
    },
    transaction: (work) => pg.transaction((tx) => work(adapter(tx))),
  });
  const db = adapter(pg);
  const sessions = [];
  for (const [i, role] of ['student', 'student', 'admin'].entries()) {
    const user = (
      await pg.query(
        'INSERT INTO unicommu.users(email,display_name,password_hash,role,email_verified_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP) RETURNING id',
        [
          `fixture${i}@rmutp.ac.th`,
          'Same display name',
          'not-a-real-password',
          role,
        ],
      )
    ).rows[0];
    sessions.push(
      await createSession(db, {
        ...user,
        display_name: 'Same display name',
        role,
      }),
    );
  }
  const handle = createCommunityHandler({
    sign: async () => {
      throw new Error('No image expected in post-options fixture');
    },
    ...storage,
  });
  async function request(path, method = 'GET', body, user = 0) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.url = `/community${path}`;
    req.method = method;
    req.headers = {
      'content-type': 'application/json',
      authorization: `Bearer ${sessions[user].token}`,
    };
    return handle(req, db);
  }
  return { pg, db, sessions, request, close: () => pg.close() };
}

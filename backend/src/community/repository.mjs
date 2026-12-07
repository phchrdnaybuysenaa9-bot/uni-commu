import { createHash, randomUUID } from 'node:crypto';
import { parseCursor } from './validation.mjs';
import { campusCatalog,canClassify,SCIENCE_FACULTY,SCIENCE_PROGRAMS } from './campus.mjs';

export const table = (db, name) =>
  `${db.dialect === 'postgres' ? 'unicommu.' : ''}${name}`;
const placeholders = (values) => values.map(() => '?').join(',');
export const fail = (status, error) => {
  throw Object.assign(new Error(error), { status, publicError: error });
};
export async function insertOnce(db, name, columns, values) {
  const prefix = db.dialect === 'postgres' ? 'INSERT' : 'INSERT IGNORE';
  const suffix = db.dialect === 'postgres' ? ' ON CONFLICT DO NOTHING' : '';
  const [result] = await db.execute(
    `${prefix} INTO ${table(db, name)} (${columns.join(',')}) VALUES (${placeholders(values)})${suffix}`,
    values,
  );
  return result.affectedRows;
}

export async function readPosts(db, userId, filters = {}, storage) {
  const where = ['p.deleted_at IS NULL'];
  if (!filters.includeHidden) where.push('p.report_hidden_at IS NULL');
  const values = [userId, userId, userId, userId];
  const sortAt=filters.announcements?'a.published_at':'p.created_at';
  if(filters.announcements)where.push('a.post_id IS NOT NULL');
  if(filters.since){where.push(`${sortAt}>=?`);values.push(filters.since);}
  if (filters.id) {
    where.push('p.id = ?');
    values.push(filters.id);
  }
  if (filters.authorId) {
    where.push('p.author_id = ?');
    values.push(filters.authorId);
  }
  if (filters.saved) {
    where.push(
      `EXISTS (SELECT 1 FROM ${table(db, 'post_bookmarks')} b WHERE b.post_id=p.id AND b.user_id=?)`,
    );
    values.push(userId);
  }
  if (filters.category) {
    where.push('p.category = ?');
    values.push(filters.category);
  }
  if (filters.facultyId) {
    const faculties = table(db, 'post_faculties');
    const matches = `EXISTS (SELECT 1 FROM ${faculties} f WHERE f.post_id=p.id AND f.faculty_id=?)`;
    where.push(filters.announcements
      ? `(${matches} OR NOT EXISTS (SELECT 1 FROM ${faculties} f WHERE f.post_id=p.id))`
      : matches);
    values.push(filters.facultyId);
  }
  if (filters.programId) {
    where.push(`EXISTS (SELECT 1 FROM ${table(db, 'post_programs')} pp
      JOIN ${table(db, 'programs')} pr ON pr.id=pp.program_id
      JOIN ${table(db, 'faculties')} f ON f.id=pr.faculty_id
      WHERE pp.post_id=p.id AND pr.id=? AND f.name=? AND pr.name IN (${placeholders(SCIENCE_PROGRAMS)}))`);
    values.push(filters.programId, SCIENCE_FACULTY, ...SCIENCE_PROGRAMS);
  }
  if (filters.q) {
    where.push(
      `(LOWER(p.body) LIKE ? ESCAPE '!' OR LOWER(u.display_name) LIKE ? ESCAPE '!' OR EXISTS (SELECT 1 FROM ${table(db,'post_hashtags')} ph JOIN ${table(db,'hashtags')} h ON h.id=ph.hashtag_id WHERE ph.post_id=p.id AND LOWER(h.name) LIKE ? ESCAPE '!'))`,
    );
    const term = `%${filters.q.toLowerCase().replace(/[!%_]/g, '!$&')}%`;
    values.push(term, term, term);
  }
  const cursor = parseCursor(filters.cursor);
  if (cursor) {
    where.push(`(${sortAt} < ? OR (${sortAt} = ? AND p.id < ?))`);
    values.push(cursor.at, cursor.at, cursor.id);
  }
  const limit = filters.limit ?? 20;
  values.push(limit + 1);
  const [found] = await db.execute(
    `SELECT p.id,p.author_id,p.title,p.body,p.category,p.created_at,p.updated_at,p.notifications_enabled,p.report_hidden_at,u.display_name,u.avatar_object_path,a.published_at,a.published_by,moderator.display_name AS publisher_name,
    (SELECT COUNT(*) FROM ${table(db, 'post_likes')} l WHERE l.post_id=p.id) AS like_count,
    (SELECT COUNT(*) FROM ${table(db, 'comments')} c WHERE c.post_id=p.id) AS comment_count,
    EXISTS (SELECT 1 FROM ${table(db, 'post_likes')} l WHERE l.post_id=p.id AND l.user_id=?) AS liked,
    EXISTS (SELECT 1 FROM ${table(db, 'post_bookmarks')} b WHERE b.post_id=p.id AND b.user_id=?) AS saved,
    EXISTS (SELECT 1 FROM ${table(db, 'post_reports')} r WHERE r.post_id=p.id AND r.user_id=?) AS reported,
    EXISTS (SELECT 1 FROM ${table(db, 'announcement_notifications')} n
      WHERE n.post_id=a.post_id AND n.recipient_id=? AND n.read_at IS NULL) AS announcement_unread
    FROM ${table(db, 'posts')} p JOIN ${db.users} u ON u.id=p.author_id
    LEFT JOIN ${table(db,'post_announcements')} a ON a.post_id=p.id AND a.active=true AND a.directly_published=true
    LEFT JOIN ${db.users} moderator ON moderator.id=a.published_by
    WHERE ${where.join(' AND ')} ORDER BY ${sortAt} DESC,p.id DESC LIMIT ?`,
    values,
  );
  const rows = found.slice(0, limit);
  if (!rows.length) return { items: [], nextCursor: null };
  const ids = rows.map((row) => row.id);
  const condition = `IN (${placeholders(ids)})`;
  const [[tags], [media], [faculties], [programs]] = await Promise.all([
    db.execute(
      `SELECT ph.post_id,h.name FROM ${table(db, 'post_hashtags')} ph JOIN ${table(db, 'hashtags')} h ON h.id=ph.hashtag_id WHERE ph.post_id ${condition} ORDER BY h.name`,
      ids,
    ),
    db.execute(
      `SELECT id,post_id,object_path,width,height,position FROM ${table(db, 'post_media')} WHERE post_id ${condition} ORDER BY position`,
      ids,
    ),
    db.execute(
      `SELECT pf.post_id,f.id,f.name FROM ${table(db, 'post_faculties')} pf JOIN ${table(db, 'faculties')} f ON f.id=pf.faculty_id WHERE pf.post_id ${condition} AND f.name=? ORDER BY f.name`,
      [...ids, SCIENCE_FACULTY],
    ),
    db.execute(
      `SELECT pp.post_id,p.id,p.name,p.faculty_id FROM ${table(db, 'post_programs')} pp JOIN ${table(db, 'programs')} p ON p.id=pp.program_id JOIN ${table(db, 'faculties')} f ON f.id=p.faculty_id WHERE pp.post_id ${condition} AND f.name=? AND p.name IN (${placeholders(SCIENCE_PROGRAMS)}) ORDER BY p.name`,
      [...ids, SCIENCE_FACULTY, ...SCIENCE_PROGRAMS],
    ),
  ]);
  const photos = await Promise.all(
    media.map(async (m) => ({
      id: m.id,
      postId: m.post_id,
      width: m.width,
      height: m.height,
      url: await storage.sign(m.object_path),
    })),
  );
  const items = await Promise.all(rows.map(async (p) => ({
    id: p.id,
    author: { id: String(p.author_id), name: p.display_name, avatarUrl: await storage?.avatarUrl?.(p.avatar_object_path) },
    title: p.title,
    body: p.body,
    category: p.category,
    createdAt: new Date(p.created_at).toISOString(),
    updatedAt: new Date(p.updated_at).toISOString(),
    likeCount: Number(p.like_count),
    commentCount: Number(p.comment_count),
    liked: !!p.liked,
    saved: !!p.saved,
    reported: !!p.reported,
    ...(p.report_hidden_at && { hiddenByReports: true }),
    announcement:p.published_at?{publishedAt:new Date(p.published_at).toISOString(),publisherId:String(p.published_by),publisherName:p.publisher_name,unread:!!p.announcement_unread}:null,
    ...(String(p.author_id) === userId
      ? { notificationsEnabled: !!p.notifications_enabled }
      : {}),
    tags: tags.filter((t) => t.post_id === p.id).map((t) => t.name),
    media: photos.filter((m) => m.postId === p.id).map(({ postId, ...m }) => m),
    faculties: faculties
      .filter((f) => f.post_id === p.id)
      .map((f) => ({ id: f.id, name: f.name })),
    programs: programs
      .filter((s) => s.post_id === p.id)
      .map((s) => ({ id: s.id, name: s.name, facultyId: s.faculty_id })),
  })));
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      found.length > limit
        ? Buffer.from(
            JSON.stringify({ id: last.id, at: filters.announcements?last.announcement.publishedAt:last.createdAt }),
          ).toString('base64url')
        : null,
  };
}

export async function createPost(db, user, input, storage) {
  const request = [input.body, input.category, input.mediaIds];
  if (input.announcement) request.push('announcement', input.facultyIds, input.programIds);
  const fingerprint = createHash('sha256').update(JSON.stringify(request)).digest('hex');
  const id = await db.transaction(async (tx) => {
    if (input.announcement && !await canClassify(tx, user.id, { lock: true })) {
      fail(403, 'organization_permission_required');
    }
    const proposedId = randomUUID();
    await insertOnce(
      tx,
      'posts',
      [
        'id',
        'author_id',
        'title',
        'body',
        'category',
        'client_request_id',
        'request_fingerprint',
      ],
      [
        proposedId,
        user.id,
        [...input.body.split('\n')[0]].slice(0, 120).join(''),
        input.body,
        input.category,
        input.clientRequestId,
        fingerprint,
      ],
    );
    const [[post]] = await tx.execute(
      `SELECT id,request_fingerprint FROM ${table(tx, 'posts')} WHERE author_id=? AND client_request_id=? FOR UPDATE`,
      [user.id, input.clientRequestId],
    );
    if (post.request_fingerprint !== fingerprint) fail(409, 'request_conflict');
    if (post.id !== proposedId) return post.id;
    if (input.mediaIds.length) {
      const [media] = await tx.execute(
        `SELECT id FROM ${table(tx, 'post_media')} WHERE id IN (${placeholders(input.mediaIds)}) AND owner_id=? AND post_id IS NULL ORDER BY id FOR UPDATE`,
        [...input.mediaIds, user.id],
      );
      if (media.length !== input.mediaIds.length) fail(400, 'invalid_media');
      for (const [position, mediaId] of input.mediaIds.entries())
        await tx.execute(
          `UPDATE ${table(tx, 'post_media')} SET post_id=?,position=? WHERE id=?`,
          [post.id, position, mediaId],
        );
    }
    for (const tag of input.tags) {
      await insertOnce(tx, 'hashtags', ['id', 'name'], [randomUUID(), tag]);
      const [[hashtag]] = await tx.execute(
        `SELECT id FROM ${table(tx, 'hashtags')} WHERE name=?`,
        [tag],
      );
      await insertOnce(
        tx,
        'post_hashtags',
        ['post_id', 'hashtag_id'],
        [post.id, hashtag.id],
      );
    }
    if (input.announcement) await publishNewAnnouncement(tx, post.id, user.id, input);
    return post.id;
  });
  const { items: [item] } = await readPosts(db, user.id, { id }, storage);
  if (!item) fail(404, 'post_not_found');
  return item;
}

export async function requirePost(db, id, includeHidden = false) {
  const [[post]] = await db.execute(
    `SELECT id FROM ${table(db, 'posts')} WHERE id=? AND deleted_at IS NULL${includeHidden ? '' : ' AND report_hidden_at IS NULL'}`,
    [id],
  );
  if (!post) fail(404, 'post_not_found');
}

async function publishNewAnnouncement(tx, postId, authorId, { facultyIds, programIds }) {
  if (facultyIds.length || programIds.length) {
    const { faculties, programs } = await campusCatalog(tx);
    if (facultyIds.some(id => !faculties.some(faculty => faculty.id === id)) ||
        programIds.some(id => !programs.some(program => program.id === id))) {
      fail(400, 'invalid_labels');
    }
    const selectedPrograms = programs.filter(program => programIds.includes(program.id));
    const selectedFaculties = new Set([...facultyIds, ...selectedPrograms.map(program => program.faculty_id)]);
    for (const facultyId of selectedFaculties) {
      await insertOnce(tx, 'post_faculties', ['post_id', 'faculty_id', 'assigned_by'], [postId, facultyId, authorId]);
    }
    for (const programId of programIds) {
      await insertOnce(tx, 'post_programs', ['post_id', 'program_id', 'assigned_by'], [postId, programId, authorId]);
    }
  }

  // Only the creator's transaction reaches here, so a retry never rebroadcasts.
  await insertOnce(tx, 'post_announcements', ['post_id', 'published_by', 'directly_published'], [postId, authorId, true]);
  const uuid = tx.dialect === 'postgres' ? 'gen_random_uuid()' : 'UUID()';
  await tx.execute(`INSERT INTO ${table(tx, 'announcement_notifications')} (id,recipient_id,post_id)
    SELECT ${uuid},id,? FROM ${tx.users} WHERE email_verified_at IS NOT NULL`, [postId]);
}

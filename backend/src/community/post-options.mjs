import { randomUUID } from 'node:crypto';
import { fail, insertOnce, table } from './repository.mjs';
import { parseCursor } from './validation.mjs';

const reportHideThreshold = 11;

export async function lockPost(db, id) {
  const [[post]] = await db.execute(
    `SELECT id,author_id,deleted_at,report_hidden_at,notifications_enabled FROM ${table(db, 'posts')} WHERE id=? FOR UPDATE`,
    [id],
  );
  if (!post) fail(404, 'post_not_found');
  return post;
}
export async function changeOwnPost(db, user, id, enabled) {
  await db.transaction(async (tx) => {
    const post = await lockPost(tx, id);
    if (String(post.author_id) !== user.id) fail(403, 'post_owner_required');
    if (enabled !== undefined) {
      if (post.deleted_at || post.report_hidden_at) fail(404, 'post_not_found');
      await tx.execute(
        `UPDATE ${table(tx, 'posts')} SET notifications_enabled=? WHERE id=?`,
        [enabled, id],
      );
    } else if (!post.deleted_at) {
      await tx.execute(
        `UPDATE ${table(tx, 'posts')} SET deleted_at=${tx.now},updated_at=${tx.now} WHERE id=?`,
        [id],
      );
    }
  });
}

export async function reportPost(db, postId, userId, reason, detail) {
  return db.transaction(async tx => {
    const post = await lockPost(tx, postId);
    if (post.deleted_at) fail(404, 'post_not_found');
    const reports = table(tx, 'post_reports');
    if (post.report_hidden_at) {
      const [[existing]] = await tx.execute(`SELECT post_id FROM ${reports} WHERE post_id=? AND user_id=?`, [postId, userId]);
      if (!existing) fail(404, 'post_not_found');
      return true;
    }
    if (String(post.author_id) === userId) fail(403, 'report_own_post');
    const inserted = await insertOnce(tx, 'post_reports', ['post_id', 'user_id', 'reason', 'detail'], [postId, userId, reason, detail || null]);
    if (!inserted) return false;
    const [[row]] = await tx.execute(`SELECT COUNT(*) AS total FROM ${reports} WHERE post_id=?`, [postId]);
    if (Number(row.total) < reportHideThreshold) return false;
    await tx.execute(`UPDATE ${table(tx, 'posts')} SET report_hidden_at=${tx.now} WHERE id=?`, [postId]);
    return true;
  });
}
export async function notifyPostOwner(
  db,
  post,
  actorId,
  kind,
  commentId = null,
) {
  if (!post.notifications_enabled || String(post.author_id) === actorId) return;
  const eventKey =
    kind === 'like' ? `like:${post.id}:${actorId}` : `comment:${commentId}`;
  await insertOnce(
    db,
    'post_notifications',
    [
      'id',
      'recipient_id',
      'actor_id',
      'post_id',
      'kind',
      'comment_id',
      'event_key',
    ],
    [randomUUID(), post.author_id, actorId, post.id, kind, commentId, eventKey],
  );
}
async function unreadCounts(db, userId) {
  const unreadAnnouncements = `FROM ${table(db,'announcement_notifications')} n
    JOIN ${table(db,'post_announcements')} a ON a.post_id=n.post_id
    JOIN ${table(db,'posts')} p ON p.id=n.post_id
    WHERE n.recipient_id=? AND n.read_at IS NULL AND a.active=true AND a.directly_published=true AND p.deleted_at IS NULL AND p.report_hidden_at IS NULL`;
  const [[row]] = await db.execute(
    `SELECT
      (SELECT COUNT(*) FROM ${table(db, 'post_notifications')} n JOIN ${table(db, 'posts')} p ON p.id=n.post_id WHERE n.recipient_id=? AND n.read_at IS NULL AND p.deleted_at IS NULL AND p.report_hidden_at IS NULL) AS activity_count,
      (SELECT COUNT(*) ${unreadAnnouncements}) AS announcement_count,
      (SELECT n.id ${unreadAnnouncements} ORDER BY n.created_at DESC,n.id DESC LIMIT 1) AS latest_announcement_id`,
    [userId,userId,userId],
  );
  const unreadAnnouncementCount = Number(row.announcement_count);
  return {
    unreadCount: Number(row.activity_count) + unreadAnnouncementCount,
    unreadAnnouncementCount,
    latestUnreadAnnouncementId: row.latest_announcement_id,
  };
}
export async function readNotifications(db, userId, cursorValue) {
  const cursor = parseCursor(cursorValue);
  const params = [userId,userId];
  let after = '';
  if (cursor) {
    after = ' AND (n.created_at < ? OR (n.created_at = ? AND n.id < ?))';
    params.push(cursor.at, cursor.at, cursor.id);
  }
  const [rows] = await db.execute(
    `SELECT n.* FROM (
    SELECT n.id,n.post_id,n.kind,n.created_at,n.read_at,u.display_name,p.title,c.body AS comment_body
    FROM ${table(db, 'post_notifications')} n JOIN ${table(db, 'posts')} p ON p.id=n.post_id JOIN ${db.users} u ON u.id=n.actor_id
    LEFT JOIN ${table(db, 'comments')} c ON c.id=n.comment_id
    WHERE n.recipient_id=? AND p.deleted_at IS NULL AND p.report_hidden_at IS NULL
    UNION ALL
    SELECT n.id,n.post_id,'announcement' AS kind,n.created_at,n.read_at,u.display_name,p.title,p.body AS comment_body
    FROM ${table(db,'announcement_notifications')} n JOIN ${table(db,'post_announcements')} a ON a.post_id=n.post_id
    JOIN ${table(db,'posts')} p ON p.id=n.post_id JOIN ${db.users} u ON u.id=a.published_by
    WHERE n.recipient_id=? AND p.deleted_at IS NULL AND p.report_hidden_at IS NULL AND a.active=true AND a.directly_published=true
    ) n WHERE 1=1${after} ORDER BY n.created_at DESC,n.id DESC LIMIT 31`,
    params,
  );
  const items = rows
    .slice(0, 30)
    .map((row) => ({
      id: row.id,
      postId: row.post_id,
      kind: row.kind,
      actor: row.display_name,
      title: row.title,
      preview: row.comment_body
        ? [...row.comment_body].slice(0, 120).join('')
        : '',
      createdAt: new Date(row.created_at).toISOString(),
      read: !!row.read_at,
    }));
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > 30
        ? Buffer.from(
            JSON.stringify({ id: last.id, at: last.createdAt }),
          ).toString('base64url')
        : null,
    ...await unreadCounts(db, userId),
  };
}

export async function markNotificationRead(db,userId,id){
  return db.transaction(async tx=>{
    if(id){
      const [[item]]=await tx.execute(`SELECT n.id,'post_notifications' AS source FROM ${table(tx,'post_notifications')} n
        JOIN ${table(tx,'posts')} p ON p.id=n.post_id WHERE n.id=? AND n.recipient_id=? AND p.deleted_at IS NULL AND p.report_hidden_at IS NULL
        UNION ALL
        SELECT n.id,'announcement_notifications' AS source FROM ${table(tx,'announcement_notifications')} n
        JOIN ${table(tx,'post_announcements')} a ON a.post_id=n.post_id JOIN ${table(tx,'posts')} p ON p.id=n.post_id
        WHERE n.id=? AND n.recipient_id=? AND a.active=true AND a.directly_published=true AND p.deleted_at IS NULL AND p.report_hidden_at IS NULL`,[id,userId,id,userId]);
      if(!item)fail(404,'notification_not_found');
      await tx.execute(`UPDATE ${table(tx,item.source)} SET read_at=${tx.now} WHERE id=? AND recipient_id=?`,[id,userId]);
    }else{
      await tx.execute(`UPDATE ${table(tx,'post_notifications')} SET read_at=${tx.now} WHERE recipient_id=? AND read_at IS NULL`,[userId]);
      await tx.execute(`UPDATE ${table(tx,'announcement_notifications')} SET read_at=${tx.now} WHERE recipient_id=? AND read_at IS NULL
        AND post_id IN (SELECT a.post_id FROM ${table(tx,'post_announcements')} a JOIN ${table(tx,'posts')} p ON p.id=a.post_id WHERE a.active=true AND a.directly_published=true AND p.deleted_at IS NULL AND p.report_hidden_at IS NULL)`,[userId]);
    }
    return unreadCounts(tx,userId);
  });
}

export async function markAnnouncementsRead(db, userId, postIds) {
  const placeholders = postIds.map(() => '?').join(',');
  return db.transaction(async tx => {
    await tx.execute(
      `UPDATE ${table(tx,'announcement_notifications')} SET read_at=${tx.now}
      WHERE recipient_id=? AND read_at IS NULL AND post_id IN (${placeholders})
      AND post_id IN (
        SELECT a.post_id FROM ${table(tx,'post_announcements')} a
        JOIN ${table(tx,'posts')} p ON p.id=a.post_id
        WHERE a.active=true AND a.directly_published=true AND p.deleted_at IS NULL AND p.report_hidden_at IS NULL
      )`,
      [userId, ...postIds],
    );
    return unreadCounts(tx, userId);
  });
}

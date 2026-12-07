import { randomUUID } from 'node:crypto';
import { currentSession } from '../auth/session.mjs';
import { handleAdminRequest } from '../admin/memberships.mjs';
import { campusCatalog,canClassify } from './campus.mjs';
import { readJson } from '../http/read-json.mjs';
import {
  createPost,
  fail,
  insertOnce,
  readPosts,
  requirePost,
  table,
} from './repository.mjs';
import {
  categories,
  isId,
  isRequestId,
  normalizeBody,
  parseCursor,
  parsePost,
  textLength,
} from './validation.mjs';
import { sanitizeImage } from './storage.mjs';
import {
  changeOwnPost,
  lockPost,
  notifyPostOwner,
  reportPost,
  readNotifications,
  markNotificationRead,
  markAnnouncementsRead,
} from './post-options.mjs';

const result = (body, status = 200) => ({ status, body });
const reportReasons = ['spam', 'harassment', 'adult_content', 'personal_information', 'other'];
let activeUploads = 0;
async function inputOf(request, maxBytes = 32000) {
  const parsed = await readJson(request, maxBytes);
  if (
    !parsed.input ||
    typeof parsed.input !== 'object' ||
    Array.isArray(parsed.input)
  )
    fail(parsed.status ?? 400, parsed.body?.error ?? 'invalid_input');
  return parsed.input;
}
async function comments(db, postId, userId, cursor, storage) {
  const after = parseCursor(cursor);
  const params = [userId, postId];
  let condition = '';
  if (after) {
    condition = ' AND (c.created_at > ? OR (c.created_at = ? AND c.id > ?))';
    params.push(after.at, after.at, after.id);
  }
  const [rows] = await db.execute(
    `SELECT c.id,c.parent_id,c.body,c.created_at,c.author_id,u.display_name,u.avatar_object_path,
    (SELECT COUNT(*) FROM ${table(db, 'comment_likes')} l WHERE l.comment_id=c.id) AS like_count,
    EXISTS(SELECT 1 FROM ${table(db, 'comment_likes')} l WHERE l.comment_id=c.id AND l.user_id=?) AS liked
    FROM ${table(db, 'comments')} c JOIN ${db.users} u ON u.id=c.author_id WHERE c.post_id=?${condition} ORDER BY c.created_at,c.id LIMIT 101`,
    params,
  );
  const items = await Promise.all(rows.slice(0, 100).map(async (c) => ({
    id: c.id,
    author: c.display_name,
    avatarUrl: await storage.avatarUrl?.(c.avatar_object_path),
    authorId: String(c.author_id),
    body: c.body,
    parentId: c.parent_id,
    createdAt: new Date(c.created_at).getTime(),
    liked: !!c.liked,
    likeCount: Number(c.like_count),
  })));
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > 100
        ? Buffer.from(
            JSON.stringify({
              id: last.id,
              at: new Date(last.createdAt).toISOString(),
            }),
          ).toString('base64url')
        : null,
  };
}

export function createCommunityHandler(storage) {
  return async (request, db) => {
    const session = await currentSession(request, db);
    if (session.status !== 200) return session;
    const user = session.body.user;
    const url = new URL(request.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);
    const method = request.method;
    try {
      if (parts[1] === 'admin') return await handleAdminRequest(request, db, user, url);
      const readAnnouncements = method === 'PUT' && url.pathname === '/community/notifications/announcements/read';
      const personalReadState=method==='PUT'&&parts[1]==='notifications'&&
        (parts.length===3&&parts[2]==='read'||parts.length===4&&isId(parts[2])&&parts[3]==='read'||readAnnouncements);
      if(user.role==='admin'&&method!=='GET'&&!personalReadState)fail(403,'community_read_only');
      if (parts[1] === 'notifications') {
        if (parts.length === 2 && method === 'GET')
          return result(
            await readNotifications(
              db,
              user.id,
              url.searchParams.get('cursor'),
            ),
          );
        if (method === 'PUT' && parts[2] === 'read' && parts.length === 3) {
          return result(await markNotificationRead(db,user.id));
        }
        if (readAnnouncements) {
          const { postIds } = await inputOf(request);
          if (!Array.isArray(postIds) || !postIds.length || postIds.length > 100 || !postIds.every(isId)) {
            fail(400, 'invalid_announcement_read');
          }
          return result(await markAnnouncementsRead(db, user.id, [...new Set(postIds)]));
        }
        if (
          method === 'PUT' &&
          parts.length === 4 &&
          isId(parts[2]) &&
          parts[3] === 'read'
        ) {
          return result(await markNotificationRead(db,user.id,parts[2]));
        }
        return result({ error: 'not_found' }, 404);
      }
      if (parts[1] === 'catalog' && parts.length === 2 && method === 'GET') {
        const {campuses,faculties,programs,campusFaculties}=await campusCatalog(db);
        return result({
          campuses,
          faculties,
          programs,
          campusFaculties,
          mediaEnabled: storage.ready,
          canClassify: await canClassify(db,user.id),
          readOnly:user.role==='admin',
        });
      }
      if (parts[1] === 'media' && parts.length === 2 && method === 'POST') {
        if (!storage.ready) fail(503, 'media_not_configured');
        if (activeUploads >= 2) fail(429, 'upload_busy');
        activeUploads++;
        try {
          const [[quota]] = await db.execute(
            `SELECT COUNT(*) AS total FROM ${table(db, 'post_media')} WHERE owner_id=? AND post_id IS NULL`,
            [user.id],
          );
          if (Number(quota.total) >= 16) fail(429, 'upload_limit');
          const input = await inputOf(request, 7_100_000);
          const image = await sanitizeImage(input.base64);
          const id = randomUUID();
          const path = `${user.id}/${id}.webp`;
          await storage.upload(path, image.data);
          try {
            await db.execute(
              `INSERT INTO ${table(db, 'post_media')} (id,owner_id,object_path,width,height) VALUES (?,?,?,?,?)`,
              [id, user.id, path, image.width, image.height],
            );
          } catch (error) {
            await storage.remove(path).catch(() => {});
            throw error;
          }
          return result({ id, width: image.width, height: image.height }, 201);
        } finally {
          activeUploads--;
        }
      }
      if (['posts','announcements'].includes(parts[1]) && parts.length === 2) {
        if (method === 'GET') {
          const p = url.searchParams;
          const limit = Number(p.get('limit') ?? 20);
          if (
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > 30 ||
            (p.has('category') && !categories.includes(p.get('category'))) ||
            (p.has('facultyId') && !isId(p.get('facultyId'))) ||
            (p.has('programId') && !isId(p.get('programId'))) ||
            (p.has('since') && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(p.get('since')) || !Number.isFinite(Date.parse(p.get('since'))) || new Date(p.get('since')).toISOString()!==p.get('since'))) ||
            (p.get('q')?.length ?? 0) > 120
          )
            fail(400, 'invalid_filter');
          return result(
            await readPosts(
              db,
              user.id,
              {
                limit,
                announcements:parts[1]==='announcements',
                since:p.get('since'),
                cursor: p.get('cursor'),
                category: p.get('category'),
                q: p.get('q'),
                facultyId: p.get('facultyId'),
                programId: p.get('programId'),
                saved: p.get('saved') === '1',
                authorId: p.get('mine') === '1' ? user.id : null,
              },
              storage,
            ),
          );
        }
        if (method === 'POST') {
          const input = parsePost(await inputOf(request), { announcement: parts[1] === 'announcements' });
          if (!input) fail(400, 'invalid_post');
          return result(
            { item: await createPost(db, user, input, storage) },
            201,
          );
        }
      }
      if (
        parts[1] === 'comments' &&
        parts.length === 4 &&
        parts[3] === 'like' &&
        ['PUT', 'DELETE'].includes(method)
      ) {
        if (!isId(parts[2])) fail(400, 'invalid_id');
        await db.transaction(async tx => {
          const [[comment]] = await tx.execute(
            `SELECT c.id FROM ${table(tx, 'comments')} c JOIN ${table(tx, 'posts')} p ON p.id=c.post_id
            WHERE c.id=? AND p.deleted_at IS NULL AND p.report_hidden_at IS NULL FOR UPDATE`,
            [parts[2]],
          );
          if (!comment) fail(404, 'comment_not_found');
          if (method === 'PUT')
            await insertOnce(tx, 'comment_likes', ['comment_id', 'user_id'], [parts[2], user.id]);
          else
            await tx.execute(
              `DELETE FROM ${table(tx, 'comment_likes')} WHERE comment_id=? AND user_id=?`,
              [parts[2], user.id],
            );
        });
        return result({ liked: method === 'PUT' });
      }
      if (parts[1] !== 'posts' || parts.length < 3 || parts.length > 4)
        return result({ error: 'not_found' }, 404);
      const postId = parts[2];
      if (!isId(postId)) fail(400, 'invalid_id');
      if (parts.length === 3 && method === 'DELETE') {
        await changeOwnPost(db, user, postId);
        return result({ id: postId, status: 'deleted' });
      }
      if (parts[3] === 'notifications' && method === 'PUT') {
        const input = await inputOf(request);
        if (typeof input.enabled !== 'boolean')
          fail(400, 'invalid_notification_preference');
        await changeOwnPost(db, user, postId, input.enabled);
        return result({
          item: (await readPosts(db, user.id, { id: postId }, storage))
            .items[0],
        });
      }
      if (parts.length === 3 && method === 'GET') {
        const { items: [item] } = await readPosts(db, user.id, { id: postId, includeHidden: user.role === 'admin' }, storage);
        if (!item) fail(404, 'post_not_found');
        return result({ item });
      }
      const action = parts[3];
      if (action === 'report' && method === 'PUT') {
        // Older clients submitted the report without a JSON payload.
        const input = request.headers['content-type'] ? await inputOf(request) : {};
        const reason = input.reason ?? null;
        const detail = normalizeBody(input.detail);
        if (Object.keys(input).some(key => key !== 'reason' && key !== 'detail') ||
            (reason !== null && !reportReasons.includes(reason)) ||
            (input.detail != null && typeof input.detail !== 'string') ||
            textLength(detail) > 500 || detail.includes('\0') || (detail && !reason)) {
          fail(400, 'invalid_report_reason');
        }
        const hidden = await reportPost(db, postId, user.id, reason, detail);
        if (hidden) return result({ hidden: true });
        const { items: [item] } = await readPosts(db, user.id, { id: postId }, storage);
        return result(item ? { item } : { hidden: true });
      }
      await requirePost(db, postId, user.role === 'admin' && action === 'comments' && method === 'GET');
      if (
        ['like', 'bookmark'].includes(action) &&
        ['PUT', 'DELETE'].includes(method)
      ) {
        const name = {
          like: 'post_likes',
          bookmark: 'post_bookmarks',
        }[action];
        await db.transaction(async (tx) => {
          const post = await lockPost(tx, postId);
          if (post.deleted_at || post.report_hidden_at) fail(404, 'post_not_found');
          if (method === 'PUT') {
            const inserted = await insertOnce(
              tx,
              name,
              ['post_id', 'user_id'],
              [postId, user.id],
            );
            if (action === 'like' && inserted)
              await notifyPostOwner(tx, post, user.id, 'like');
          } else {
            await tx.execute(
              `DELETE FROM ${table(tx, name)} WHERE post_id=? AND user_id=?`,
              [postId, user.id],
            );
            if (action === 'like')
              await tx.execute(
                `DELETE FROM ${table(tx, 'post_notifications')} WHERE event_key=? AND recipient_id=?`,
                [`like:${postId}:${user.id}`, post.author_id],
              );
          }
        });
        return result({
          item: (await readPosts(db, user.id, { id: postId }, storage))
            .items[0],
        });
      }
      if (action === 'comments' && method === 'GET')
        return result(
          await comments(db, postId, user.id, url.searchParams.get('cursor'), storage),
        );
      if (action === 'comments' && method === 'POST') {
        const input = await inputOf(request);
        const body = normalizeBody(input.body);
        if (
          !body ||
          textLength(body) > 2000 ||
          !isRequestId(input.clientRequestId) ||
          (input.parentId != null && !isId(input.parentId))
        )
          fail(400, 'invalid_comment');
        await db.transaction(async (tx) => {
          const post = await lockPost(tx, postId);
          if (post.deleted_at || post.report_hidden_at) fail(404, 'post_not_found');
          if (input.parentId) {
            const [[parent]] = await tx.execute(
              `SELECT id FROM ${table(tx, 'comments')} WHERE id=? AND post_id=? AND parent_id IS NULL`,
              [input.parentId, postId],
            );
            if (!parent) fail(400, 'invalid_reply');
          }
          const inserted = await insertOnce(
            tx,
            'comments',
            [
              'id',
              'post_id',
              'author_id',
              'body',
              'parent_id',
              'client_request_id',
            ],
            [
              randomUUID(),
              postId,
              user.id,
              body,
              input.parentId ?? null,
              input.clientRequestId,
            ],
          );
          const [[saved]] = await tx.execute(
            `SELECT id,post_id,body,parent_id FROM ${table(tx, 'comments')} WHERE author_id=? AND client_request_id=?`,
            [user.id, input.clientRequestId],
          );
          if (
            saved.post_id !== postId ||
            saved.body !== body ||
            saved.parent_id !== (input.parentId ?? null)
          )
            fail(409, 'request_conflict');
          if (inserted)
            await notifyPostOwner(tx, post, user.id, 'comment', saved.id);
        });
        const [[saved]] = await db.execute(
          `SELECT id FROM ${table(db, 'comments')} WHERE author_id=? AND client_request_id=?`,
          [user.id, input.clientRequestId],
        );
        return result({ id: saved.id }, 201);
      }
      return result({ error: 'not_found' }, 404);
    } catch (error) {
      if (error.message === 'invalid_cursor')
        return result({ error: 'invalid_cursor' }, 400);
      if (error.publicError)
        return result({ error: error.publicError }, error.status);
      console.error('Community request failed:', error.code ?? error.name);
      return result({ error: 'community_unavailable' }, 503);
    }
  };
}

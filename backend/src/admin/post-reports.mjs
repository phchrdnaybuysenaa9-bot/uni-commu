import { fail, table } from '../community/repository.mjs';
import { parseCursor } from '../community/validation.mjs';
import { auditAdmin, lockAdmin } from './common.mjs';

export async function readPostReports(db, params) {
  const status = params.get('status') ?? 'pending';
  if (status !== 'pending' && status !== 'reviewed') fail(400, 'invalid_report_filter');
  const cursor = parseCursor(params.get('cursor'));
  const where = [status === 'pending' ? 'r.reviewed_at IS NULL' : 'r.reviewed_at IS NOT NULL'];
  const values = [];
  if (cursor) {
    where.push('(r.created_at < ? OR (r.created_at = ? AND r.id < ?))');
    values.push(cursor.at, cursor.at, cursor.id);
  }
  const limit = 20;
  const [rows] = await db.execute(
    `SELECT r.id,r.post_id,r.reason,r.detail,r.created_at,r.reviewed_at,p.title,p.deleted_at,p.report_hidden_at,u.display_name
    FROM ${table(db, 'post_reports')} r
    JOIN ${table(db, 'posts')} p ON p.id=r.post_id
    JOIN ${db.users} u ON u.id=p.author_id
    WHERE ${where.join(' AND ')} ORDER BY r.created_at DESC,r.id DESC LIMIT ?`,
    [...values, limit + 1],
  );
  const items = rows.slice(0, limit).map(row => ({
    id: row.id,
    postId: row.post_id,
    title: row.deleted_at ? null : row.title,
    author: row.deleted_at ? null : row.display_name,
    reason: row.reason,
    detail: row.detail,
    createdAt: new Date(row.created_at).toISOString(),
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
    hiddenByReports: !row.deleted_at && !!row.report_hidden_at,
  }));
  const last = items.at(-1);
  const nextCursor = rows.length > limit
    ? Buffer.from(JSON.stringify({ at: last.createdAt, id: last.id })).toString('base64url')
    : null;
  return { items, nextCursor };
}

export async function setPostReportReviewed(db, adminId, id, reviewed) {
  if (typeof reviewed !== 'boolean') fail(400, 'invalid_report_review');
  return db.transaction(async tx => {
    await lockAdmin(tx, adminId);
    const [[report]] = await tx.execute(
      `SELECT reviewed_at FROM ${table(tx, 'post_reports')} WHERE id=? FOR UPDATE`,
      [id],
    );
    if (!report) fail(404, 'report_not_found');
    if (Boolean(report.reviewed_at) !== reviewed) {
      await tx.execute(
        `UPDATE ${table(tx, 'post_reports')} SET reviewed_at=${reviewed ? tx.now : 'NULL'} WHERE id=?`,
        [id],
      );
      await auditAdmin(tx, adminId, 'report.review', 'post_report', id, { reviewed: !reviewed }, { reviewed });
    }
    return { id, reviewed };
  });
}

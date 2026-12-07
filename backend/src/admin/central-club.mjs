import {normalizeUniversityEmail} from '../auth/university-email.mjs';
import {CLUB_ID} from '../community/campus.mjs';
import {table,fail,insertOnce} from '../community/repository.mjs';
import {auditAdmin} from './common.mjs';

// Explicit maintenance for ONE previously approved account, never all clubs.
// Keeps legacy membership rows and their approver/date for historical reference.
export async function adoptCentralClub(db,emailInput){
  const email=normalizeUniversityEmail(emailInput);
  if(!email)fail(400,'university_email_required');
  return db.transaction(async tx=>{
    const [[user]]=await tx.execute(`SELECT id,role,email_verified_at FROM ${tx.users} WHERE email=? FOR UPDATE`,[email]);
    if(!user?.email_verified_at||user.role!=='department')fail(409,'approved_club_account_required');
    const [existing]=await tx.execute(`SELECT user_id FROM ${table(tx,'organization_members')} WHERE user_id=? AND organization_id=?`,[user.id,CLUB_ID]);
    if(existing.length)return {changed:false};
    const [[approval]]=await tx.execute(`SELECT m.organization_id,m.approved_by,m.approved_at
      FROM ${table(tx,'organization_members')} m JOIN ${table(tx,'organizations')} o ON o.id=m.organization_id
      JOIN ${tx.users} a ON a.id=m.approved_by WHERE m.user_id=? AND o.kind='student_club'
      AND a.role='admin' AND a.email_verified_at IS NOT NULL ORDER BY m.approved_at,m.organization_id LIMIT 1`,[user.id]);
    if(!approval)fail(409,'approved_club_account_required');
    await insertOnce(tx,'organization_members',['organization_id','user_id','approved_by','approved_at'],[CLUB_ID,user.id,approval.approved_by,approval.approved_at]);
    await tx.execute(`DELETE FROM ${tx.sessions} WHERE user_id=?`,[user.id]);
    await auditAdmin(tx,approval.approved_by,'club.centralize','user',user.id,
      {legacyOrganizationId:approval.organization_id},{centralOrganizationId:CLUB_ID,legacyRetained:true});
    return {changed:true};
  });
}

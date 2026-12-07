import {fail} from '../community/repository.mjs';

// A bounded directory of privileged accounts, available only behind the admin gate.
// Return an explicit projection: never password, OTP, session or other auth columns.
export async function readRoleMembers(db,params){
  const role=params.get('role')??'';
  const q=(params.get('q')??'').normalize('NFC').trim();
  const after=params.get('after')??'';
  const rawLimit=params.get('limit')??'25';
  if(!['','admin','department'].includes(role)||[...q].length>120||/[\x00-\x1f\x7f]/.test(q)
    ||!/^([1-9]|[1-4]\d|50)$/.test(rawLimit)
    ||after&&(!/^[1-9]\d{0,18}$/.test(after)||BigInt(after)>9223372036854775807n))fail(400,'invalid_member_filter');
  const where=["role IN ('admin','department')"],values=[];
  if(role){where.push('role=?');values.push(role);}
  if(q){
    where.push("(LOWER(email) LIKE ? ESCAPE '!' OR LOWER(display_name) LIKE ? ESCAPE '!')");
    const pattern=`%${q.toLowerCase().replace(/[!%_]/g,'!$&')}%`;
    values.push(pattern,pattern);
  }
  if(after){where.push('id>?');values.push(after);}
  const limit=Number(rawLimit);
  const [rows]=await db.execute(`SELECT id,email,display_name,role,email_verified_at FROM ${db.users}
    WHERE ${where.join(' AND ')} ORDER BY id LIMIT ?`,[...values,limit+1]);
  const items=rows.slice(0,limit).map(user=>({id:String(user.id),email:user.email,name:user.display_name,role:user.role,verified:!!user.email_verified_at}));
  return {items,nextCursor:rows.length>limit?items.at(-1).id:null};
}

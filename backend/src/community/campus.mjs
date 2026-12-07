// The pilot serves RMUTP's North Bangkok campus only. Membership is central;
// faculty labels describe a post, never a student's or moderator's affiliation.
export const CAMPUS_NAME = 'ศูนย์พระนครเหนือ';
export const CLUB_ID = 'c60b35a8-4279-4f78-8821-000000000002';
export const SCIENCE_FACULTY = 'คณะวิทยาศาสตร์และเทคโนโลยี';
export const SCIENCE_PROGRAMS = [
  'วิทยาการคอมพิวเตอร์',
  'วิทยาศาสตร์และเทคโนโลยีสิ่งแวดล้อม',
  'วัสดุศาสตร์อุตสาหกรรม',
  'วิทยาการข้อมูลและเทคโนโลยีสารสนเทศ',
];
const table = (db, name) => `${db.dialect === 'postgres' ? 'unicommu.' : ''}${name}`;

export async function campusCatalog(db) {
  const [campuses] = await db.execute(`SELECT id,name FROM ${table(db,'campuses')} WHERE name=?`, [CAMPUS_NAME]);
  const [faculties] = await db.execute(`SELECT f.id,f.name FROM ${table(db,'faculties')} f
    JOIN ${table(db,'campus_faculties')} cf ON cf.faculty_id=f.id JOIN ${table(db,'campuses')} c ON c.id=cf.campus_id
    WHERE c.name=? AND f.name=? ORDER BY f.id`, [CAMPUS_NAME, SCIENCE_FACULTY]);
  const facultyIds=faculties.map(f=>f.id);
  const [programs] = facultyIds.length ? await db.execute(`SELECT id,name,faculty_id FROM ${table(db,'programs')}
    WHERE faculty_id=? AND name IN (${SCIENCE_PROGRAMS.map(() => '?').join(',')})`,
    [facultyIds[0], ...SCIENCE_PROGRAMS]) : [[]];
  programs.sort((a, b) => SCIENCE_PROGRAMS.indexOf(a.name) - SCIENCE_PROGRAMS.indexOf(b.name));
  return {campuses,faculties,programs,campusFaculties:campuses.flatMap(c=>facultyIds.map(faculty_id=>({campus_id:c.id,faculty_id})))};
}

export async function canClassify(db,userId,{lock=false}={}) {
  const [[user]]=await db.execute(`SELECT role,email_verified_at FROM ${db.users} WHERE id=?${lock?' FOR UPDATE':''}`,[userId]);
  if(!user?.email_verified_at)return false;
  if(user.role!=='department')return false;
  const [members]=await db.execute(`SELECT user_id FROM ${table(db,'organization_members')} WHERE user_id=? AND organization_id=?${lock?' FOR UPDATE':''}`,[userId,CLUB_ID]);
  return members.length>0;
}

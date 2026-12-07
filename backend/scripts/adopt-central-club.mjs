import {createDatabase} from '../src/database/connection.mjs';
import {adoptCentralClub} from '../src/admin/central-club.mjs';
const db=createDatabase(process.env);
try{
  if(process.argv.length!==3)throw new Error('Usage: node --env-file-if-exists=.env scripts/adopt-central-club.mjs member@rmutp.ac.th');
  const result=await adoptCentralClub(db,process.argv[2]);
  console.log(result.changed?'Central club access added to the specified approved account; legacy memberships retained.':'Specified account already has central club access.');
}catch(error){console.error(error.publicError??'Central club adoption failed.');process.exitCode=1;}
finally{await db.close();}

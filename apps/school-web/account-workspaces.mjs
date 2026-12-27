import {marketerForUser} from "./marketers.mjs";
const deny=(message,status=403)=>Object.assign(new Error(message),{status});
const scope=(value)=>String(value||"").trim();
function validUser(user){
  if(!user?.id||!user?.email) throw deny("Authentication required.",401);
}
// Each entry point exposes only its own role and authorized records. A URL or
// header selects a context, never grants access; the actual invitation and
// authenticated user ID/email determine marketer entitlement.
export async function requireMarketerWorkspace(db,user,workspace,isOwnerEmail=()=>false){
  validUser(user);
  if(scope(workspace)!=="marketer"||isOwnerEmail(user.email)) throw deny("Active marketer invitation required.");
  const marketer=await marketerForUser(db,user);
  if(marketer?.status!=="active") throw deny("Active marketer invitation required.");
  return marketer;
}
export async function resolveWorkspaceAccount(db,user,{workspace="",schoolId=""}={},isOwnerEmail=()=>false){
  validUser(user);
  workspace=scope(workspace);schoolId=scope(schoolId);
  if(workspace&&!["school","marketer"].includes(workspace)) throw deny("Choose a valid workspace.",400);
  if(workspace==="marketer"&&schoolId) throw deny("Choose either a school or marketer workspace.",400);
  if(workspace==="marketer"){
    const marketer=await requireMarketerWorkspace(db,user,workspace,isOwnerEmail);
    // Do not return school memberships, even when the same login also owns schools.
    return {user:{id:user.id,email:user.email,role:"marketer",name:marketer.full_name},school:null,workspaces:[]};
  }
  if(isOwnerEmail(user.email)) return {user:{id:user.id,email:user.email,role:"platform_owner"},school:null,workspaces:[]};
  // School sign-in never discovers or returns marketer accounts.
  const membership=await db.query(`SELECT s.id,s.name,su.role FROM school_users su JOIN schools s ON s.id=su.school_id
    WHERE su.auth_user_id=$1 AND s.status='active' ORDER BY su.created_at,s.id`,[user.id]);
  const schools=membership.rows;
  const workspaces=schools.map(s=>({kind:"school",id:s.id,name:s.name,role:s.role}));
  const selected=schoolId?schools.find(s=>s.id===schoolId):schools[0];
  if(!selected) throw deny("This account is not connected to the selected active school.");
  // Recheck scope when returning the full school configuration, including any
  // concurrent removal of the membership or suspension of the school.
  const row=(await db.query(`SELECT su.role,s.id,s.name,s.slug,s.current_academic_year,s.current_term,s.pass_mark,s.grade_scale,s.school_type,s.status,
    s.trial_status,s.trial_started_at,s.trial_ends_at,s.address,s.contact_email,s.contact_phone,s.principal_name,s.logo_data_url
    FROM school_users su JOIN schools s ON s.id=su.school_id
    WHERE su.auth_user_id=$1 AND s.id=$2 AND s.status='active'`,[user.id,selected.id])).rows[0];
  if(!row) throw deny("This school workspace is no longer available.");
  return {user:{id:user.id,email:user.email,role:row.role},school:{
    id:row.id,name:row.name,slug:row.slug,academicYear:row.current_academic_year,term:row.current_term,passMark:Number(row.pass_mark),
    gradeScale:row.grade_scale,schoolType:row.school_type,status:row.status,trialStatus:row.trial_status,trialStartedAt:row.trial_started_at,
    trialEndsAt:row.trial_ends_at,address:row.address,contactEmail:row.contact_email,contactPhone:row.contact_phone,principalName:row.principal_name,logoDataUrl:row.logo_data_url
  },workspaces};
}
export async function requireSchoolMembership(db,user,{workspace="",schoolId=""}={}){
  validUser(user);
  workspace=scope(workspace);schoolId=scope(schoolId);
  if(workspace&&workspace!=="school") throw deny("Switch to an authorized school workspace first.");
  // A dual-role account must explicitly select a school. Existing single-role
  // school accounts keep their default membership behavior for compatibility.
  const result=await db.query(`SELECT su.school_id,su.role,s.name FROM school_users su JOIN schools s ON s.id=su.school_id
    WHERE su.auth_user_id=$1 AND s.status='active'
      AND ($2::text IS NULL OR s.id::text=$2)
      AND ($2::text IS NOT NULL OR NOT EXISTS (SELECT 1 FROM platform_marketers m WHERE m.auth_user_id=su.auth_user_id AND m.status='active'))
    ORDER BY su.created_at,s.id LIMIT 1`,[user.id,schoolId||null]);
  if(!result.rows[0]) throw deny("Select a school this account is authorized to access.");
  return {...user,...result.rows[0]};
}

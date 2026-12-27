import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {resolveWorkspaceAccount,requireSchoolMembership,requireMarketerWorkspace} from "../account-workspaces.mjs";
import {createMarketer,acceptMarketer,submitReferral,reviewReferral,commissionRowsSql} from "../marketers.mjs";
import {createAnnualQuote,recordAnnualInstallment} from "../annual-billing.mjs";

const user={id:"shared-user",email:"shared@example.test"};
const owner={id:"platform-owner",email:"owner@example.test"};
const isOwner=v=>v===owner.email;
test("workspace selection never trusts an unauthorized supplied school ID or marketer context",async()=>{
  const queries=[];
  const db={query:async(sql,params)=>{
    queries.push(sql);
    assert.equal(params[0],user.id);
    if(sql.includes("platform_marketers WHERE auth_user_id")) return {rows:[{id:"marketer",full_name:"Shared",status:"active"}]};
    if(sql.includes("s.id=$2")) return {rows:[{id:"allowed",name:"My school",role:"owner",pass_mark:50}]};
    return {rows:[{id:"allowed",name:"My school",role:"owner"}]};
  }};
  const a=await resolveWorkspaceAccount(db,user);
  assert.equal(a.school.id,"allowed");
  assert.deepEqual(a.workspaces.map(w=>w.kind),["school"]);
  assert.ok(queries.every(sql=>!sql.includes("platform_marketers")));
  queries.length=0;
  const m=await resolveWorkspaceAccount(db,user,{workspace:"marketer"});
  assert.equal(m.school,null);assert.equal(m.user.role,"marketer");
  assert.deepEqual(m.workspaces,[]);
  assert.ok(queries.every(sql=>!sql.includes("school_users")));
  await assert.rejects(()=>requireMarketerWorkspace(db,user,"school"),{status:403});
  await assert.rejects(()=>requireMarketerWorkspace(db,user,""),{status:403});
  await assert.rejects(()=>resolveWorkspaceAccount(db,user,{workspace:"school",schoolId:"wrong"}),{status:403});
  await assert.rejects(()=>resolveWorkspaceAccount(db,user,{workspace:"marketer",schoolId:"allowed"}),{status:400});
  await assert.rejects(()=>requireSchoolMembership(db,user,{workspace:"marketer",schoolId:"allowed"}),{status:403});
  await assert.rejects(()=>resolveWorkspaceAccount(db,user,{workspace:"platform_owner"}),{status:400});
  await assert.rejects(()=>resolveWorkspaceAccount(db,owner,{workspace:"marketer"},isOwner),{status:403});
});

test("embedded PostgreSQL: one email, independent access, branch self-referrals and recurring commission",{skip:!process.env.PGLITE_TEST_MODULE},async()=>{
  const mod=pathToFileURL(process.env.PGLITE_TEST_MODULE);
  const {PGlite}=await import(mod.href);
  const {pgcrypto}=await import(new URL("./contrib/pgcrypto.js",mod).href);
  const db=new PGlite({extensions:{pgcrypto}});
  const schema=await readFile(new URL("../database/schema.sql",import.meta.url),"utf8");
  const runner=x=>({query:async(sql,params=[])=>{const r=await x.query(sql,params);return {...r,rowCount:r.rows.length||r.affectedRows||0};}});
  const q=runner(db),tx=fn=>db.transaction(x=>fn(runner(x)));
  const school=async(name,status="active")=>(await q.query("INSERT INTO schools(name,slug,status) VALUES($1,$1,$2) RETURNING id",[name,status])).rows[0].id;
  const membership=(schoolId,u=user)=>q.query("INSERT INTO school_users(school_id,auth_user_id,role) VALUES($1,$2,'owner')",[schoolId,u.id]);
  try{
    await db.exec(schema);await db.exec(schema);
    const a=await school("A"),b=await school("B"),c=await school("C"),outlet=await school("Outlet"),pending=await school("Pending","pending");
    await membership(a);
    const schoolOnly={id:"school-only",email:"schoolonly@example.test"};
    await membership(a,schoolOnly);
    await assert.rejects(()=>resolveWorkspaceAccount(q,schoolOnly,{workspace:"marketer"}),{status:403});
    await assert.rejects(()=>requireMarketerWorkspace(q,schoolOnly,"marketer"),{status:403});
    const invite=await tx(cl=>createMarketer(cl,{name:"Shared",email:user.email},owner,isOwner));
    await assert.rejects(()=>tx(cl=>createMarketer(cl,{name:"Owner",email:owner.email},owner,isOwner)),{status:403});
    assert.equal((await resolveWorkspaceAccount(q,user)).workspaces.length,1);
    await assert.rejects(()=>resolveWorkspaceAccount(q,user,{workspace:"marketer"}),{status:403});
    await assert.rejects(()=>requireMarketerWorkspace(q,user,"marketer"),{status:403});
    await tx(cl=>acceptMarketer(cl,invite.token,user,isOwner));
    await assert.rejects(()=>tx(cl=>acceptMarketer(cl,invite.token,user,isOwner)),{status:403});
    const account=await resolveWorkspaceAccount(q,user);
    assert.equal(account.user.role,"owner");assert.equal(account.school.id,a);
    assert.deepEqual(account.workspaces.map(w=>w.kind),["school"]);
    assert.equal(JSON.stringify(account).includes(invite.id),false);
    assert.equal((await requireMarketerWorkspace(q,user,"marketer")).id,invite.id);
    await assert.rejects(()=>requireMarketerWorkspace(q,user,"school"),{status:403});
    await assert.rejects(()=>requireMarketerWorkspace(q,{...user,email:"incorrect@example.test"},"marketer"),{status:403});
    const m=await resolveWorkspaceAccount(q,user,{workspace:"marketer"});
    assert.equal(m.user.role,"marketer");assert.equal(m.school,null);assert.deepEqual(m.workspaces,[]);
    assert.equal((await resolveWorkspaceAccount(q,user,{workspace:"school",schoolId:a})).school.id,a);
    await assert.rejects(()=>resolveWorkspaceAccount(q,user,{workspace:"school",schoolId:b}),{status:403});
    await assert.rejects(()=>requireSchoolMembership(q,user),{status:403});
    await assert.rejects(()=>requireSchoolMembership(q,user,{workspace:"school",schoolId:b}),{status:403});
    await assert.rejects(()=>requireSchoolMembership(q,user,{workspace:"marketer",schoolId:a}),{status:403});
    assert.equal((await requireSchoolMembership(q,user,{workspace:"school",schoolId:a})).school_id,a);
    await q.query("UPDATE platform_marketers SET status='disabled' WHERE id=$1",[invite.id]);
    assert.equal((await resolveWorkspaceAccount(q,user)).workspaces.length,1);
    assert.equal((await requireSchoolMembership(q,user)).school_id,a);
    await assert.rejects(()=>resolveWorkspaceAccount(q,user,{workspace:"marketer"}),{status:403});
    await assert.rejects(()=>requireMarketerWorkspace(q,user,"marketer"),{status:403});
    await q.query("UPDATE platform_marketers SET status='active' WHERE id=$1",[invite.id]);
    const marketerOnly={id:"another-user",email:"another@example.test"};
    const otherInvite=await tx(cl=>createMarketer(cl,{name:"Other",email:marketerOnly.email},owner,isOwner));
    await tx(cl=>acceptMarketer(cl,otherInvite.token,marketerOnly,isOwner));
    await assert.rejects(()=>resolveWorkspaceAccount(q,marketerOnly),{status:403});
    assert.equal((await resolveWorkspaceAccount(q,marketerOnly,{workspace:"marketer"})).user.role,"marketer");
    await assert.rejects(()=>requireSchoolMembership(q,marketerOnly,{schoolId:a}),{status:403});
    const group=(await q.query("INSERT INTO school_branch_groups(name,owner_school_id) VALUES('Group',$1) RETURNING id",[a])).rows[0].id;
    await q.query("INSERT INTO school_branch_members(school_id,group_id) VALUES($1,$3),($2,$3)",[a,outlet,group]);
    await q.query("INSERT INTO school_onboarding(school_id,administrator_name,administrator_email) VALUES($1,'Shared',$2)",[pending,user.email]);
    async function approve(id,name){
      const ref=await tx(cl=>submitReferral(cl,{id:invite.id},{schoolName:name}));
      return tx(cl=>reviewReferral(cl,{referralId:ref.id,schoolId:id,action:"approve",reason:"Verified"},owner));
    }
    await assert.rejects(()=>approve(a,"Own school"),/Self-referrals/);
    await assert.rejects(()=>approve(outlet,"Own outlet"),/Self-referrals/);
    await assert.rejects(()=>approve(pending,"Pending own school"),/Self-referrals/);
    await approve(b,"Independent school B");
    await approve(c,"Independent school C");
    const quote=await tx(cl=>createAnnualQuote(cl,{schoolId:b,studentCount:100,discountBututs:0,installments:2,reference:"B",accepted:true},owner));
    const today=(await q.query("SELECT CURRENT_DATE::text AS date")).rows[0].date;
    const receipt={quoteId:quote.id,installment:1,amountBututs:500000,paymentMethod:"wave",reference:"B-1",paidOn:today,confirmed:true};
    await tx(cl=>recordAnnualInstallment(cl,receipt,owner));
    let rows=(await q.query(commissionRowsSql)).rows;
    assert.equal(rows.length,1);assert.equal(Number(rows[0].earned_bututs),75000);
    // Membership granted after referral approval: old valid receipt remains;
    // no commission on the now-affiliated school's following receipt.
    await membership(b);
    await tx(cl=>recordAnnualInstallment(cl,{...receipt,installment:2,reference:"B-2"},owner));
    assert.equal((await q.query(commissionRowsSql)).rows.length,1);
    const independent=await tx(cl=>createAnnualQuote(cl,{schoolId:c,studentCount:100,discountBututs:0,installments:1,reference:"C",accepted:true},owner));
    await tx(cl=>recordAnnualInstallment(cl,{...receipt,quoteId:independent.id,amountBututs:1000000,reference:"C-1"},owner));
    rows=(await q.query(commissionRowsSql)).rows;
    assert.equal(rows.length,2);assert.equal(rows.reduce((sum,r)=>sum+Number(r.earned_bututs),0),225000);
  }finally{await db.close();}
});

test("school dashboard never renders a marketer selector and private denial never falls back to school",async()=>{
  const app=await readFile(new URL("../public/app.js",import.meta.url),"utf8");
  const showPortal=app.slice(app.indexOf("async function showPortal(session)"),app.indexOf("function isMarketerEntry()"));
  const make= new Function("fetch","location","history","elements","loads",`
    const $=selector=>elements[selector]||(elements[selector]={style:{}});
    let accessToken,isPlatformOwner,isMarketer,availableWorkspaces,marketerData,ownerMarketerData,marketerInviteLink,marketerInviteMessage,activeSchool,schoolDataLive,feeBalances,scholarships,schoolFeeRates,role,selectedResultTerm;
    let state={settings:{}};
    const esc=v=>String(v);
    const seed=()=>({settings:{}});
    const authenticatedToken=async()=>"token";
    const setText=()=>{};
    const loadSchoolWorkspace=async()=>{loads.push("school");};
    const render=()=>{};
    const storageWarning=false;
    const toast=()=>{};
    ${showPortal}
    return showPortal;
  `);
  const account={user:{role:"owner"},school:{id:"a",name:"Sample School",academicYear:"2026",term:"1"},workspaces:[
    {id:"a",kind:"school",name:"Sample School"},
    {id:"b",kind:"school",name:"Another Sample School"},
    {id:"m",kind:"marketer",name:"PRIVATE_MARKETER"} // defensive client filtering
  ]};
  const history={replaceState:()=>{}},location={search:"",pathname:"/",hash:"",origin:"https://example.test"};
  const elements={},loads=[],requests=[];
  const fn=make(async(_path,options)=>{requests.push(options.headers);return {ok:true,json:async()=>account};},location,history,elements,loads);
  await fn({user});
  assert.match(elements["#workspace-switcher"].innerHTML,/Sample School/);
  assert.doesNotMatch(elements["#workspace-switcher"].innerHTML,/marketer/i);
  assert.equal(elements["#workspace-switcher"].hidden,false);
  assert.deepEqual(loads,["school"]);
  const markerElements={},markerLoads=[];
  const markerFn=make(async(_path,options)=>{assert.equal(options.headers["X-Workspace"],"marketer");return {ok:true,json:async()=>({user:{role:"marketer"},school:null,workspaces:account.workspaces})};},{...location,search:"?workspace=marketer"},history,markerElements,markerLoads);
  await markerFn({user});
  assert.equal(markerElements["#workspace-switcher"].hidden,true);
  assert.equal(markerElements["#workspace-switcher"].innerHTML,"");
  assert.deepEqual(markerLoads,[]);
  const rejected=[];
  const denied=make(async(_path,options)=>{rejected.push(options.headers["X-Workspace"]);return {status:403,ok:false,json:async()=>({error:"Active marketer invitation required."})};},{...location,search:"?workspace=marketer"},history,{},[]);
  await assert.rejects(()=>denied({user}),/Active marketer invitation required/);
  assert.deepEqual(rejected,["marketer"]);
});

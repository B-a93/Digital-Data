import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {allocateFees,settleFee,awardScholarship,studentLedger} from "../school-fee-settlement.mjs";
import {commissionBututs,commissionView,createMarketer,acceptMarketer,invitationDetails,submitReferral,reviewReferral,changeCommission,commissionRowsSql} from "../marketers.mjs";
import {createAnnualQuote,recordAnnualInstallment} from "../annual-billing.mjs";

const c=(id,student,amount,date)=>({id,student_id:student,amount_bututs:amount,created_at:date});
test("charge receipt allocation preserves oldest-first legacy payments and links new receipts",()=>{
  const rows=allocateFees([c("b","s",200,"2026-02-01"),c("a","s",100,"2026-01-01"),c("c","t",300,"2026-01-01")],[
    {student_id:"s",amount_bututs:125},{student_id:"s",fee_charge_id:"b",amount_bututs:50},
    {student_id:"t",fee_charge_id:"b",amount_bututs:20},
  ]);
  assert.equal(rows.get("a").outstanding,0);
  assert.equal(rows.get("b").outstanding,125);
  assert.equal(rows.get("c").outstanding,280); // cross-student link never allocates to another student
});
test("excess linked receipts flow to the student's other charges without double counting",()=>{
  const rows=allocateFees([c("a","s",100,"2026-01-01"),c("b","s",200,"2026-02-01")],[{student_id:"s",fee_charge_id:"a",amount_bututs:150}]);
  assert.equal(rows.get("a").paid,100);assert.equal(rows.get("b").paid,50);
  assert.equal([...rows.values()].reduce((s,r)=>s+r.outstanding,0),150);
});
test("15 percent uses integer bututs, net of confirmed refunds",()=>{
  assert.equal(commissionBututs(500000),75000);
  assert.equal(commissionBututs(10),2);
  assert.equal(commissionBututs(1),0);
  assert.throws(()=>commissionBututs(-1));
  const row={received_bututs:"500000",refunded_bututs:"100000",rate_bps:1500,payout_amount_bututs:"75000",paid_at:"2026-12-27"};
  assert.equal(commissionView(row).effective_bututs,60000);
  assert.equal(commissionView(row).recovery_bututs,15000);
  assert.equal(commissionView({...row,paid_at:null,payout_amount_bututs:null}).pending_bututs,60000);
});

// Optional actual PostgreSQL-compatible embedded migration/transaction test.
// Install PGlite outside the repo and point PGLITE_TEST_MODULE to its dist/index.js.
test("embedded PostgreSQL: migration, isolated fee settlement, scholarships and recurring commissions",{skip:!process.env.PGLITE_TEST_MODULE},async()=>{
  const module=pathToFileURL(process.env.PGLITE_TEST_MODULE);
  const {PGlite}=await import(module.href);
  const {pgcrypto}=await import(new URL("./contrib/pgcrypto.js",module).href);
  const db=new PGlite({extensions:{pgcrypto}});
  const schema=await readFile(new URL("../database/schema.sql",import.meta.url),"utf8");
  const runner=x=>({query:async(sql,values=[])=>{const r=await x.query(sql,values);return {...r,rowCount:r.rows.length||r.affectedRows||0};}});
  const q=runner(db),tx=fn=>db.transaction(x=>fn(runner(x)));
  const owner={id:"owner",email:"owner@example.test"},user={id:"marketer1",email:"marketer@example.test"},isOwner=v=>v===owner.email;
  try {
    await db.exec(schema);await db.exec(schema); // additive startup is repeatable
    const school=(await q.query("INSERT INTO schools(name,slug,status) VALUES('School A','a','active') RETURNING id,current_academic_year,current_term")).rows[0];
    const schoolB=(await q.query("INSERT INTO schools(name,slug,status) VALUES('School B','b','active') RETURNING id")).rows[0];
    const student=(await q.query("INSERT INTO students(school_id,student_number,full_name) VALUES($1,'1','Student A') RETURNING id",[school.id])).rows[0];
    const context={...owner,school_id:school.id},other={...owner,school_id:schoolB.id};
    async function charge(amount,label){return (await q.query("INSERT INTO fee_charges(school_id,student_id,description,amount_bututs,academic_year,term) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",[school.id,student.id,label,amount,school.current_academic_year,school.current_term])).rows[0];}
    const tuition=await charge(100000,"Tuition");
    await q.query("INSERT INTO payments(school_id,student_id,amount_bututs,receipt_number,operation_key,academic_year,term) VALUES($1,$2,25000,'old','old',$3,$4)",[school.id,student.id,school.current_academic_year,school.current_term]);
    const data={chargeId:tuition.id,amountBututs:75000,operationKey:randomUUID(),confirmed:true};
    await assert.rejects(()=>tx(c=>settleFee(c,other,data)),/Fee not found/);
    // Database-level cross-tenant receipt relation must also fail.
    const foreignStudent=(await q.query("INSERT INTO students(school_id,student_number,full_name) VALUES($1,'1','Student B') RETURNING id",[schoolB.id])).rows[0];
    await assert.rejects(()=>q.query("INSERT INTO payments(school_id,student_id,fee_charge_id,amount_bututs,receipt_number,operation_key) VALUES($1,$2,$3,100,'bad','bad')",[schoolB.id,foreignStudent.id,tuition.id]));

    const payment=await tx(c=>settleFee(c,context,data));
    assert.equal(Number(payment.amount_bututs),75000);
    assert.equal((await tx(c=>settleFee(c,context,data))).id,payment.id);
    await assert.rejects(()=>tx(c=>settleFee(c,context,{...data,operationKey:randomUUID()})),/outstanding amount has changed/);
    const books=await charge(20000,"Books");
    await tx(c=>awardScholarship(c,context,{chargeId:books.id,fundingType:"waiver",coverage:"full",amountBututs:20000,reason:"Approved award",confirmed:true}));
    assert.equal((await studentLedger(q,school.id,student.id)).allocations.get(books.id).outstanding,0);
    await assert.rejects(()=>tx(c=>awardScholarship(c,context,{chargeId:books.id,fundingType:"waiver",coverage:"full",amountBututs:20000,reason:"Duplicate award",confirmed:true})),/already recorded/);
    const transport=await charge(30000,"Transport");
    const scholarship=await tx(c=>awardScholarship(c,context,{chargeId:transport.id,fundingType:"sponsor",coverage:"partial",amountBututs:20000,sponsor:"Sponsor",reason:"Approved pledge",confirmed:true}));
    assert.equal((await studentLedger(q,school.id,student.id)).allocations.get(transport.id).outstanding,30000);
    await tx(c=>settleFee(c,context,{chargeId:transport.id,amountBututs:10000,operationKey:randomUUID(),confirmed:true}));
    await tx(c=>settleFee(c,context,{chargeId:transport.id,scholarshipId:scholarship.id,amountBututs:20000,operationKey:randomUUID(),confirmed:true}));
    assert.equal((await studentLedger(q,school.id,student.id)).allocations.get(transport.id).outstanding,0);
    const invite=await tx(c=>createMarketer(c,{name:"Marketing One",email:user.email},owner,isOwner));
    const inviteDetails=await invitationDetails(q,invite.token);
    assert.equal(inviteDetails.email,user.email);
    await assert.rejects(()=>tx(c=>acceptMarketer(c,invite.token,{...user,email:"wrong@example.test"},isOwner)),/exact email/);
    await tx(c=>acceptMarketer(c,invite.token,user,isOwner));
    await assert.rejects(()=>invitationDetails(q,invite.token));
    const ref=await tx(c=>submitReferral(c,{id:invite.id},{schoolName:"School A"}));
    await tx(c=>reviewReferral(c,{referralId:ref.id,schoolId:school.id,action:"approve",reason:"Verified introduction"},owner));
    const another=await tx(c=>submitReferral(c,{id:invite.id},{schoolName:"Other lead"}));
    await assert.rejects(()=>tx(c=>reviewReferral(c,{referralId:another.id,schoolId:school.id,action:"approve",reason:"Duplicate"},owner)),/already credited/);
    const quote=await tx(c=>createAnnualQuote(c,{schoolId:school.id,studentCount:100,discountBututs:100000,installments:2,reference:"Q-1",accepted:true},owner));
    const tuition2=await charge(1000,"Another school fee");
    await tx(c=>settleFee(c,context,{chargeId:tuition2.id,amountBututs:1000,operationKey:randomUUID(),confirmed:true}));
    assert.equal((await q.query(commissionRowsSql)).rows.length,0);
    const today=(await q.query("SELECT CURRENT_DATE::text AS date")).rows[0].date;
    const receipt={quoteId:quote.id,installment:1,amountBututs:450000,paymentMethod:"wave",reference:"received-1",paidOn:today,confirmed:true};
    await tx(c=>recordAnnualInstallment(c,receipt,owner));
    await assert.rejects(()=>tx(c=>recordAnnualInstallment(c,receipt,owner)),/already has a recorded receipt/);
    let rows=(await q.query(commissionRowsSql)).rows;assert.equal(rows.length,1);assert.equal(Number(rows[0].earned_bututs),67500);
    await tx(c=>recordAnnualInstallment(c,{...receipt,installment:2,reference:"received-2"},owner));
    rows=(await q.query(commissionRowsSql)).rows;assert.equal(rows.length,2);
    await tx(c=>changeCommission(c,{commissionId:rows[0].id,action:"payout",amountBututs:67500,reference:"paid-1",confirmed:true},owner));
    await assert.rejects(()=>tx(c=>changeCommission(c,{commissionId:rows[0].id,action:"payout",amountBututs:67500,reference:"paid-2",confirmed:true},owner)),/already paid/);
    await tx(c=>changeCommission(c,{commissionId:rows[0].id,action:"refund",amountBututs:100000,reference:"refund-1",reason:"Confirmed refund",confirmed:true},owner));
    const net=commissionView((await q.query(commissionRowsSql+" WHERE c.id=$1",[rows[0].id])).rows[0]);
    assert.equal(net.recovery_bututs,15000);
  } finally {await db.close();}
});

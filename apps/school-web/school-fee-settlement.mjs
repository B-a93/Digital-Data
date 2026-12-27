import {randomBytes} from "node:crypto";
const error=(message,status=400)=>Object.assign(new Error(message),{status});
const uuid=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v||""));
const n=v=>Number(v||0);

// Pure allocation projection. Never retroactively modify existing cash receipts.
// Linked receipts settle their own fee first; all other cash (including excess) covers
// the oldest remaining charges. This preserves the student-wide ledger balance.
export function allocateFees(charges,payments) {
  const result=new Map(), byStudent=new Map();
  const student=id=>{
    if(!byStudent.has(id)) byStudent.set(id,{charges:[],pool:0});
    return byStudent.get(id);
  };
  for(const c of [...charges].sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime()||a.id.localeCompare(b.id))) {
    const row={id:c.id,studentId:c.student_id,amount:n(c.amount_bututs),paid:0,outstanding:n(c.amount_bututs)};
    result.set(c.id,row);student(c.student_id).charges.push(row);
  }
  for(const p of payments) {
    const group=student(p.student_id),target=result.get(p.fee_charge_id);
    const amount=n(p.amount_bututs);
    if(target&&target.studentId===p.student_id) {
      const applied=Math.min(target.outstanding,amount);
      target.paid+=applied;target.outstanding-=applied;group.pool+=amount-applied;
    } else group.pool+=amount;
  }
  for(const group of byStudent.values()) for(const row of group.charges) {
    const applied=Math.min(row.outstanding,group.pool);
    row.paid+=applied;row.outstanding-=applied;group.pool-=applied;
  }
  return result;
}
// All school finance mutations acquire this lock before changing the ledger.
export async function lockFinance(client,schoolId) {
  const r=await client.query("SELECT id FROM schools WHERE id=$1 AND status='active' FOR UPDATE",[schoolId]);
  if(!r.rows[0]) throw error("School is not active.",403);
}
export async function studentLedger(client,schoolId,studentId) {
  const charges=(await client.query(`SELECT c.id,c.student_id,c.description,c.academic_year,c.term,c.created_at,
    GREATEST(0,c.amount_bututs-COALESCE((SELECT SUM(a.amount_bututs) FROM fee_adjustments a WHERE a.charge_id=c.id AND a.school_id=c.school_id),0)) AS amount_bututs
    FROM fee_charges c WHERE c.school_id=$1 AND c.student_id=$2 ORDER BY c.created_at,c.id`,[schoolId,studentId])).rows;
  const payments=(await client.query(`SELECT p.id,p.student_id,p.fee_charge_id,p.scholarship_id,
    GREATEST(0,p.amount_bututs-COALESCE((SELECT SUM(a.amount_bututs) FROM payment_adjustments a WHERE a.payment_id=p.id AND a.school_id=p.school_id),0)) AS amount_bututs
    FROM payments p WHERE p.school_id=$1 AND p.student_id=$2`,[schoolId,studentId])).rows;
  return {charges,payments,allocations:allocateFees(charges,payments)};
}
async function audit(client,context,action,type,id,details) {
  await client.query(`INSERT INTO audit_logs(school_id,actor_user_id,actor_email,action,entity_type,entity_id,details)
    VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)`,[context.school_id,context.id,context.email,action,type,id,JSON.stringify(details)]);
}
export async function settleFee(client,context,data) {
  const chargeId=String(data.chargeId||""), key=String(data.operationKey||""), expected=n(data.amountBututs),
    scholarshipId=data.scholarshipId?String(data.scholarshipId):null;
  if(!uuid(chargeId)||!uuid(key)||(scholarshipId&&!uuid(scholarshipId))||!Number.isSafeInteger(expected)||expected<=0||data.confirmed!==true)
    throw error("Confirm the fee payment and expected amount.");
  await lockFinance(client,context.school_id);
  const charge=(await client.query("SELECT id,student_id FROM fee_charges WHERE school_id=$1 AND id=$2",[context.school_id,chargeId])).rows[0];
  if(!charge) throw error("Fee not found.",404);
  const prior=(await client.query("SELECT * FROM payments WHERE school_id=$1 AND operation_key=$2",[context.school_id,key])).rows[0];
  if(prior) {
    if(prior.fee_charge_id!==chargeId||n(prior.amount_bututs)!==expected||(prior.scholarship_id||null)!==scholarshipId)
      throw error("This payment request has already been used.",409);
    return prior;
  }
  const ledger=await studentLedger(client,context.school_id,charge.student_id);
  const remaining=ledger.allocations.get(chargeId)?.outstanding||0;
  let amount=remaining;
  if(scholarshipId) {
    const award=(await client.query("SELECT * FROM student_scholarships WHERE id=$1 AND school_id=$2 AND charge_id=$3 AND funding_type='sponsor'",[scholarshipId,context.school_id,chargeId])).rows[0];
    if(!award) throw error("Sponsor scholarship not found.",404);
    const funded=ledger.payments.filter(p=>p.scholarship_id===scholarshipId).reduce((sum,p)=>sum+n(p.amount_bututs),0);
    amount=Math.min(remaining,Math.max(0,n(award.amount_bututs)-funded));
  } else {
    const award=(await client.query("SELECT id,amount_bututs FROM student_scholarships WHERE school_id=$1 AND charge_id=$2 AND funding_type='sponsor'",[context.school_id,chargeId])).rows[0];
    if(award) {
      const funded=ledger.payments.filter(p=>p.scholarship_id===award.id).reduce((sum,p)=>sum+n(p.amount_bututs),0);
      amount=Math.max(0,remaining-Math.max(0,n(award.amount_bututs)-funded));
    }
  }
  if(amount<=0||amount!==expected) throw error("The outstanding amount has changed. Refresh the fee record before recording another payment.",409);
  const receipt="REC-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+randomBytes(6).toString("hex").toUpperCase();
  const payment=(await client.query(`INSERT INTO payments(school_id,student_id,fee_charge_id,scholarship_id,amount_bututs,receipt_number,operation_key,paid_on,recorded_by,academic_year,term)
    SELECT $1,$2,$3,$4,$5,$6,$7,CURRENT_DATE,$8,current_academic_year,current_term FROM schools WHERE id=$1 RETURNING *`,
    [context.school_id,charge.student_id,chargeId,scholarshipId,amount,receipt,key,context.id])).rows[0];
  await audit(client,context,"payment.recorded","payment",payment.id,{studentId:charge.student_id,chargeId,scholarshipId,amountBututs:amount,receiptNumber:receipt});
  return payment;
}
export async function awardScholarship(client,context,data) {
  const chargeId=String(data.chargeId||""), funding=String(data.fundingType||""), coverage=String(data.coverage||""),
    reason=String(data.reason||"").trim(), sponsor=String(data.sponsor||"").trim(), expected=n(data.amountBututs);
  if(!uuid(chargeId)||!["waiver","sponsor"].includes(funding)||!["full","partial"].includes(coverage)||
    reason.length<3||reason.length>300||(funding==="sponsor"&&(!sponsor||sponsor.length>160))||data.confirmed!==true||
    !Number.isSafeInteger(expected)||expected<=0) throw error("Confirm the scholarship details, amount and reason.");
  await lockFinance(client,context.school_id);
  const charge=(await client.query("SELECT id,student_id,academic_year,term FROM fee_charges WHERE school_id=$1 AND id=$2",[context.school_id,chargeId])).rows[0];
  if(!charge) throw error("Fee not found.",404);
  if((await client.query("SELECT id FROM student_scholarships WHERE charge_id=$1 AND school_id=$2",[chargeId,context.school_id])).rowCount)
    throw error("A scholarship is already recorded for this fee.",409);
  const ledger=await studentLedger(client,context.school_id,charge.student_id),
    remaining=ledger.allocations.get(chargeId)?.outstanding||0;
  if(expected>remaining||(coverage==="full"&&expected!==remaining)||(coverage==="partial"&&expected>=remaining))
    throw error("The fee balance changed or the scholarship amount is invalid. Refresh and try again.",409);
  const id=(await client.query(`INSERT INTO student_scholarships(school_id,student_id,charge_id,funding_type,coverage,amount_bututs,sponsor,reason,academic_year,term,approved_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [context.school_id,charge.student_id,chargeId,funding,coverage,expected,funding==="sponsor"?sponsor:null,reason,charge.academic_year,charge.term,context.id])).rows[0];
  if(funding==="waiver") await client.query(`INSERT INTO fee_adjustments(school_id,charge_id,adjustment_type,amount_bututs,reason,recorded_by)
    VALUES($1,$2,'waiver',$3,$4,$5)`,[context.school_id,chargeId,expected,"Scholarship: "+reason,context.id]);
  await audit(client,context,"scholarship.approved","scholarship",id.id,{chargeId,studentId:charge.student_id,funding,coverage,amountBututs:expected,reason});
  return id;
}

import {validMarketerEmail, sendMarketerInvitation} from "./mailer.mjs";
import {createHash,randomBytes} from "node:crypto";
export const MARKETER_RATE_BPS=1500;
const err=(message,status=400)=>Object.assign(new Error(message),{status});
const hash=token=>createHash("sha256").update(token).digest("hex");
const uuid=id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id||""));
const tokenValid=token=>/^[0-9a-f]{64}$/.test(String(token||""));
const clean=(v,max)=>String(v||"").trim().slice(0,max+1);
const emailValid=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)&&v.length<=254;
export function commissionBututs(received,rate=MARKETER_RATE_BPS) {
  if(!Number.isSafeInteger(received)||received<0||!Number.isInteger(rate)||rate<0||rate>10000) throw err("Invalid commission basis.");
  return Number((BigInt(received)*BigInt(rate)+5000n)/10000n);
}
export async function marketerForUser(db,user) {
  if(!user?.id||!user?.email) return null;
  return (await db.query("SELECT id,full_name,email,status FROM platform_marketers WHERE auth_user_id=$1 AND email=$2",[user.id,user.email])).rows[0]||null;
}
export async function createMarketer(client,data,owner,isOwnerEmail) {
  const name=clean(data.name,120),email=clean(data.email,254).toLowerCase();
  if(!name||name.length>120||!validMarketerEmail(email)) throw err("Enter a valid marketer name and email.");
  if(isOwnerEmail(email)) throw err("Platform owner accounts cannot earn marketer commissions. Use a school account or another marketer email.",403);
  const token=randomBytes(32).toString("hex");
  const result=(await client.query(`INSERT INTO platform_marketers(full_name,email,invite_hash,invite_expires_at,created_by,invite_delivery_status,invite_delivery_started_at)
    VALUES($1,$2,$3,now()+interval '7 days',$4,'sending',now()) ON CONFLICT(email) DO NOTHING
    RETURNING id,email,full_name,invite_expires_at`,[name,email,hash(token),owner.email])).rows[0];
  if(!result) throw err("A marketer with this email already exists. Use Resend invitation email if it is still pending.",409);
  return {...result,token};
}
export async function renewMarketerInvite(client,id,owner) {
  if(!uuid(id)) throw err("Invalid marketer.");
  const token=randomBytes(32).toString("hex");
  const result=(await client.query(`UPDATE platform_marketers SET invite_hash=$2,invite_expires_at=now()+interval '7 days',updated_by=$3,updated_at=now(),
    invite_delivery_status='sending',invite_delivery_started_at=now(),invite_delivery_finished_at=NULL,invite_delivery_error=NULL,invite_email_sent_at=NULL
    WHERE id=$1 AND status='invited' AND auth_user_id IS NULL
      AND (invite_delivery_status<>'sending' OR invite_delivery_started_at IS NULL OR invite_delivery_started_at<now()-interval '2 minutes')
    RETURNING id,email,full_name,invite_expires_at`,[id,hash(token),owner.email])).rows[0];
  if(!result) throw err("Only a pending invitation can be resent. If email is still being sent, wait two minutes and refresh.",409);
  return {...result,token};
}
// The link is created only from the configured portal URL or the trusted production domain,
// never from a request Host header. Store only the token hash, and send after the DB commit.
export function marketerActivationLink(token,appBaseUrl="") {
  if(!tokenValid(token)) throw err("Invalid invitation.");
  const base=new URL(appBaseUrl||"https://school.elegantempireai.com");
  if(base.protocol!=="https:" && !(base.protocol==="http:"&&["localhost","127.0.0.1"].includes(base.hostname)))
    throw Object.assign(new Error("Invalid portal URL"),{code:"APP_BASE_URL"});
  if(base.username||base.password) throw Object.assign(new Error("Invalid portal URL"),{code:"APP_BASE_URL"});
  const url=new URL("/",base);
  url.searchParams.set("marketerInvite",token);
  return url.href;
}
function mailFailureCode(error) {
  if(error?.code==="SMTP_NOT_CONFIGURED") return "smtp_not_configured";
  if(error?.code==="EAUTH") return "smtp_auth_failed";
  if(["ECONNECTION","ETIMEDOUT","ESOCKET","EDNS","ETLS"].includes(error?.code)) return "smtp_connection_failed";
  if(["EENVELOPE","EMESSAGE"].includes(error?.code)) return "recipient_rejected";
  if(error?.code==="APP_BASE_URL"||error?.code==="ERR_INVALID_URL") return "portal_url_invalid";
  return "email_failed";
}
export async function deliverMarketerInvitation(db,invite,{appBaseUrl="",send=sendMarketerInvitation}={}) {
  let link=null,deliveryStatus="sent",deliveryError=null;
  try {
    link=marketerActivationLink(invite.token,appBaseUrl);
    await send({to:invite.email,name:invite.full_name,link,expiresAt:invite.invite_expires_at});
  } catch(error) {
    deliveryStatus="failed";
    deliveryError=mailFailureCode(error);
    // No activation link, SMTP credentials, recipient email or server reply in logs.
    console.warn("[marketer-invitation] email attempt failed:",deliveryError);
  }
  try {
    const saved=(await db.query(`UPDATE platform_marketers SET invite_delivery_status=$3,invite_delivery_finished_at=now(),invite_delivery_error=$4,
      invite_email_sent_at=CASE WHEN $3='sent' THEN now() ELSE NULL END
      WHERE id=$1 AND invite_hash=$2 AND status='invited' RETURNING id`,
      [invite.id,hash(invite.token),deliveryStatus,deliveryError])).rows[0];
    // If the marketer accepted or the invite was replaced while SMTP was working,
    // avoid returning a stale link or overwriting the new invitation's status.
    if(!saved) return {id:invite.id,deliveryStatus:"superseded",deliveryError:null};
  } catch {
    console.warn("[marketer-invitation] could not save delivery status");
    return {id:invite.id,deliveryStatus:"unknown",deliveryError:null,link};
  }
  return {id:invite.id,deliveryStatus,deliveryError,link,token:invite.token};
}
export async function invitationDetails(db,token) {
  if(!tokenValid(token)) throw err("Invitation unavailable.",404);
  const row=(await db.query(`SELECT full_name,email FROM platform_marketers WHERE invite_hash=$1 AND status='invited' AND invite_expires_at>now()`,[hash(token)])).rows[0];
  if(!row) throw err("Invitation unavailable or expired. Ask the platform owner for a new link.",404);
  return row;
}
export async function acceptMarketer(client,token,user,isOwnerEmail) {
  if(!tokenValid(token)||!user?.id||!user?.email||isOwnerEmail(user.email)) throw err("Invitation unavailable.",403);
  const invited=(await client.query(`SELECT id,email FROM platform_marketers WHERE invite_hash=$1 AND status='invited' AND invite_expires_at>now() FOR UPDATE`,[hash(token)])).rows[0];
  if(!invited||invited.email!==user.email) throw err("Sign in with the exact email on this invitation.",403);
  if((await client.query("SELECT 1 FROM platform_marketers WHERE auth_user_id=$1",[user.id])).rowCount) throw err("This account is already linked to a marketer.",409);
  await client.query(`UPDATE platform_marketers SET status='active',auth_user_id=$2,activated_at=now(),invite_hash=NULL,invite_expires_at=NULL,updated_at=now()
    WHERE id=$1`,[invited.id,user.id]);
  return {id:invited.id};
}
export async function submitReferral(client,marketer,data) {
  const name=clean(data.schoolName,160),region=clean(data.region,80),contact=clean(data.contactName,120),
    email=clean(data.contactEmail,254).toLowerCase(),phone=clean(data.contactPhone,50),notes=clean(data.notes,500);
  if(!name||name.length>160||region.length>80||contact.length>120||phone.length>50||notes.length>500||(email&&!emailValid(email)))
    throw err("Enter valid school and contact details.");
  const active=(await client.query("SELECT id FROM platform_marketers WHERE id=$1 AND status='active' FOR UPDATE",[marketer.id])).rows[0];
  if(!active) throw err("Marketer access is inactive.",403);
  const result=(await client.query(`INSERT INTO marketer_referrals(marketer_id,school_name,region,contact_name,contact_email,contact_phone,notes)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`,[marketer.id,name,region,contact,email,phone,notes])).rows[0];
  if(!result) throw err("This school referral is already recorded.",409);
  return result;
}
export async function reviewReferral(client,data,owner) {
  const id=String(data.referralId||""),schoolId=String(data.schoolId||""),action=String(data.action||""),reason=clean(data.reason,300);
  if(!uuid(id)||!["approve","reject"].includes(action)||!reason||reason.length>300||(action==="approve"&&!uuid(schoolId)))
    throw err("Choose a referral and enter the review reason.");
  // School lock orders approval relative to subscription receipts.
  let school;
  if(action==="approve") {
    school=(await client.query("SELECT id,name,status FROM schools WHERE id=$1 FOR UPDATE",[schoolId])).rows[0];
    if(!school||["cancelled","pending_deletion"].includes(school.status)) throw err("School is not eligible.",404);
    if((await client.query("SELECT id FROM marketer_referrals WHERE school_id=$1 AND status='approved'",[schoolId])).rowCount)
      throw err("This school is already credited to a marketer.",409);
  }
  const referral=(await client.query(`SELECT r.*,m.status AS marketer_status FROM marketer_referrals r JOIN platform_marketers m ON m.id=r.marketer_id
    WHERE r.id=$1 AND r.status='pending' FOR UPDATE OF r,m`,[id])).rows[0];
  if(!referral) throw err("Referral already reviewed or unavailable.",409);
  if(action==="approve"&&referral.marketer_status!=="active") throw err("Activate the marketer before approving this referral.",409);
  if(action==="approve"&&(await client.query("SELECT marketer_has_school_affiliation($1,$2) AS affiliated",[referral.marketer_id,schoolId])).rows[0]?.affiliated)
    throw err("Self-referrals are not eligible. Choose a school or branch independent of this marketer's school accounts.",409);
  return (await client.query(`UPDATE marketer_referrals SET status=$2,school_id=$3,official_school_name=$4,review_reason=$5,reviewed_by=$6,reviewed_at=now()
    WHERE id=$1 RETURNING id,status`,[id,action==="approve"?"approved":"rejected",school?.id||null,school?.name||null,reason,owner.email])).rows[0];
}
export const commissionRowsSql=`SELECT c.id,c.marketer_id,c.referral_id,c.school_name,c.payment_date,c.received_bututs,c.rate_bps,c.earned_bututs,c.payout_amount_bututs,c.payout_reference,c.paid_at,c.created_at,
  COALESCE((SELECT SUM(f.amount_bututs) FROM marketer_commission_refunds f WHERE f.commission_id=c.id),0)::bigint AS refunded_bututs
  FROM marketer_commissions c`;
export function commissionView(row) {
  const received=Number(row.received_bututs),refunded=Number(row.refunded_bututs),effective=commissionBututs(Math.max(0,received-refunded),Number(row.rate_bps)),
    paid=Number(row.payout_amount_bututs||0);
  return {...row,effective_bututs:effective,pending_bututs:row.paid_at?0:effective,recovery_bututs:Math.max(0,paid-effective)};
}
export async function changeCommission(client,data,owner) {
  const id=String(data.commissionId||""),action=String(data.action||""),reference=clean(data.reference,160),reason=clean(data.reason,300);
  if(!uuid(id)||!["payout","refund"].includes(action)||!reference||reference.length>160||data.confirmed!==true)
    throw err("Confirm the actual transaction and reference.");
  await client.query("SELECT id FROM marketer_commissions WHERE id=$1 FOR UPDATE",[id]);
  const row=(await client.query(commissionRowsSql+" WHERE c.id=$1",[id])).rows[0];
  if(!row) throw err("Commission not found.",404);
  const balance=commissionView(row);
  if(action==="payout") {
    if(row.paid_at||balance.pending_bututs<=0||Number(data.amountBututs)!==balance.pending_bututs) throw err("Commission already paid or amount changed. Refresh the dashboard.",409);
    await client.query(`UPDATE marketer_commissions SET payout_amount_bututs=$2,payout_reference=$3,paid_at=now(),paid_by=$4
      WHERE id=$1`,[id,balance.pending_bututs,reference,owner.email]);
  } else {
    const amount=Number(data.amountBututs);
    if(!Number.isSafeInteger(amount)||amount<=0||amount>Number(row.received_bututs)-Number(row.refunded_bututs)||!reason||reason.length>300)
      throw err("Enter a valid confirmed subscription refund amount and reason.");
    const saved=(await client.query(`INSERT INTO marketer_commission_refunds(commission_id,amount_bututs,reference,reason,recorded_by)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(commission_id,reference) DO NOTHING RETURNING id`,[id,amount,reference,reason,owner.email])).rows[0];
    if(!saved) throw err("This refund reference was already recorded.",409);
  }
  return {id};
}

import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {readFile} from "node:fs/promises";
import {marketerInvitationMessage, sendMarketerInvitation, validMarketerEmail} from "../mailer.mjs";
import {createMarketer, renewMarketerInvite, invitationDetails, acceptMarketer, marketerActivationLink, deliverMarketerInvitation} from "../marketers.mjs";

const token="a".repeat(64),id="12345678-1234-1234-1234-123456789012";
const invite={id,token,email:"marketer@example.test",full_name:"<Marketer>",invite_expires_at:"2027-01-03T10:00:00Z"};

test("activation message uses the private marketer route, expiry and safe HTML",()=>{
  const link=marketerActivationLink(token);
  assert.equal(link,"https://school.elegantempireai.com/?marketerInvite="+token);
  assert.equal(marketerActivationLink(token,"https://staging.example.test/"),"https://staging.example.test/?marketerInvite="+token);
  assert.throws(()=>marketerActivationLink(token,"javascript:alert(1)"));
  const message=marketerInvitationMessage({name:invite.full_name,link,expiresAt:invite.invite_expires_at});
  assert.match(message.subject,/Activate your Elegant Empire AI marketer account/);
  assert.ok(message.text.includes(link));
  assert.ok(message.text.includes("https://school.elegantempireai.com/?workspace=marketer"));
  assert.ok(message.html.includes('href="https://school.elegantempireai.com/?workspace=marketer"'));
  assert.match(message.text,/only be used once/);
  assert.ok(message.html.includes("&lt;Marketer&gt;"));
  assert.ok(!message.html.includes("<Marketer>"));
});
test("mailer addresses exactly one marketer, validates SMTP acceptance and refuses address lists",async()=>{
  const link=marketerActivationLink(token);
  const details={to:invite.email,name:invite.full_name,link,expiresAt:invite.invite_expires_at};
  let sent;
  await sendMarketerInvitation(details,{sendMail:async message=>{sent=message;return {accepted:[invite.email],rejected:[]};}});
  assert.deepEqual(sent.to,{address:invite.email});
  assert.ok(sent.text.includes(link));
  await assert.rejects(()=>sendMarketerInvitation(details,{sendMail:async()=>({accepted:[],rejected:[invite.email]})}),/not accepted/);
  assert.equal(validMarketerEmail("name+tag@example.com"),true);
  for(const invalid of ["a@example.test,b@example.test","evil <a@example.test>","a@example.test\nBcc:b@example.test"])
    assert.equal(validMarketerEmail(invalid),false);
});
test("delivery success records status against the invitation hash, not the raw token",async()=>{
  let mail,statement,params;
  const db={query:async (sql,values)=>{statement=sql;params=values;return {rows:[{id}]};}};
  const result=await deliverMarketerInvitation(db,invite,{send:async details=>{mail=details;}});
  assert.equal(mail.to,invite.email);
  assert.equal(result.deliveryStatus,"sent");
  assert.equal(result.link,marketerActivationLink(token));
  assert.match(statement,/WHERE id=\$1 AND invite_hash=\$2 AND status='invited'/);
  assert.deepEqual(params,[id,createHash("sha256").update(token).digest("hex"),"sent",null]);
});
test("failure keeps the activation link usable and exposes only safe delivery status",async()=>{
  const calls=[],db={query:async (sql,values)=>{calls.push(values);return {rows:[{id}]};}};
  const result=await deliverMarketerInvitation(db,invite,{send:async()=>{throw Object.assign(new Error("private SMTP response"),{code:"EAUTH"});}});
  assert.equal(result.deliveryStatus,"failed");
  assert.equal(result.deliveryError,"smtp_auth_failed");
  assert.equal(result.link,marketerActivationLink(token));
  assert.ok(!JSON.stringify(result).includes("private SMTP response"));
  assert.equal(calls[0][2],"failed");
});
test("concurrent activation or replacement cannot publish a superseded link",async()=>{
  const result=await deliverMarketerInvitation({query:async()=>({rows:[]})},invite,{send:async()=>{}});
  assert.equal(result.deliveryStatus,"superseded");
  assert.equal(result.link,undefined);
  assert.equal(result.token,undefined);
});

test("embedded PostgreSQL: existing and new marketer invitation delivery, retry and activation",{skip:!process.env.PGLITE_TEST_MODULE},async()=>{
  const module=pathToFileURL(process.env.PGLITE_TEST_MODULE);
  const {PGlite}=await import(module.href);
  const {pgcrypto}=await import(new URL("./contrib/pgcrypto.js",module).href);
  const db=new PGlite({extensions:{pgcrypto}});
  const schema=await readFile(new URL("../database/schema.sql",import.meta.url),"utf8");
  const runner=x=>({query:async(sql,values=[])=>{const r=await x.query(sql,values);return {...r,rowCount:r.rows.length||r.affectedRows||0};}});
  const q=runner(db),tx=fn=>db.transaction(x=>fn(runner(x)));
  const owner={id:"owner",email:"owner@example.test"},user={id:"marketer",email:"new@example.test"},isOwner=v=>v===owner.email;
  try {
    await db.exec(schema);await db.exec(schema);
    const first=await tx(c=>createMarketer(c,{name:"New marketer",email:user.email},owner,isOwner));
    await assert.rejects(()=>tx(c=>renewMarketerInvite(c,first.id,owner)),/wait two minutes/);
    const failed=await deliverMarketerInvitation(q,first,{send:async()=>{throw Object.assign(new Error("offline"),{code:"ECONNECTION"});}});
    assert.equal(failed.deliveryStatus,"failed");
    assert.equal((await invitationDetails(q,first.token)).email,user.email); // link remains usable even if SMTP fails
    const retry=await tx(c=>renewMarketerInvite(c,first.id,owner));
    await assert.rejects(()=>invitationDetails(q,first.token));
    const stale=await deliverMarketerInvitation(q,first,{send:async()=>{}});
    assert.equal(stale.deliveryStatus,"superseded");
    const delivered=await deliverMarketerInvitation(q,retry,{send:async details=>assert.equal(details.to,user.email)});
    assert.equal(delivered.deliveryStatus,"sent");
    const row=(await q.query("SELECT invite_delivery_status,invite_email_sent_at,invite_delivery_error FROM platform_marketers WHERE id=$1",[first.id])).rows[0];
    assert.equal(row.invite_delivery_status,"sent");assert.ok(row.invite_email_sent_at);assert.equal(row.invite_delivery_error,null);
    await tx(c=>acceptMarketer(c,retry.token,user,isOwner));
    await assert.rejects(()=>tx(c=>renewMarketerInvite(c,first.id,owner)));
    await assert.rejects(()=>invitationDetails(q,retry.token));
    // Accounts made before email support get the additive default and an actual send on resend.
    const legacy=(await q.query("INSERT INTO platform_marketers(full_name,email,created_by) VALUES('Existing marketer','existing@example.test',$1) RETURNING id,invite_delivery_status",[owner.email])).rows[0];
    assert.equal(legacy.invite_delivery_status,"not_sent");
    const legacyInvite=await tx(c=>renewMarketerInvite(c,legacy.id,owner));
    const legacyDelivery=await deliverMarketerInvitation(q,legacyInvite,{send:async d=>assert.equal(d.to,"existing@example.test")});
    assert.equal(legacyDelivery.deliveryStatus,"sent");
  } finally {await db.close();}
});

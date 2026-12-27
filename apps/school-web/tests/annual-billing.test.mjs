import test from "node:test";
import assert from "node:assert/strict";
import { quoteAmounts, validBillingDate, createAnnualQuote, recordAnnualInstallment } from "../annual-billing.mjs";

test("annual base rate, discount and installment rounding", () => {
  assert.deepEqual(quoteAmounts(150,0,1),{subtotal:1500000,total:1500000,first:1500000,second:0});
  assert.deepEqual(quoteAmounts(300,300000,2),{subtotal:3000000,total:2700000,first:1350000,second:1350000});
  assert.deepEqual(quoteAmounts(1,1,2),{subtotal:10000,total:9999,first:4999,second:5000});
});
test("invalid counts, discounts and schedules are rejected", () => {
  for (const args of [[0,0,1],[1,-1,1],[1,10000,1],[1,9999,2],[1,0,3],[1.5,0,1],[1,0.5,1],[1000001,0,1]])
    assert.throws(()=>quoteAmounts(...args));
  assert.equal(validBillingDate("2026-02-30"),false);
  assert.equal(validBillingDate("2026-12-27"),true);
});
const id="12345678-1234-1234-1234-123456789012", owner={email:"owner@example.com"};
const data={quoteId:id,amountBututs:500000,paidOn:"2026-12-27",installment:1,paymentMethod:"cash",reference:"receipt-1",confirmed:true};
function fakeClient(quote, receipts=[], duplicateReference=false) {
  const calls=[];
  return {calls, async query(sql,args){
    calls.push({sql,args});
    if(sql.includes("SELECT q.*,s.status")) return {rows:[quote]};
    if(sql.includes("ORDER BY installment_number")) return {rows:receipts};
    if(sql.includes("SELECT id FROM platform_subscription_payments")) return {rowCount:duplicateReference?1:0};
    return {rows:[{id:"payment"}]};
  }};
}
const quote={id,school_id:id,school_status:"active",installments:2,valid_paid_on:true,annual_amount_bututs:"1000000"};
test("actual exact receipt is recorded with six months of coverage",async()=>{
  const c=fakeClient(quote);
  assert.deepEqual(await recordAnnualInstallment(c,data,owner),{id:"payment"});
  assert.equal(c.calls.at(-1).args[6],6);
  assert.match(c.calls.at(-1).sql,/starts_on\+interval '6 months'/);
  assert.match(c.calls.at(-1).sql,/status='suspended' THEN 'suspended'/);
});
test("reject out-of-order, repeated, unconfirmed, reused reference or mismatched payments", async()=>{
  for(const [client,override] of [
    [fakeClient(quote),{installment:2}],
    [fakeClient(quote,[{installment_number:1}]),{}],
    [fakeClient(quote),{confirmed:false}],
    [fakeClient(quote,[],true),{}],
    [fakeClient(quote),{amountBututs:499999}],
    [fakeClient({...quote,valid_paid_on:false}),{}],
  ]) {
    await assert.rejects(()=>recordAnnualInstallment(client,{...data,...override},owner));
    assert.ok(!client.calls.some(c=>c.sql.includes("INSERT INTO platform_subscription_payments")));
  }
});
test("accepted quote required and overlapping annual agreements blocked",async()=>{
  const data={schoolId:id,studentCount:100,discountBututs:0,installments:2,reference:"Q-1",accepted:true};
  let queries=0;
  const c={async query(){queries++;return {rows:[{id,status:"active"}]};}};
  await assert.rejects(()=>createAnnualQuote(c,{...data,accepted:false},owner));
  assert.equal(queries,0);
  await assert.rejects(()=>createAnnualQuote(c,data,owner),/already has an accepted annual quote/);
  assert.equal(queries,2);
});

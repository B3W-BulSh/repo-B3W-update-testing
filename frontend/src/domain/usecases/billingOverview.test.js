import test from "node:test";
import assert from "node:assert/strict";
import { billingRows, filterBilling, localDay } from "./billingOverview.js";

const date = "2026-12-13T17:15:00Z";
const now = Date.parse(date);
const p = { invoiceId:1, paymentId:2, createdAt:date, amount:20, status:"succeeded" };
const invoice = { invoiceId:1, amountDue:50, createdAt:date };
const build = (payments, unpaid, refunds=[]) => billingRows({payments, unpaid, refunds, deductions:[]},now);

test("two partial payments keep both receipts and one outstanding balance", () => {
  const rows = build([p,{...p,paymentId:3},{...p,status:"pending",paymentId:4}],[invoice]);
  assert.deepEqual(rows.map(r => [r.group,r.amount]),[["due",50],["paid",20],["paid",20]]);
});
test("expired holds, stale attempts and reconciliation never enable payment", () => {
  const stale = {...p,status:"pending"};
  assert.equal(build([stale],[])[0].group,"processing");
  assert.equal(build([stale],[{...invoice,holdUntil:date}]).some(r => r.group==="due"),false);
  assert.deepEqual(build([{...p,requiresReconciliation:true}],[invoice]).map(r => r.group),["review"]);
});
test("renewal without an invoice can only be paid within its hold", () => {
  const renewal = {...p,paymentId:0,invoiceId:0,renewalId:42,status:"pending",holdUntil:"2026-12-13T17:16:00Z"};
  assert.equal(build([renewal],[])[0].group,"due");
  assert.equal(build([{...renewal,holdUntil:date}],[])[0].group,"expired");
});
test("Vietnam day and refund filters are independent of the browser timezone", () => {
  assert.equal(localDay(date),"2026-12-14");
  const rows = build([],[],["rejected","completed","pending_counter_payout"].map((status,id)=>({id,status,createdAt:date})));
  const f = {query:"",from:"2026-12-14",to:"2026-12-14"};
  assert.deepEqual(filterBilling(rows,f).map(r=>r.group),["refunded","pending"]);
  assert.equal(filterBilling(rows,{...f,group:"refunded"})[0].id,1);
});

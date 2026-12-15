import test from "node:test";
import assert from "node:assert/strict";
import {caseInfo,daysBetween,matchesDeadline,moveOutAction} from "./managerMoveOut.js";

const today="2026-12-15";
const base={endDate:"2026-12-18",status:"active",inspectionStatus:"unassigned",postInspectionStatus:"awaiting_assignment"};
const info=changes=>caseInfo({...base,...changes},today);

test("Upcoming is distinct from an actual move-out. Keep existing assignment eligibility.",()=>{
  assert.equal(info({}).group,"expiring");
  assert.equal(info({endDate:"2026-12-29"}).group,"expiring");
  assert.equal(info({endDate:"2026-12-30"}).group,null);
  assert.equal(moveOutAction(base),"assign");
  assert.equal(info({isMoveOutRequested:true}).group,"unassigned");
  assert.equal(info({inspectionStatus:"assigned"}).group,"inspecting");
});

test("Return date takes priority over expiry. Check calendar days across months.",()=>{
  assert.equal(daysBetween("2026-12-31","2027-01-01"),1);
  assert.equal(daysBetween(null,today),null);
  const due=info({isMoveOutRequested:true,requestedMoveOutDate:today});
  assert.equal(due.early,3);
  assert.ok(matchesDeadline(due,"today"));
  assert.ok(matchesDeadline(due,"early"));
  assert.ok(matchesDeadline(info({}),"3"));
  assert.ok(matchesDeadline(info({endDate:"2026-12-14"}),"overdue"));
  assert.ok(!matchesDeadline(info({status:"completed",endDate:"2026-12-14"}),"overdue"));
});

test("Preserve settlement and inspection action precedence",()=>{
  for (const postInspectionStatus of ["waiting_manager_payout","waiting_bank_info","waiting_penalty_payment","refunded"]) {
    const item={...base,inspectionStatus:"inspected",postInspectionStatus};
    assert.equal(info(item).group,"reviewed");
    assert.equal(info(item).stage,postInspectionStatus);
    assert.equal(moveOutAction(item),postInspectionStatus==="waiting_manager_payout"?"refund":null);
    assert.equal(moveOutAction({...item,status:"completed"}),null);
  }
});

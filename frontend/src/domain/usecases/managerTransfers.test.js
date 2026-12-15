import test from "node:test";
import assert from "node:assert/strict";
import { transferStates, hasTransferActions, matchesTransfer, transferDirection, compareTransfers } from "./managerTransfers.js";

test("FR-3-09: display groups cover all transfer states independently of decision controls", () => {
  const states = Object.keys(transferStates);
  assert.equal(states.length, 10);
  const group = key => states.filter(s=>transferStates[s][0]===key);
  assert.deepEqual(group("pending"), ["pending"]);
  assert.deepEqual(group("active").sort(), ["approved","moved_out_in_transit","paid","pending_payment","scheduled"]);
  assert.deepEqual(group("history").sort(), ["cancelled","cancelled_overdue_move_out","completed","rejected"]);
  assert.deepEqual(states.filter(hasTransferActions).sort(), ["paid","pending","pending_payment"]);
});

test("distinguish local and cross-facility transfers, including missing unit data", () => {
  const codes = new Set(["A1"]);
  const item = {requestedFacilityId:1,fromUnitCode:"A1"};
  assert.equal(transferDirection(item,"1",codes),"local");
  assert.equal(transferDirection(item,2,codes),"outgoing");
  assert.equal(transferDirection({...item,fromUnitCode:"B2"},1,codes),"incoming");
  assert.equal(transferDirection(item,1,new Set()),"unknown");
});

test("find either unit, customer, agreement, phone or request ID", () => {
  const item = {id:991,customerName:"Minh Anh",customerPhone:"090123",agreementNo:"AGR-42",fromUnitCode:"A1",toUnitCode:"B2"};
  for(const term of ["991"," minh ","0901","agr-42","a1","b2"]) assert.ok(matchesTransfer(item,term));
  assert.equal(matchesTransfer(item,"C1"),false);
});

test("preserve action priority and oldest first within each group", () => {
  const rows = [{status:"rejected",id:1},{status:"paid",id:2,createdAt:"2026-12-14"},{status:"pending",id:3,createdAt:"2026-12-12"}];
  assert.deepEqual(rows.sort(compareTransfers).map(r=>r.id),[3,2,1]);
});

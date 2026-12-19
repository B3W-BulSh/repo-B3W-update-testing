import test from "node:test";
import assert from "node:assert/strict";
import { ticketDescription, ticketSubject } from "./supportTicketText.js";

test("ticket subject category follows the selected language", () => {
  assert.equal(ticketSubject("Mã PIN / Bàn phím số · Gobox1-COLD-A2", "en"), "PIN / Keypad · Gobox1-COLD-A2");
  assert.equal(ticketSubject("PIN / Keypad · Gobox1-COLD-A2", "vi"), "Mã PIN / Bàn phím số · Gobox1-COLD-A2");
  assert.equal(ticketSubject("Khác", "en"), "Other");
  assert.equal(ticketSubject("Cửa bị kẹt", "en"), "Cửa bị kẹt");
  assert.equal(ticketSubject(null, "en"), "");
});

test("master key consent line follows the selected language", () => {
  const saved = "qwertyuiop\n\nCustomer allows master key access while away.";
  assert.equal(ticketDescription(saved, "vi"), "qwertyuiop\n\nKhách cho phép dùng chìa khóa tổng khi vắng mặt.");
  assert.equal(ticketDescription(saved, "en"), saved);
});

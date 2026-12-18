import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";
import { CONTRACT_SIGNER } from "../src/domain/usecases/rentalContract.js";
import { rentalTermSections } from "../src/domain/usecases/rentalTerms.js";

test("Manager prints archived clauses and sees a historical extract for legacy rentals", async ({page, request}) => {
  test.setTimeout(60000);
  const manager = ROLE_ACCOUNTS.find(a => a.role === "Facility Manager");
  const vi = rentalTermSections(v => v);
  vi[6].paragraphs = ["Nội dung lưu tại thời điểm ký"];
  const agreementNo = "AGR-MANAGER-TEST";
  const snapshot = { schema:1, signedDate:"2026-11-24", customer:{fullName:"Khách lúc ký"},
    rental:{agreementNo, startDate:"2026-11-24", endDate:"2026-12-24", monthlyRate:1000000, depositSnapshot:1000000},
    lessor:CONTRACT_SIGNER, terms:{text:{vi}} };
  let legacy = false;
  const customerRequests = [];
  page.on("request", r => { if (r.url().includes("/v1/rentals/")) customerRequests.push(r.url()); });
  await page.route("**/v1/manager/agreements/98765", route => route.fulfill({ json: {success:true, data:{
    id:98765, agreementNo, customerName:"Khách hiện tại", status:"active", depositAmount:1000000,
    contractSnapshot: legacy ? null : snapshot,
  }}}));
  await signInViaApi(page, request, manager.email, "/manager/agreements/98765");
  const paper = page.getByTestId("rental-contract");
  const open = page.getByRole("button", {name: /Xem hợp đồng|View agreement/});
  await expect(open).toBeVisible();
  await expect(paper).toHaveCount(0);
  await open.click();
  await expect(paper).toContainText("Nội dung lưu tại thời điểm ký");
  await expect(paper).toContainText("Khách lúc ký");
  await expect(paper.locator(".rc-seal")).toBeVisible();
  await page.emulateMedia({media:"print"});
  await expect(paper).toBeVisible();
  await expect(page.getByTestId("btn-print-contract")).toBeHidden();
  await page.emulateMedia({media:"screen"});
  legacy = true;
  await page.reload();
  await open.click();
  await expect(paper).toContainText("Bản tra cứu hợp đồng cũ");
  await expect(paper).toContainText("1.000.000 đồng");
  await expect(paper).not.toContainText("Nội dung lưu tại thời điểm ký");
  expect(customerRequests).toEqual([]);
});

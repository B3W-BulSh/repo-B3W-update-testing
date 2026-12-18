import { test } from "node:test";
import assert from "node:assert/strict";
import { withLanguage, takeLanguageFromUrl } from "./languageHandoff.js";

const SITE = "http://localhost:5173";

test("cross-origin links carry the language, keeping query and fragment", () => {
  assert.equal(withLanguage("http://app.localhost:5173/customer/dashboard", "vi", SITE),
    "http://app.localhost:5173/customer/dashboard?lang=vi");
  assert.equal(withLanguage("http://app.localhost:5173/auth-handoff?next=%2Fcustomer#token=abc", "en", SITE),
    "http://app.localhost:5173/auth-handoff?next=%2Fcustomer&lang=en#token=abc");
  assert.equal(withLanguage("http://app.localhost:5173/x?lang=en", "vi", SITE), "http://app.localhost:5173/x?lang=vi");
});

test("same-origin, relative, non-http and invalid inputs stay unchanged", () => {
  for (const href of ["/home", "#about", `${SITE}/contact`, "mailto:a@b.test", "tel:123", ""]) {
    assert.equal(withLanguage(href, "vi", SITE), href);
  }
  assert.equal(withLanguage("http://app.localhost:5173/x", "fr", SITE), "http://app.localhost:5173/x");
});

test("the language parameter is read once and removed from the address", () => {
  assert.deepEqual(takeLanguageFromUrl("http://app.localhost:5173/auth-handoff?next=%2Fc&lang=vi#token=t"),
    { lang: "vi", cleanUrl: "/auth-handoff?next=%2Fc#token=t" });
  assert.deepEqual(takeLanguageFromUrl("http://app.localhost:5173/x?lang=de"), { lang: null, cleanUrl: null });
  assert.deepEqual(takeLanguageFromUrl("http://app.localhost:5173/x"), { lang: null, cleanUrl: null });
});

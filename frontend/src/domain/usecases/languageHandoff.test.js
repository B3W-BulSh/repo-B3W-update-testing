import { test } from "node:test";
import assert from "node:assert/strict";
import { withLanguage, takeLanguageFromUrl } from "./languageHandoff.js";

const SITE = "http://localhost:5173";
const APP = "http://app.localhost:5173";
const PORTALS = [SITE, APP];

test("cross-origin links carry the language, keeping query and fragment", () => {
  assert.equal(withLanguage("http://app.localhost:5173/customer/dashboard", "vi", SITE, PORTALS),
    "http://app.localhost:5173/customer/dashboard?lang=vi");
  assert.equal(withLanguage("http://app.localhost:5173/auth-handoff?next=%2Fcustomer#token=abc", "en", SITE, PORTALS),
    "http://app.localhost:5173/auth-handoff?next=%2Fcustomer&lang=en#token=abc");
  assert.equal(withLanguage("http://app.localhost:5173/x?lang=en", "vi", SITE, PORTALS), "http://app.localhost:5173/x?lang=vi");
  assert.equal(withLanguage("http://localhost:5173/home", "en", APP, PORTALS), "http://localhost:5173/home?lang=en");
});

test("same-origin, relative, non-http and invalid inputs stay unchanged", () => {
  for (const href of ["/home", "#about", `${SITE}/contact`, "mailto:a@b.test", "tel:123", ""]) {
    assert.equal(withLanguage(href, "vi", SITE, PORTALS), href);
  }
  assert.equal(withLanguage("http://app.localhost:5173/x", "fr", SITE, PORTALS), "http://app.localhost:5173/x");
});

test("links outside the GoBox site and app never receive the language", () => {
  for (const href of [
    "https://zalo.me/0900000000",
    "https://maps.google.com/?q=GoBox",
    "https://www.facebook.com/gobox",
    "http://localhost:51283/api/v1/facilities",
  ]) {
    assert.equal(withLanguage(href, "en", SITE, PORTALS), href);
  }
  // Without a list of GoBox origins nothing is rewritten.
  assert.equal(withLanguage("http://app.localhost:5173/login", "en", SITE), "http://app.localhost:5173/login");
});

test("the language parameter is read once and removed from the address", () => {
  assert.deepEqual(takeLanguageFromUrl("http://app.localhost:5173/auth-handoff?next=%2Fc&lang=vi#token=t"),
    { lang: "vi", cleanUrl: "/auth-handoff?next=%2Fc#token=t" });
  assert.deepEqual(takeLanguageFromUrl("http://app.localhost:5173/x?lang=de"), { lang: null, cleanUrl: null });
  assert.deepEqual(takeLanguageFromUrl("http://app.localhost:5173/x"), { lang: null, cleanUrl: null });
});

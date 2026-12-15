import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isProtectedUploadUrl, resolveUploadRequestUrl } from "./protectedUploadUrl.js";

describe("isProtectedUploadUrl", () => {
  it("detects relative and absolute /uploads/ URLs and ignores non-upload URLs", () => {
    assert.equal(isProtectedUploadUrl("/uploads/tickets/a.png"), true);
    assert.equal(isProtectedUploadUrl("https://api.example.com/uploads/tickets/a.png?v=1"), true);
    assert.equal(isProtectedUploadUrl("http://localhost:51283/uploads/refunds/unc.jpg"), true);
    assert.equal(isProtectedUploadUrl("data:image/png;base64,abc"), false);
    assert.equal(isProtectedUploadUrl("blob:http://localhost:5173/123"), false);
    assert.equal(isProtectedUploadUrl("/images/unit.png"), false);
    assert.equal(isProtectedUploadUrl(""), false);
    assert.equal(isProtectedUploadUrl(null), false);
  });
});

describe("resolveUploadRequestUrl", () => {
  it("resolves relative upload URL when API base is '/api'", () => {
    assert.equal(resolveUploadRequestUrl("/uploads/a.png", "/api"), "/uploads/a.png");
  });

  it("resolves absolute upload URL when API base is '/api'", () => {
    assert.equal(
      resolveUploadRequestUrl("http://localhost:51283/uploads/a.png?v=2", "/api"),
      "/uploads/a.png?v=2"
    );
  });

  it("resolves relative upload URL when API base is absolute", () => {
    assert.equal(
      resolveUploadRequestUrl("/uploads/a.png", "https://api.gobox.vn/api"),
      "https://api.gobox.vn/uploads/a.png"
    );
  });

  it("resolves absolute upload URL when API base is absolute", () => {
    assert.equal(
      resolveUploadRequestUrl("http://localhost:51283/uploads/a.png?v=2", "https://api.gobox.vn/api"),
      "https://api.gobox.vn/uploads/a.png?v=2"
    );
  });
});

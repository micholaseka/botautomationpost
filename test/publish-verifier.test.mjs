import { test } from "node:test";
import assert from "node:assert/strict";

import {
  CREATE_ITEM_PATH,
  SUCCESS_TEXT_PATTERN,
  isCreateItemUrl,
  isPublishSuccessText,
  detectPublishEvidence,
  shouldRetryAfterUnconfirmed,
} from "../desktop/services/publish-verifier.js";

const CREATE_URL = "https://www.facebook.com/marketplace/create/item";

test("exposes documented constants", () => {
  assert.equal(CREATE_ITEM_PATH, "/marketplace/create/item");
  assert.ok(SUCCESS_TEXT_PATTERN instanceof RegExp);
  assert.equal(SUCCESS_TEXT_PATTERN.flags.includes("i"), true);
});

test("create item URL with no text is UNCONFIRMED", () => {
  const result = detectPublishEvidence({ url: CREATE_URL, bodyText: "" });
  assert.deepEqual(result, {
    status: "UNCONFIRMED",
    evidence: null,
    url: CREATE_URL,
  });
});

test("create item URL with English success text is PUBLISHED via message", () => {
  const result = detectPublishEvidence({
    url: CREATE_URL,
    bodyText: "Your listing is now published.",
  });
  assert.equal(result.status, "PUBLISHED");
  assert.equal(result.evidence, "message");
});

test("create item URL with Indonesian success text is PUBLISHED via message", () => {
  const result = detectPublishEvidence({
    url: CREATE_URL,
    bodyText: "Iklan Anda sudah diterbitkan.",
  });
  assert.equal(result.status, "PUBLISHED");
  assert.equal(result.evidence, "message");
});

test("redirected to item URL is PUBLISHED via url", () => {
  const url = "https://www.facebook.com/marketplace/item/123";
  const result = detectPublishEvidence({ url, bodyText: "" });
  assert.deepEqual(result, {
    status: "PUBLISHED",
    evidence: "url",
    url,
  });
});

test("T0 success example: item URL after publish is PUBLISHED via url", () => {
  const url = "https://www.facebook.com/marketplace/item/123456789/";
  const result = detectPublishEvidence({ url, bodyText: "" });
  assert.equal(result.status, "PUBLISHED");
  assert.equal(result.evidence, "url");
});

test("landing on homepage or marketplace root is UNCONFIRMED", () => {
  for (const url of [
    "https://www.facebook.com/",
    "https://www.facebook.com/marketplace/",
    "https://www.facebook.com/marketplace/you/selling",
  ]) {
    const result = detectPublishEvidence({ url, bodyText: "" });
    assert.equal(result.status, "UNCONFIRMED", `${url} must not be publish evidence`);
    assert.equal(result.evidence, null);
  }
});

test("empty URL is UNCONFIRMED, never counted as navigation", () => {
  const result = detectPublishEvidence({ url: "", bodyText: "" });
  assert.equal(result.status, "UNCONFIRMED");
  assert.equal(result.evidence, null);
});

test("login and checkpoint redirects are not publish evidence", () => {
  assert.equal(
    detectPublishEvidence({ url: "https://www.facebook.com/login/?next=x" }).status,
    "UNCONFIRMED",
  );
  assert.equal(
    detectPublishEvidence({ url: "https://www.facebook.com/checkpoint/123" }).status,
    "UNCONFIRMED",
  );
  assert.equal(
    detectPublishEvidence({ url: "https://www.facebook.com/marketplace/item/1" }).status,
    "PUBLISHED",
  );
});

test("empty URL with success text is still PUBLISHED via message", () => {
  const result = detectPublishEvidence({ url: "", bodyText: "Listing published" });
  assert.equal(result.status, "PUBLISHED");
  assert.equal(result.evidence, "message");
});

test("shouldRetryAfterUnconfirmed only true when checked and not found", () => {
  assert.equal(
    shouldRetryAfterUnconfirmed({ checkedListing: true, listingExists: false }),
    true,
  );
  assert.equal(
    shouldRetryAfterUnconfirmed({ checkedListing: true, listingExists: true }),
    false,
  );
  assert.equal(
    shouldRetryAfterUnconfirmed({ checkedListing: false, listingExists: false }),
    false,
  );
  assert.equal(shouldRetryAfterUnconfirmed(), false);
  assert.equal(shouldRetryAfterUnconfirmed({}), false);
});

test("isCreateItemUrl handles query strings and hashes", () => {
  assert.equal(
    isCreateItemUrl(
      "https://www.facebook.com/marketplace/create/item?ref=foo&x=1#hash",
    ),
    true,
  );
  assert.equal(isCreateItemUrl(CREATE_URL + "?a=b"), true);
  assert.equal(isCreateItemUrl("https://www.facebook.com/marketplace/item/123"), false);
  assert.equal(isCreateItemUrl(""), false);
  assert.equal(isCreateItemUrl("not a url"), false);
});

test("isPublishSuccessText matches both languages", () => {
  assert.equal(isPublishSuccessText("Your item was published"), true);
  assert.equal(isPublishSuccessText("Listing berhasil diterbitkan"), true);
  assert.equal(isPublishSuccessText("Berhasil dipublikasikan"), true);
  assert.equal(isPublishSuccessText("still editing"), false);
  assert.equal(isPublishSuccessText(null), false);
});

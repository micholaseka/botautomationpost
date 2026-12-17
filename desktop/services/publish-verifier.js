// Publish evidence verifier (PRD 7.2).
// A listing is only PUBLISHED when there is hard evidence: the page reports
// a success message, or the browser reached the known listing item URL.
// Any other URL (including the homepage) is UNCONFIRMED and must NOT be
// retried blindly.

export const CREATE_ITEM_PATH = "/marketplace/create/item";

// Known success destination observed after publishing a Marketplace listing.
export const SUCCESS_ITEM_PATH = /^\/marketplace\/item\/\d+\/?$/i;

export const SUCCESS_TEXT_PATTERN =
  /(your listing (is|was) (now )?(published|live)|listing published|your item (is|was) (now )?published|iklan anda (sudah |telah )?diterbitkan|barang anda (sudah |telah )?diterbitkan|listing berhasil diterbitkan|berhasil menerbitkan|berhasil dipublikasikan)/i;

/**
 * True when the URL's path contains the create-item path.
 * Query string and hash are ignored.
 * Non-URL / empty input returns false.
 */
export function isCreateItemUrl(url) {
  if (!url) return false;
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    return false;
  }
  return parsed.pathname.includes(CREATE_ITEM_PATH);
}

/** Pattern test against the page body text. */
export function isPublishSuccessText(text) {
  return SUCCESS_TEXT_PATTERN.test(String(text || ""));
}

const BLOCKED_URL_PATTERN = /\/(login|checkpoint|recover|two_step|help\/contact)(\/|$|\?)/i;

/** Login/checkpoint pages are not evidence of a successful publish. */
export function isBlockedNavigationUrl(url) {
  try {
    return BLOCKED_URL_PATTERN.test(new URL(String(url)).pathname);
  } catch {
    return false;
  }
}

/**
 * Decide publish status from observable evidence.
 * - Reached the known listing item URL           => PUBLISHED via "url".
 * - Success text present                         => PUBLISHED via "message".
 * - Any other URL or no evidence                 => UNCONFIRMED.
 * Empty/garbage URL and homepage never count as navigation.
 */
export function detectPublishEvidence({ url = "", bodyText = "" } = {}) {
  const rawUrl = String(url || "");

  if (
    rawUrl &&
    isValidUrl(rawUrl) &&
    !isBlockedNavigationUrl(rawUrl) &&
    isSuccessItemUrl(rawUrl)
  ) {
    return { status: "PUBLISHED", evidence: "url", url: rawUrl };
  }

  if (isPublishSuccessText(bodyText)) {
    return { status: "PUBLISHED", evidence: "message", url: rawUrl };
  }

  return { status: "UNCONFIRMED", evidence: null, url: rawUrl };
}

/**
 * Retry gate after an UNCONFIRMED publish.
 *
 * Caller MUST first inspect the listings page and pass the result:
 * - checkedListing: the listings page was actually checked.
 * - listingExists:  the item was found there.
 *
 * Retry is allowed only when the listings page was checked and the item is
 * absent. The caller may then retry at most once.
 */
export function shouldRetryAfterUnconfirmed({
  checkedListing = false,
  listingExists = false,
} = {}) {
  return checkedListing === true && listingExists === false;
}

function isValidUrl(value) {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function isSuccessItemUrl(value) {
  try {
    return SUCCESS_ITEM_PATH.test(new URL(value).pathname);
  } catch {
    return false;
  }
}

/**
 * storeHandoff.ts — WHAT LEAVES THE APP WHEN A STORE PAGE OPENS (vc78 P0).
 *
 * THE OWNER'S P0 (2026-12-30): the money-path store handoff must be
 *   • reliable — a valid HTTPS store URL must not land on "NoteSnap could not
 *     open that store page" on the first tap;
 *   • attributable — Sheet Music Direct keeps `tid=67650&affiliateId=67650`,
 *     Virtual Sheet Music keeps `af=notesnap`, Musicnotes keeps its own `w=`
 *     query, through query building, encoding and redirects;
 *   • diagnosable — a structured logcat event for every outbound store launch
 *     (host + parameter KEYS only, never a value), and a `__DEV__`-only QA
 *     readout so an on-device tester can confirm attribution on any piece.
 *
 * PURE: no react, no react-native, no expo, no network. Compiled by
 * tsconfig.tier1.json and guarded by scripts/vc78StoreHandoff.test.ts.
 *
 * THE ONE RULE ABOUT SECRETS: the production log line (`storeLaunchLogLine`)
 * carries the host, the parameter KEYS and an attribution verdict — never a
 * parameter VALUE. The QA readout (`storeAttributionReadout`) does print the
 * values and is rendered ONLY under `__DEV__`.
 */

export type StoreProvider =
  | 'sheetmusicdirect'
  | 'musicnotes'
  | 'virtualsheetmusic'
  | 'unknown';

/** The affiliate id every Sheet Music Direct link must carry (owner 09-14). */
export const STORE_SMD_AFFILIATE_ID = '67650';
/** The signed Virtual Sheet Music code (`af=notesnap`, owner 11-27). */
export const STORE_VSM_AFFILIATE_CODE = 'notesnap';

/** The production logcat tag — one stable, greppable token. */
export const STORE_HANDOFF_LOG_TAG = 'NoteSnapStoreHandoff';
/** The QA readout's testID (rendered only when `__DEV__`). */
export const STORE_ATTRIBUTION_READOUT_TESTID = 'store-attribution-readout';
/** The production URL bar's testID (rendered in EVERY build — not `__DEV__`). */
export const STORE_URL_BAR_TESTID = 'store-url-bar';

/**
 * THE PRODUCTION URL BAR TEXT (owner-approved, vc78): the page's host + path +
 * query, exactly as the WebView is loading it — no scheme, no fragment. Shown on
 * screen in every build so the affiliate parameters that actually reached the
 * store can be read from the device itself. Written with a regex (no `new URL`)
 * so it runs in Hermes and a malformed address degrades to the raw text.
 */
export function storeUrlBarText(url: unknown): string {
  const text = typeof url === 'string' ? url.trim() : '';
  if (text === '') return '';
  const noHash = text.replace(/#[\s\S]*$/, '');
  const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)([^?#]*)(\?[\s\S]*)?$/i.exec(noHash);
  if (!match) return noHash;
  const host = match[1].toLowerCase();
  const path = match[2] === '' ? '/' : match[2];
  const query = match[3] ?? '';
  return `${host}${path}${query}`;
}

/** Is this a usable https store URL at all? (Anything else is not a store page.) */
export function isHttpsStoreUrl(url: unknown): boolean {
  const text = typeof url === 'string' ? url.trim() : '';
  if (!/^https:\/\//i.test(text)) return false;
  return /^https:\/\/[a-z0-9.-]+/i.test(text);
}

/** The host, lower-cased, without `www.` and without a port. Regex, not `new URL`. */
export function storeHost(url: unknown): string {
  const text = typeof url === 'string' ? url.trim() : '';
  const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(text);
  if (!match) return '';
  return match[1].toLowerCase().replace(/:\d+$/, '').replace(/^www\./, '');
}

/** Which retailer a URL belongs to. */
export function storeProviderFor(url: unknown): StoreProvider {
  const host = storeHost(url);
  if (host === 'sheetmusicdirect.com' || host.endsWith('.sheetmusicdirect.com')) {
    return 'sheetmusicdirect';
  }
  if (host === 'musicnotes.com' || host.endsWith('.musicnotes.com')) return 'musicnotes';
  if (host === 'virtualsheetmusic.com' || host.endsWith('.virtualsheetmusic.com')) {
    return 'virtualsheetmusic';
  }
  return 'unknown';
}

/** One `key=value` pair of a URL's query string. */
export interface StoreParam {
  key: string;
  value: string;
}

/**
 * The URL's query parameters, decoded, in order. Written with a regex (no
 * `new URL`) so it runs unchanged under plain Node and in Hermes, and so a
 * malformed percent-sequence degrades to the raw text instead of throwing.
 */
export function storeQueryParams(url: unknown): StoreParam[] {
  const text = typeof url === 'string' ? url.trim() : '';
  const at = text.indexOf('?');
  if (at < 0) return [];
  const hash = text.indexOf('#', at);
  const query = hash < 0 ? text.slice(at + 1) : text.slice(at + 1, hash);
  if (query === '') return [];
  const out: StoreParam[] = [];
  for (const part of query.split('&')) {
    if (part === '') continue;
    const eq = part.indexOf('=');
    const rawKey = eq < 0 ? part : part.slice(0, eq);
    const rawValue = eq < 0 ? '' : part.slice(eq + 1);
    out.push({ key: safeDecode(rawKey), value: safeDecode(rawValue) });
  }
  return out;
}

function safeDecode(value: string): string {
  const text = value.replace(/\+/g, ' ');
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The value of a query parameter ('' when absent). */
export function storeParamValue(url: unknown, key: string): string {
  for (const param of storeQueryParams(url)) {
    if (param.key === key) return param.value;
  }
  return '';
}

/** Every parameter KEY, de-duplicated and sorted — no values. */
export function storeParamKeys(url: unknown): string[] {
  const keys: string[] = [];
  for (const param of storeQueryParams(url)) {
    if (param.key !== '' && keys.indexOf(param.key) < 0) keys.push(param.key);
  }
  return keys.sort();
}

/** What attribution a store URL carries. */
export type StoreAttribution =
  | 'smd-tagged'
  | 'vsm-tagged'
  | 'musicnotes-search'
  | 'missing'
  | 'none';

/** The facts of one store handoff — everything a log line or a readout needs. */
export interface StoreHandoffFacts {
  url: string;
  valid: boolean;
  provider: StoreProvider;
  host: string;
  /** Parameter KEYS only (never values). */
  paramKeys: string[];
  /** Sheet Music Direct: `tid=67650` present. */
  smdTid: boolean;
  /** Sheet Music Direct: `affiliateId=67650` present. */
  smdAffiliateId: boolean;
  /** Virtual Sheet Music: `af=notesnap` present. */
  vsmAf: boolean;
  /** Musicnotes: a non-empty `w` search query is present. */
  musicnotesQuery: boolean;
  attribution: StoreAttribution;
}

/**
 * THE FACTS. One reader for every store URL the app can open.
 */
export function storeHandoffFacts(url: unknown): StoreHandoffFacts {
  const text = typeof url === 'string' ? url.trim() : '';
  const provider = storeProviderFor(text);
  const valid = isHttpsStoreUrl(text);
  const smdTid = storeParamValue(text, 'tid') === STORE_SMD_AFFILIATE_ID;
  const smdAffiliateId =
    storeParamValue(text, 'affiliateId') === STORE_SMD_AFFILIATE_ID;
  const vsmAf = storeParamValue(text, 'af') === STORE_VSM_AFFILIATE_CODE;
  const musicnotesQuery = storeParamValue(text, 'w').trim() !== '';
  let attribution: StoreAttribution = 'none';
  if (provider === 'sheetmusicdirect') {
    attribution = smdTid && smdAffiliateId ? 'smd-tagged' : 'missing';
  } else if (provider === 'virtualsheetmusic') {
    attribution = vsmAf ? 'vsm-tagged' : 'missing';
  } else if (provider === 'musicnotes') {
    // Musicnotes has NO affiliate programme (UX-only secondary CTA) — what it
    // must keep is its own `w` search query, never an SMD parameter.
    attribution = musicnotesQuery ? 'musicnotes-search' : 'missing';
  }
  return {
    url: text,
    valid,
    provider,
    host: storeHost(text),
    paramKeys: storeParamKeys(text),
    smdTid,
    smdAffiliateId,
    vsmAf,
    musicnotesQuery,
    attribution,
  };
}

/**
 * THE MONEY-PATH INVARIANT: does this outbound store URL still pay us / still
 * search the right words?
 *   • Sheet Music Direct → `tid=67650` AND `affiliateId=67650`, on the search
 *     route (never a canonical `/genre/` or `/artist/` page, which drops both);
 *   • Virtual Sheet Music → `af=notesnap` on the search route;
 *   • Musicnotes → a non-empty `w` query and NO Sheet Music Direct parameter.
 */
export function storeUrlKeepsAttribution(url: unknown): boolean {
  const facts = storeHandoffFacts(url);
  if (!facts.valid) return false;
  if (facts.provider === 'sheetmusicdirect') {
    if (/\/genre\/|\/artist\//i.test(facts.url)) return false;
    return facts.smdTid && facts.smdAffiliateId;
  }
  if (facts.provider === 'virtualsheetmusic') {
    return facts.vsmAf;
  }
  if (facts.provider === 'musicnotes') {
    if (facts.smdTid || facts.smdAffiliateId) return false;
    return facts.musicnotesQuery;
  }
  return false;
}

/**
 * THE PRODUCTION LOGCAT EVENT — structured, one line, and VALUE-FREE: the
 * provider, the host, the parameter KEYS and the attribution verdict. No query
 * value, no token, no secret ever reaches the production log.
 */
export function storeLaunchLogLine(url: unknown): string {
  const facts = storeHandoffFacts(url);
  const keys = facts.paramKeys.length > 0 ? facts.paramKeys.join(',') : '-';
  return (
    `${STORE_HANDOFF_LOG_TAG} provider=${facts.provider} host=${facts.host || '-'} ` +
    `params=${keys} attribution=${facts.attribution}`
  );
}

/**
 * THE QA READOUT — the values, for a `__DEV__` build only. It names the
 * provider, the host, each parameter as `key=value`, and whether the money-path
 * invariant holds. NEVER render this outside `__DEV__`.
 */
export function storeAttributionReadout(url: unknown): string {
  const facts = storeHandoffFacts(url);
  const pairs = storeQueryParams(url).map((p) => `${p.key}=${p.value}`);
  return [
    `store: ${facts.provider}`,
    `host: ${facts.host || '-'}`,
    `params: ${pairs.length > 0 ? pairs.join('  ') : '-'}`,
    `attribution: ${facts.attribution}${storeUrlKeepsAttribution(url) ? ' · invariant OK' : ' · INVARIANT FAILED'}`,
  ].join('\n');
}

/** Every parameter a store URL should carry, for the tests' failure messages. */
export function storeAttributionSummary(url: unknown): string {
  const facts = storeHandoffFacts(url);
  return `${facts.provider} host=${facts.host} keys=[${facts.paramKeys.join(',')}] attribution=${facts.attribution}`;
}

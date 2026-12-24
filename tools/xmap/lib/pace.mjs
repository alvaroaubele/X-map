// X answers its search timeline with 429 once a session has asked for about 50 pages in 15 minutes, however few posts
// those pages hold (abudbakri 20261224T092337Z: 50 answers in 11.6 minutes, then 429). Reads are budgeted in posts;
// this keeps search requests well under that second limit.
export const SEARCH_WINDOW_MS = 15 * 60000;
export const SEARCH_MAX_REQUESTS = 30;

// How long to wait before the next search request, given the times (ms, ascending) of the earlier ones.
export function searchWait(times, now = Date.now(), max = SEARCH_MAX_REQUESTS, windowMs = SEARCH_WINDOW_MS) {
  const recent = times.filter(t => t > now - windowMs);
  return recent.length < max ? 0 : recent[recent.length - max] + windowMs - now;
}

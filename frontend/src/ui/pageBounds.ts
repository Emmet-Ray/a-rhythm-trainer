/** Clamp the selected page to the current list and return its slice bounds. */
export function pageBounds(total: number, requestedPage: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const requested = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
  const page = Math.min(pages, Math.max(1, requested));
  const start = (page - 1) * pageSize;
  return { page, pages, start, end: Math.min(total, start + pageSize) };
}

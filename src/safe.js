/** Only http(s) URLs may become links or image sources: data from APIs is not trusted. */
export function safeHref(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim()) ? url.trim() : undefined;
}

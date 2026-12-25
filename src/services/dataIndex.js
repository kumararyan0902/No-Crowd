let dataIndexPromise = null;

/**
 * Loads and caches public/data/index.json once per session.
 */
export function getDataIndex() {
  if (!dataIndexPromise) {
    const base =
      (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/';
    dataIndexPromise = fetch(`${base}data/index.json`)
      .then(async (res) => {
        if (!res.ok) return null;
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) return null;
        const parsed = await res.json();
        return parsed && typeof parsed === 'object' ? parsed : null;
      })
      .catch(() => null);
  }
  return dataIndexPromise;
}

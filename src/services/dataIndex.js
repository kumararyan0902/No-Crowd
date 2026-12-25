let dataIndexPromise = null;

/**
 * Loads and caches public/data/index.json once per session.
 */
export function getDataIndex() {
  if (!dataIndexPromise) {
    // Access BASE_URL directly so Vite does not inline every VITE_* var into dist/.
    let base = '/';
    try {
      base = import.meta.env.BASE_URL || '/';
    } catch {
      base = '/';
    }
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

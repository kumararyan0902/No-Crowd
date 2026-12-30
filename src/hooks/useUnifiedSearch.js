import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadSearchIndexesForQuery } from '../services/searchIndexLoader.js';
import {
  MAX_SEARCH_RESULTS,
  MIN_SEARCH_CHARS,
  normalizeUnifiedQuery,
  rankUnifiedResults,
} from '../utils/unifiedSearch.js';

export const UNIFIED_SEARCH_PLACEHOLDER = 'Search district, city or place...';

/**
 * Shared lazy-loading unified search state for both landing and district search boxes.
 * Never loads search JSON until the user starts typing, and never calls Nominatim while typing.
 */
export function useUnifiedSearch(query, { minChars = MIN_SEARCH_CHARS, limit = MAX_SEARCH_RESULTS } = {}) {
  const [indexes, setIndexes] = useState(null);
  const [isLoadingIndex, setIsLoadingIndex] = useState(false);
  const reqIdRef = useRef(0);
  const normalized = normalizeUnifiedQuery(query);

  useEffect(() => {
    if (!normalized) {
      return undefined;
    }
    const reqId = ++reqIdRef.current;
    setIsLoadingIndex(true);
    loadSearchIndexesForQuery(normalized)
      .then((loaded) => {
        if (reqIdRef.current === reqId) {
          setIndexes(loaded);
          setIsLoadingIndex(false);
        }
      })
      .catch(() => {
        if (reqIdRef.current === reqId) {
          setIsLoadingIndex(false);
        }
      });
    return () => {
      if (reqIdRef.current === reqId) {
        reqIdRef.current += 1;
      }
    };
  }, [normalized]);

  const results = useMemo(() => {
    if (normalized.length < minChars || !indexes) return [];
    return rankUnifiedResults(query, indexes, { limit, minChars });
  }, [query, normalized, indexes, limit, minChars]);

  const ensureLoaded = useCallback(async (rawText) => {
    const clean = normalizeUnifiedQuery(rawText);
    if (!clean) return [];
    const loaded = await loadSearchIndexesForQuery(clean);
    setIndexes(loaded);
    return rankUnifiedResults(rawText, loaded, { limit, minChars });
  }, [limit, minChars]);

  return {
    results,
    isLoadingIndex,
    meetsMinChars: normalized.length >= minChars,
    ensureLoaded,
  };
}

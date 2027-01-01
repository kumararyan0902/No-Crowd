/**
 * Pure, testable helper for restoring a saved suggestion draft after an OAuth redirect.
 * Never auto-submits. Logs only a short message on failure (no draft contents or tokens).
 */
export async function restoreSavedSuggestion({
  saved,
  dataIndex,
  selectedDate,
  getStateDistrictKey,
  loadDistrictPipeline,
  onRestoreDraft,
  onOpenModal,
  onClearDraft,
  onError = (msg) => console.error(msg),
}) {
  if (!saved || !dataIndex?.districts) {
    return { restored: false, reason: 'none' };
  }

  const sName = saved.district?.state_name;
  const dName = saved.district?.district_name;
  if (!saved.draft || !sName || !dName) {
    onClearDraft?.();
    return { restored: false, reason: 'invalid' };
  }

  const key = getStateDistrictKey(sName, dName);
  const indexEntry = key ? dataIndex.districts[key] : null;
  if (!indexEntry) {
    onClearDraft?.();
    return { restored: false, reason: 'district_not_found' };
  }

  const restoredDraft = {
    ...saved.draft,
    ...(saved.pickedPoint?.lat != null && saved.pickedPoint?.lng != null
      ? { lat: saved.pickedPoint.lat, lng: saved.pickedPoint.lng }
      : {}),
  };

  const isProvisional = !saved.district?.id;
  const provisionalDistrict = {
    id: saved.district?.id || null,
    state_name: indexEntry.state || sName,
    district_name: indexEntry.district || dName,
    center_lat: indexEntry.centroid?.[0] ?? null,
    center_lng: indexEntry.centroid?.[1] ?? null,
    bbox: indexEntry.bbox || null,
    isProvisional,
  };

  try {
    await loadDistrictPipeline(provisionalDistrict, selectedDate, {
      isProvisional,
      dataIndex,
    });
    onRestoreDraft?.(restoredDraft);
    onOpenModal?.();
    return { restored: true, reason: 'ok' };
  } catch {
    onError?.('Could not restore suggestion draft after sign-in.');
    onClearDraft?.();
    return { restored: false, reason: 'pipeline_failed' };
  }
}

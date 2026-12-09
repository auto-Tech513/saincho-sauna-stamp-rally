import { haversineDistanceKm } from "./nearby.js";

// 「行きたい」巡回プランの並び替え（純粋関数）
// 入力の施設列を都道府県ごとにまとめ、座標のある施設は最寄りチェーンでつなぐ。
// 座標のない施設は、その県の末尾に入力順のまま置く（距離は付けない）。

function hasUsableCoords(facility) {
  const rawLat = facility?.lat;
  const rawLng = facility?.lng;
  // null・空文字は Number() で 0 に化けるため、座標なしとして明示的に弾く
  if (rawLat === null || rawLat === undefined || rawLat === ""
    || rawLng === null || rawLng === undefined || rawLng === "") return false;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  return Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function orderTourStops(facilities) {
  const located = [];
  const unlocated = [];
  for (const facility of facilities || []) {
    (hasUsableCoords(facility) ? located : unlocated).push(facility);
  }
  const stops = [];
  const remaining = [...located];
  let previous = null;
  while (remaining.length) {
    let bestIndex = 0;
    if (previous) {
      let bestDistance = Number.POSITIVE_INFINITY;
      remaining.forEach((facility, index) => {
        const distance = haversineDistanceKm(
          Number(previous.lat), Number(previous.lng),
          Number(facility.lat), Number(facility.lng),
        );
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      });
    }
    const [facility] = remaining.splice(bestIndex, 1);
    stops.push({
      facility,
      legKm: previous
        ? haversineDistanceKm(Number(previous.lat), Number(previous.lng), Number(facility.lat), Number(facility.lng))
        : null,
    });
    previous = facility;
  }
  for (const facility of unlocated) stops.push({ facility, legKm: null });
  return stops;
}

export function buildTourPlan(facilities, prefectureOrder = []) {
  const orderIndex = new Map(prefectureOrder.map((name, index) => [name, index]));
  const groupsByPrefecture = new Map();
  for (const facility of facilities || []) {
    const prefecture = String(facility?.prefecture || "").trim() || "その他";
    if (!groupsByPrefecture.has(prefecture)) groupsByPrefecture.set(prefecture, []);
    groupsByPrefecture.get(prefecture).push(facility);
  }
  const prefectures = [...groupsByPrefecture.keys()].sort((a, b) => {
    const aOrder = orderIndex.has(a) ? orderIndex.get(a) : Number.POSITIVE_INFINITY;
    const bOrder = orderIndex.has(b) ? orderIndex.get(b) : Number.POSITIVE_INFINITY;
    return aOrder - bOrder;
  });
  let totalDistanceKm = 0;
  const locatedStops = (facilities || []).filter(hasUsableCoords).length;
  const groups = prefectures.map((prefecture) => {
    const stops = orderTourStops(groupsByPrefecture.get(prefecture));
    let distanceKm = 0;
    for (const stop of stops) {
      if (Number.isFinite(stop.legKm)) distanceKm += stop.legKm;
    }
    totalDistanceKm += distanceKm;
    return { prefecture, stops, distanceKm };
  });
  return {
    groups,
    totalStops: (facilities || []).length,
    totalDistanceKm,
    locatedStops,
  };
}

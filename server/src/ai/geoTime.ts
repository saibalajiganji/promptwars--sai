export function haversineDistanceKm(
  lat1?: number | null,
  lon1?: number | null,
  lat2?: number | null,
  lon2?: number | null
): number | null {
  if (
    lat1 === null ||
    lat1 === undefined ||
    lon1 === null ||
    lon1 === undefined ||
    lat2 === null ||
    lat2 === undefined ||
    lon2 === null ||
    lon2 === undefined
  ) {
    return null;
  }

  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

export function compareLocations(
  lost: {
    city: string;
    area: string;
    locationText: string;
    latitude?: number | null;
    longitude?: number | null;
  },
  found: {
    city: string;
    area: string;
    locationText: string;
    latitude?: number | null;
    longitude?: number | null;
  }
): { score: number; distanceKm: number | null; reason: string } {
  const distanceKm = haversineDistanceKm(
    lost.latitude,
    lost.longitude,
    found.latitude,
    found.longitude
  );

  const sameCity = lost.city.trim().toLowerCase() === found.city.trim().toLowerCase();
  const sameArea = lost.area.trim().toLowerCase() === found.area.trim().toLowerCase();

  const textWordsA = new Set(
    `${lost.area} ${lost.locationText}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2)
  );
  const textWordsB = new Set(
    `${found.area} ${found.locationText}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2)
  );
  let landmarkHits = 0;
  textWordsA.forEach((w) => {
    if (textWordsB.has(w)) landmarkHits++;
  });

  if (distanceKm !== null) {
    let geoScore = 10;
    if (distanceKm <= 0.5) geoScore = 100;
    else if (distanceKm <= 1.5) geoScore = 92;
    else if (distanceKm <= 3.5) geoScore = 82;
    else if (distanceKm <= 8) geoScore = 68;
    else if (distanceKm <= 20) geoScore = 48;
    else if (distanceKm <= 50) geoScore = 26;
    else geoScore = 10;

    if (sameArea && geoScore < 90) geoScore = Math.min(100, geoScore + 10);
    if (landmarkHits > 0) geoScore = Math.min(100, geoScore + Math.min(8, landmarkHits * 4));

    return {
      score: Math.round(geoScore),
      distanceKm,
      reason: `Approximate distance ${distanceKm} km (${found.area}, ${found.city})${
        landmarkHits > 0 ? ` with ${landmarkHits} shared area/landmark cue(s)` : ''
      }.`,
    };
  }

  let textScore = 15;
  if (sameCity && sameArea) textScore = 92;
  else if (sameCity) textScore = 65 + Math.min(25, landmarkHits * 10);
  else if (landmarkHits > 0) textScore = 45;

  return {
    score: Math.round(Math.min(100, textScore)),
    distanceKm: null,
    reason: sameCity
      ? `Same city (${found.city})${sameArea ? ` and matching area (${found.area})` : ''}.`
      : `Different cities (${lost.city} vs ${found.city}).`,
  };
}

export function compareTimestamps(
  lostTimestampMs: number,
  foundTimestampMs: number
): { score: number; hoursDiff: number; reason: string } {
  const diffHours = (foundTimestampMs - lostTimestampMs) / (1000 * 60 * 60);
  const roundedHours = Number(diffHours.toFixed(1));

  // If found significantly BEFORE lost (beyond a 3-hour human memory/clock tolerance), timeline is unlikely
  if (diffHours < -24) {
    return {
      score: 12,
      hoursDiff: roundedHours,
      reason: `Found timestamp appears ${Math.abs(roundedHours).toFixed(0)}h before reported loss.`,
    };
  }
  if (diffHours < -3) {
    return {
      score: 45,
      hoursDiff: roundedHours,
      reason: `Found timestamp is slightly earlier (${Math.abs(roundedHours)}h) than estimated loss time; possible time approximation.`,
    };
  }
  if (diffHours <= 6) {
    return {
      score: 98,
      hoursDiff: roundedHours,
      reason: `Found within ${Math.max(0, roundedHours)} hours of loss — highly consistent timeline.`,
    };
  }
  if (diffHours <= 24) {
    return {
      score: 92,
      hoursDiff: roundedHours,
      reason: `Found ${roundedHours} hours after loss — very compatible timeline.`,
    };
  }
  if (diffHours <= 72) {
    return {
      score: 82,
      hoursDiff: roundedHours,
      reason: `Found ${(diffHours / 24).toFixed(1)} days after loss — realistic timeline.`,
    };
  }
  if (diffHours <= 24 * 14) {
    return {
      score: 65,
      hoursDiff: roundedHours,
      reason: `Found ${(diffHours / 24).toFixed(0)} days after loss.`,
    };
  }
  if (diffHours <= 24 * 45) {
    return {
      score: 42,
      hoursDiff: roundedHours,
      reason: `Found ${(diffHours / 24).toFixed(0)} days after loss — wider gap.`,
    };
  }
  return {
    score: 22,
    hoursDiff: roundedHours,
    reason: `Found ${(diffHours / 24).toFixed(0)} days after loss.`,
  };
}

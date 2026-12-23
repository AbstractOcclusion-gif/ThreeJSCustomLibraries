// Rank at ingestion. Width alone cannot distinguish a wide service road
// from an arterial, or a headwater marked "Principal" from a trunk river.
const MARKED_WIDTH_M = 6.2;
const MIN_ORDER = 4;
const BROAD_RIVER_M = 12;
// Annual mean discharge, in cubic metres per second. A visibility
// threshold, independent of the current animation and replay clock.
export const MIN_DISCHARGE_M3S = 1;

// Only consume fields that declare units. Never infer discharge from
// channel width, rank or a direction vector. Zero is a valid measurement.
export function showChannel(p, fallback) {
  for (const raw of [p.mean_discharge_m3s, p.discharge_m3s, p.debit_m3_s]) {
    if (typeof raw !== 'number' && !(typeof raw === 'string' && /^\d+(?:[.,]\d+)?$/.test(raw.trim()))) continue;
    const q = typeof raw === 'number' ? raw : Number(raw.replace(',', '.'));
    if (Number.isFinite(q) && q >= 0) return q >= MIN_DISCHARGE_M3S;
  }
  return fallback;
}

export function principalRiver(p, osm, metres) {
  if (osm) return p.class === 'river' && metres >= BROAD_RIVER_M;
  // Some IGN stream centre lines share all the rank fields of the
  // receiving river. A generic stream prefix is negative evidence only.
  if (/^(?:(?:le|la)\s+)?(?:ruisseau|ruisselet|ru|ravin|fossé|torrent)\b/i.test(
    p.cpx_toponyme_de_cours_d_eau?.trim?.() || '',
  )) return false;
  if (!/^Ecoulement naturel$/i.test(p.nature) || /^(false|non|0)$/i.test(p.reseau_principal_coulant)
      || /^Secondaire/i.test(p.type_de_bras)) return false;
  const broad = metres >= BROAD_RIVER_M || /(?:plus de|supérieur.*à) 50/i.test(p.classe_de_largeur);
  if (!broad && metres <= 5) return false;
  const order = Number(p.numero_d_ordre);
  if (order > 0 && order < MIN_ORDER) return false;
  // Old surveys may only give a width class. Require the broad class
  // unless the provider confirms both the main network and river order.
  return broad || (order >= MIN_ORDER && /^(true|oui|1)$/i.test(p.reseau_principal_coulant));
}

export function mainRoad(p, osm, metres) {
  if (metres < MARKED_WIDTH_M) return false;
  if (osm) return /^(motorway|trunk|primary)$/.test(p.class) && !Number(p.ramp);
  return /^(1|2)$/.test(p.importance) || /^Autoroute$/i.test(p.nature);
}

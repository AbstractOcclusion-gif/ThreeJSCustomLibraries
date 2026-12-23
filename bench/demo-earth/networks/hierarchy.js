// Rank at ingestion. Width alone cannot distinguish a wide service road
// from an arterial, or a headwater marked "Principal" from a trunk river.
const MARKED_WIDTH_M = 6.2;
const MIN_ORDER = 4;
export const BROAD_RIVER_M = 12;
// Static water uses B=0. Distinguish mapped banks and broad channels
// from minor centre lines without touching contact or adding a sampler.
// The lowest possible B+A of a flowing vector is 77.
export const BANKED_WATER = 48;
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

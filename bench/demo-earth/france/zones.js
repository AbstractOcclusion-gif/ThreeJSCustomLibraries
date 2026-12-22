// Places for fast travel. Hours are UTC on the clock of the June archive, chosen for
// the light and for the weather that ERA5 recorded there on 21 June 2020.
const zone = (name, lat, lon, heading, agl, hour, note) => ({name, lat, lon, heading, agl, hour, note});
export const ZONES = Object.freeze({
  'Home and France': [
    zone('Lacabarède', 43.4696, 2.55, 92, 450, 8, 'Clear morning'),
    zone('Toulouse', 43.6, 1.44, 150, 900, 18, 'Evening cumulus'),
    zone('Cerbère and Portbou', 42.47, 3.15, 190, 450, 8, 'Border by the sea'),
    zone('Mont Blanc', 45.95, 6.75, 140, 1500, 9, 'Cloud on the peaks'),
    zone('Brest and Crozon', 48.33, -4.75, 95, 500, 12, 'Atlantic deck'),
  ],
  'Real weather that day': [
    zone('London', 51.5, -0.1, 250, 600, 12, 'Cloud streets'),
    zone('Sea off Peru', -20, -80, 200, 2300, 17, 'Sea of cloud'),
    zone('Amazon', -3, -62, 90, 900, 18, 'Tall towers'),
    zone('San Francisco', 37.8, -122.6, 80, 600, 18, 'Morning fog'),
    zone('Cape Town', -33.97, 18.25, 90, 1100, 9, 'Low cloud'),
    zone('Southern Ocean', -45, 50, 90, 400, 9, 'Sea fog'),
  ],
  Mountains: [
    zone('Everest', 27.75, 86.75, 35, 1500, 4),
    zone('Fuji', 35.2, 138.6, 55, 1500, 0),
    zone('Kilimanjaro', -3.25, 37.15, 45, 2000, 6),
    zone('Patagonia', -49.32, -72.7, 280, 1500, 16),
    zone('Milford Sound', -44.55, 167.75, 130, 900, 2),
    zone('Grand Canyon', 36.08, -112.3, 85, 700, 15),
  ],
  'Coasts and islands': [
    zone('Rio de Janeiro', -23, -43.1, 320, 700, 12),
    zone('Moorea and Tahiti', -17.42, -149.85, 170, 800, 19),
    zone('Kauai', 22.25, -159.7, 120, 700, 19),
    zone('Santorini', 36.3, 25.4, 0, 700, 15),
    zone('La Réunion', -20.95, 55.35, 140, 1500, 6),
    zone('Azores', 38.5, -28.5, 60, 900, 12),
  ],
  'Deserts and ice': [
    zone('Namib dunes', -24.75, 15.2, 90, 600, 6),
    zone('Eye of the Sahara', 21.12, -11.65, 90, 2500, 8),
    zone('Uluru', -25.34, 130.9, 90, 500, 0),
    zone('Ilulissat, Greenland', 69.2, -51.3, 90, 600, 15),
  ],
  Cities: [
    zone('Paris', 48.85, 2.2, 85, 600, 9),
    zone('New York', 40.62, -74.05, 15, 700, 14),
    zone('Kyoto', 34.95, 135.75, 10, 700, 0),
  ],
});

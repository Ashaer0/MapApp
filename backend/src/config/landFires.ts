// Settings of the satellite fires on land (NASA FIRMS). Read by src/listeners/landFires.ts.
// Same key as the sea fires: FIRMS_MAP_KEY in .env (free: https://firms.modaps.eosdis.nasa.gov/api/map_key/).

export interface LandArea {
  name: string; // for the logs
  box: [west: number, south: number, east: number, north: number]; // FIRMS wants this order
}

// The areas we ask FIRMS about. Only hot spots inside a country the site covers (the country_borders table)
// are kept, so an area can be bigger than needed. Boxes may overlap: a spot read twice is saved once.
export const LAND_AREAS: LandArea[] = [
  // Ukraine and the Russian side of the front (Belgorod, Kursk, Bryansk, Rostov…), Crimea
  { name: 'Ukraine and the Russian border', box: [22.0, 44.0, 42.0, 53.5] },
  // Israel, Gaza, the West Bank, Lebanon, Syria, Jordan
  { name: 'Levant', box: [34.0, 29.0, 42.5, 37.5] },
  { name: 'Iraq', box: [38.7, 29.0, 48.7, 37.4] },
  { name: 'Iran', box: [44.0, 25.0, 63.4, 39.8] },
  // Yemen and the south of Saudi Arabia
  { name: 'Yemen', box: [41.5, 12.0, 54.0, 19.5] },
  { name: 'Sudan', box: [21.8, 8.6, 38.7, 22.3] },
];

export const CHECK_EVERY_MINUTES = 30; // FIRMS adds a pass about 3 hours after the satellite flies over
export const DAYS_TO_READ = 2; // each check reads the last 2 days: a pass missed while the server was down is caught later
export const FIRST_RUN_DAYS = 5; // first run: 5 days (the most FIRMS allows), to learn which places burn every day
export const KEEP_DAYS = 8; // hot spots older than this are deleted

// A place (a ~2 km square, with its 8 neighbours) with heat on this many days of the last week burns all the time:
// a gas flare, a refinery, a factory. Its hot spots are not shown.
export const STEADY_DAYS = 3;
export const STEADY_WINDOW_DAYS = 7;
export const CELL_DEGREES = 0.02;

export const MAX_HOURS = 24; // a hotspot stays on the map this long, like the ones at sea (GET /api/fires)
// (they are kept KEEP_DAYS in the database anyway: the gas-flare check needs a week)

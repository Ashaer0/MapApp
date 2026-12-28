// Settings of the fire hotspots on land (NASA FIRMS), the whole world. Read by src/listeners/landFires.ts.
// Same key as the sea fires: FIRMS_MAP_KEY in .env (free: https://firms.modaps.eosdis.nasa.gov/api/map_key/).

export const CHECK_EVERY_MINUTES = 60; // FIRMS adds a pass about 3 hours after the satellite flies over
export const DAYS_TO_READ = 2; // today and yesterday (UTC): late passes of yesterday are caught too

export const SHOW_HOURS = 24; // a hotspot stays on the map this long, like the ones at sea
export const KEEP_HOURS = 26; // hotspots older than this are deleted
export const KEEP_DAYS = 8; // the squares' days with heat are kept this long (for the gas flare check)

// A place (a ~2 km square, with its 8 neighbours) with heat on this many days of the last week burns all the time:
// a gas flare, a refinery, a factory. Its hotspots are not shown.
export const STEADY_DAYS = 3;
export const STEADY_WINDOW_DAYS = 7;
export const CELL_DEGREES = 0.02;

// The map asks with its zoom. Zoomed out, the hotspots of one square of this size (degrees) come as one dot
// with how many there are; from MAX_GROUPED_ZOOM + 1, each hotspot comes on its own.
export const GROUP_DEGREES: Record<number, number> = { 0: 2, 1: 2, 2: 2, 3: 1, 4: 0.5, 5: 0.25, 6: 0.1 };
export const MAX_GROUPED_ZOOM = 6;
export const WORLD_UP_TO_ZOOM = 3; // up to this zoom the map gets the whole world in one answer; closer, only its view
export const MAX_DOTS = 40_000; // the most dots in one answer

/*
  BIOMES — the kinds of places the journey passes through.
  Each year in story.js picks one. A biome sets the sky, the ground, the
  terrain, the music chord, and which props fill the world.
*/

/*
  The palette follows the arc of a life: a soft peach dawn for childhood,
  golden afternoons for school, grey-green rain, dusk and indigo night for the
  hard years, a cold storm, and a warm sunrise at the end. Colours are muted,
  like light on film, so nothing shouts.
*/
const MORNING = {
  top: '#9fb4d6', hor: '#f4dcc4', bot: '#eed9c3', fog: '#ead6c3', near: 30, far: 170,
  amb: '#fbeadb', ambI: 1.0, sun: '#ffd8aa', sunI: 1.9, glow: 0.85,
  stars: 0, moon: 0, cloudLit: '#fff6ec', cloudShade: '#d6b5a9',
  day: 0.32,
};
const MIDDAY = {
  ...MORNING, top: '#8eaed2', hor: '#f1e1c6', bot: '#eee4d0', fog: '#e4dbca', near: 35, far: 190,
  sun: '#ffe7c0', glow: 0.55, cloudShade: '#b9b6c6',
  day: 0.5,
};
const OCEAN = {
  ...MIDDAY, top: '#11354d', hor: '#3e8b9b', bot: '#143f53', fog: '#2c7183', near: 6, far: 78,
  amb: '#c3e2e3', ambI: 1.1, sun: '#dff4f1', sunI: 1.2, glow: 0,
  cloudLit: '#d2ecec', cloudShade: '#4e8c99',
  day: 0.5,
};
const MONSOON = {
  ...MIDDAY, top: '#6b7880', hor: '#c2c8c2', bot: '#a6aea8', fog: '#b3bab4', near: 18, far: 140,
  amb: '#e4ebe6', ambI: 0.95, sun: '#e6ebe8', sunI: 0.8, glow: 0.1, cloudLit: '#e6eae8', cloudShade: '#808b92',
  day: 0.5,
};
const MOUNTAIN = {
  ...MIDDAY, top: '#7d97bc', hor: '#dfe5ec', bot: '#eef0f3', fog: '#dce2e9', near: 45, far: 280,
  sun: '#fff1dc', sunI: 2.0, glow: 0.7, cloudShade: '#aab6c8',
  day: 0.42,
};
const GOLDEN = {
  ...MOUNTAIN, top: '#7f94be', hor: '#f1cfa7', bot: '#f2dfc9', fog: '#e9d2bb', near: 35, far: 220,
  amb: '#fbecdb', sun: '#ffc891', sunI: 2.0, glow: 1, cloudLit: '#fff2e4', cloudShade: '#d6aa94',
  day: 0.69,
};
const DUSK = {
  ...MIDDAY, top: '#2a2646', hor: '#d6937c', bot: '#3d2f4b', fog: '#685068', near: 25, far: 160,
  amb: '#e9bba8', ambI: 0.75, sun: '#f0a07c', sunI: 1.2, glow: 1,
  stars: 0.35, cloudLit: '#efbba5', cloudShade: '#6c5a7e',
  day: 0.755,
};
const NIGHT = {
  ...DUSK, top: '#14152a', hor: '#3c3a5b', bot: '#1a1830', fog: '#25253e', amb: '#9a97c6', ambI: 0.55,
  sun: '#a3abd8', sunI: 0.45, glow: 0, stars: 1, moon: 1,
  day: 0.93,
};
const LANTERN_NIGHT = { ...NIGHT, hor: '#584463', fog: '#2d2637', amb: '#e7b98e', ambI: 0.6, day: 0.95 };
/** Early-December evenings: the sun low on the road ahead, the whole sky on fire. */
export const DECEMBER_SUNSET = {
  top: '#2c3170', hor: '#ff8a3d', bot: '#ffb36b', fog: '#f2a066', near: 40, far: 280,
  amb: '#ffbe94', ambI: 0.9, sun: '#ff7a2f', sunI: 2.3, glow: 1,
  stars: 0.05, moon: 0, cloudLit: '#ffcf9e', cloudShade: '#8c4a6e',
  day: 0.745,
};
/** Jaipur at dusk: a rose-pink sky to match the city. */
export const PINK_SUNSET = {
  top: '#5a3f86', hor: '#ff9fb4', bot: '#ffc9c6', fog: '#f0aab8', near: 40, far: 260,
  amb: '#ffcbcf', ambI: 0.95, sun: '#ff8aa0', sunI: 2.0, glow: 1,
  stars: 0.08, moon: 0, cloudLit: '#ffd6e0', cloudShade: '#9a5a86',
  day: 0.74,
};
/** Bright, fresh sky-blue days (used in some years; others keep the soft original skies). */
export const FRESH_MORNING = {
  ...MORNING, top: '#3d8fe6', hor: '#d3ebfa', bot: '#eef7fd', fog: '#d8eaf6', near: 40, far: 300,
  amb: '#f4f8fc', ambI: 1.12, sun: '#fff1d8', sunI: 2.1, glow: 0.75, cloudLit: '#ffffff', cloudShade: '#a8bdd1',
  day: 0.33,
};
export const FRESH_MIDDAY = {
  ...MIDDAY, top: '#358ae6', hor: '#cde8fa', bot: '#ecf6fd', fog: '#d6e9f6', near: 40, far: 300,
  amb: '#f5f9fc', ambI: 1.15, sun: '#fff6e4', sunI: 2.2, glow: 0.55, cloudLit: '#ffffff', cloudShade: '#a3b9cf',
  day: 0.5,
};
export const FRESH = { MORNING, MIDDAY, FRESH_MORNING, FRESH_MIDDAY };

/*
  Sunsets scattered through the years, each its own colour (see SUNSETS in layout.js).
*/
export const AMBER_SUNSET = { ...DECEMBER_SUNSET, top: '#3b3566', hor: '#ffb347', bot: '#ffd18a', fog: '#f3b877', sun: '#ffa53a', cloudLit: '#ffe0a8', cloudShade: '#9a6a5a' };
export const VIOLET_SUNSET = { ...DECEMBER_SUNSET, top: '#221d55', hor: '#d77ab8', bot: '#f3a7a0', fog: '#c98aa8', amb: '#e6b3c8', sun: '#ff8f6b', cloudLit: '#f7c1d0', cloudShade: '#5b3f7a' };
export const CRIMSON_SUNSET = { ...DECEMBER_SUNSET, top: '#2a1c3f', hor: '#ff5a3c', bot: '#ff9a62', fog: '#e9785a', amb: '#ffae8c', sun: '#ff4a2a', cloudLit: '#ffb48f', cloudShade: '#6e2f4a' };
export const GOLD_PINK_SUNSET = { ...PINK_SUNSET, top: '#40407a', hor: '#ffc08a', bot: '#ffd9c2', fog: '#f5c3b0', sun: '#ffb070', cloudLit: '#ffe6cf', cloudShade: '#a8708a' };
/** After the storm: a clear, freezing night, the snow glowing, the sky alive with auroras. */
export const AURORA_NIGHT = { top: '#061322', hor: '#123a48', bot: '#0b1b28', fog: '#0f2636', near: 40, far: 300,
  amb: '#a6cde0', ambI: 0.6, sun: '#9fb6d8', sunI: 0.45, glow: 0, stars: 1, moon: 0.5, aurora: 1,
  cloudLit: '#3b5868', cloudShade: '#0d1b26',
  day: 0.97,
};
/** The lantern lake: a deep blue night, warm with lantern light, every star out. */
export const LAKE_NIGHT = {
  top: '#070a1f', hor: '#2a2148', bot: '#0b0d22', fog: '#141633', near: 60, far: 520,
  amb: '#f0b98a', ambI: 0.55, sun: '#8f9bd0', sunI: 0.3, glow: 0, stars: 2, moon: 0.35, aurora: 0,
  cloudLit: '#3c3560', cloudShade: '#141228',
  day: 0.99,
};
/** December nights: deep indigo sky, a warm glow from lights and fires, stars and the moon, a long view for the fireworks. */
export const FESTIVE_NIGHT = {
  ...NIGHT, top: '#0b0d22', hor: '#2c2547', bot: '#120f24', fog: '#1d1a33', near: 40, far: 260,
  amb: '#e9b98f', ambI: 0.5, sun: '#8f9bd0', sunI: 0.35, stars: 1, moon: 1, cloudLit: '#5b5677', cloudShade: '#1e1b33',
  day: 0.9,
};
const SUNRISE = {
  ...MORNING, top: '#899cc5', hor: '#f1c5a6', bot: '#f3e0cd', fog: '#eed6c3', near: 30, far: 180,
  sun: '#ffbf90', glow: 1, cloudLit: '#fff1e7', cloudShade: '#d8a395',
  day: 0.27,
};
const TECH_DUSK = {
  ...DUSK, top: '#1e1b36', hor: '#6c5a98', bot: '#221c3b', fog: '#393057', amb: '#b9afdf', stars: 0.6,
  day: 0.78,
};
const STORM = {
  ...MIDDAY, top: '#3a444f', hor: '#8e979f', bot: '#6f7882', fog: '#7e8892', near: 14, far: 115,
  amb: '#c8d0d8', ambI: 0.85, sun: '#dde3e9', sunI: 0.5, glow: 0,
  cloudLit: '#c8cfd6', cloudShade: '#59626d',
  day: 0.45,
};
const CLEARING = {
  ...MOUNTAIN, top: '#8aa0c7', hor: '#f3d6b1', bot: '#f5e6d3', fog: '#ebd8c5', near: 60, far: 320,
  amb: '#fbeedf', ambI: 1.05, sun: '#ffd29c', sunI: 2.4, glow: 1,
  cloudLit: '#fff5ea', cloudShade: '#cfab96',
  day: 0.29,
};
const CITY_NIGHT = {
  ...NIGHT, top: '#0c0f1b', hor: '#283651', bot: '#0e1119', fog: '#171e2c', near: 25, far: 170,
  amb: '#90a7cb', ambI: 0.5, moon: 0.7,
  day: 0.96,
};

// hill: how hilly the land beside the road is · climb/drop: the road's own elevation
export const BIOMES = {
  home: {
    env: MORNING, ground: '#9db27f', path: '#e6d8bd', hill: 1, grid: 0, pathW: 1.6, flowers: 1,
    props: ['houses', 'trees', 'balloons', 'pollen', 'skyClouds', 'shorePalms', 'balls'], palette: ['#ffe3a3', '#ff9e7a'], chord: 'Fmaj9',
  },
  toys: {
    env: MORNING, ground: '#a1b583', path: '#e6d8bd', hill: 0.8, grid: 0, pathW: 1.6, flowers: 1, real: 0.45,
    props: ['blocks', 'balloons', 'houses', 'trees', 'pollen', 'skyClouds'], palette: ['#ffd6e0', '#ff9eb5'], chord: 'Fmaj9',
  },
  ocean: {
    env: OCEAN, ground: '#cdbf99', path: '#e8dcc0', hill: 0.6, grid: 0, pathW: 1.6, flowers: 0, dive: 13,
    props: ['fish', 'reefFish', 'turtles', 'coral', 'reef', 'seaweed', 'bubbles', 'rays'], palette: ['#7fe0ff', '#2a7fd0'], chord: 'Dmaj9',
  },
  preschool: {
    env: MORNING, ground: '#a3b47c', path: '#e3d3b0', hill: 0.7, grid: 0, pathW: 1.6, flowers: 1, real: 0.45,
    props: ['palms', 'trees', 'balloons', 'pollen', 'skyClouds'], palette: ['#ffe9a3', '#f2a65a'], chord: 'Fmaj9',
  },
  park: {
    env: MIDDAY, ground: '#86a46c', path: '#e9dfc6', hill: 1, grid: 0, pathW: 1.6, flowers: 1,
    props: ['trees', 'kites', 'planes', 'pollen', 'skyClouds'], palette: ['#8fd3ff', '#4f8cff'], chord: 'G69',
  },
  school: {
    env: MIDDAY, ground: '#8fab74', path: '#ddd2bb', hill: 0.5, grid: 0, pathW: 1.8, flowers: 0.5,
    props: ['school', 'trees', 'planes', 'skyClouds'], palette: ['#a6e3ff', '#5a8cff'], chord: 'G69',
  },
  computer: {
    env: MORNING, ground: '#97ae80', path: '#e2dccb', hill: 0.8, grid: 0.25, pathW: 1.6, flowers: 0.6,
    props: ['computer', 'pixels', 'houses', 'skyClouds'], palette: ['#b9f3ff', '#5fa8ff'], chord: 'Fmaj9',
  },
  cityDay: {
    env: MIDDAY, ground: '#8f969c', path: '#3d4046', hill: 0, grid: 0, pathW: 5, flowers: 0, asphalt: 1, cam: { lift: 9 },
    props: ['cityDay', 'cityLamps', 'skyClouds'], palette: ['#ff8f8f', '#4b6cff'], chord: 'C69',
  },
  monsoon: {
    env: MONSOON, ground: '#5f8a5c', path: '#8a7d68', hill: 1.6, grid: 0, pathW: 1.5, flowers: 0, climb: 6,
    props: ['trees', 'rain', 'puddles', 'lowClouds'], palette: ['#a9d6c4', '#4c7f88'], chord: 'Am9',
  },
  mountain: {
    env: STORM, ground: '#e4eaef', path: '#b9bfc4', hill: -3.2, grid: 0, pathW: 1.2, flowers: 0, climb: 40, real: 0.7,
    props: ['pines', 'rocks', 'peaks', 'snow', 'belowClouds'], palette: ['#b9c6d6', '#4f5f78'], chord: 'Am9',
  },
  summit: {
    env: CLEARING, ground: '#86a86a', path: '#d6c7a6', hill: -2.4, grid: 0, pathW: 1.2, flowers: 0.6, real: 1, cam: { lift: 1.5 },
    props: ['falls', 'pines', 'boulders', 'peaks'], palette: ['#ffe2b8', '#6fa8c8'], chord: 'Dmaj9',
  },
  waterfall: {
    env: GOLDEN, ground: '#6f9a62', path: '#d4c7a4', hill: -2.2, grid: 0, pathW: 1.3, flowers: 0.5, drop: true,
    props: ['waterfall', 'pines', 'rocks', 'peaks'], palette: ['#ffe0b0', '#5fb3d8'], chord: 'Dmaj9',
  },
  dusk: {
    env: DUSK, ground: '#463d5c', path: '#6e6286', hill: 0.8, grid: 0, pathW: 1.5, flowers: 0,
    props: ['lamps', 'trees', 'skyClouds'], palette: ['#ffb08a', '#5a3d8c'], chord: 'Em9',
  },
  room: {
    env: NIGHT, ground: '#2f2a45', path: '#5a4f78', hill: 0.5, grid: 0, pathW: 1.5, flowers: 0,
    props: ['room', 'rain', 'games', 'lamps'], palette: ['#7b5cc4', '#2a1d5a'], chord: 'Em9',
  },
  lanterns: {
    env: LANTERN_NIGHT, ground: '#2a2440', path: '#6a5a80', hill: 0.8, grid: 0, pathW: 1.5, flowers: 0,
    props: ['lanterns', 'lamps', 'rainLight'], palette: ['#ffcf8a', '#5a3d8c'], chord: 'Cmaj7',
  },
  farewell: {
    env: SUNRISE, ground: '#97b884', path: '#ead9bd', hill: 0.6, grid: 0, pathW: 1.8, flowers: 1,
    props: ['school', 'petals', 'trees', 'skyClouds'], palette: ['#ffd1b8', '#ff8fa3'], chord: 'Fmaj9',
  },
  campus: {
    env: MIDDAY, ground: '#86a974', path: '#b9b2a4', hill: 0.3, grid: 0, pathW: 2.4, flowers: 0.4,
    props: ['campus', 'trees', 'skyClouds'], palette: ['#ffe9a8', '#e0885a'], chord: 'G69',
  },
  tech: {
    env: TECH_DUSK, ground: '#3a3a4a', path: '#2c2e36', hill: 0, grid: 0, pathW: 4, flowers: 0, asphalt: 1,
    props: ['campus', 'screens', 'fireflies'], palette: ['#c7b8ff', '#5a3dd0'], chord: 'Em9',
  },
  cityNight: {
    env: CITY_NIGHT, ground: '#1a1d24', path: '#26292f', hill: 0, grid: 0, pathW: 5, flowers: 0, asphalt: 1,
    props: ['cityNight', 'constellation', 'fireflies'], palette: ['#1fd1ff', '#3a2bff'], chord: 'Cmaj7',
  },
};

export const CHORDS = {
  Fmaj9: [174.61, 220.0, 261.63, 329.63, 392.0],
  Dmaj9: [146.83, 220.0, 277.18, 329.63, 369.99],
  G69: [196.0, 246.94, 293.66, 329.63, 440.0],
  C69: [130.81, 196.0, 261.63, 293.66, 440.0],
  Am9: [110.0, 164.81, 220.0, 246.94, 392.0],
  Dsus: [146.83, 220.0, 293.66, 392.0, 440.0],
  Em9: [164.81, 196.0, 246.94, 293.66, 369.99],
  Cmaj7: [130.81, 164.81, 196.0, 246.94, 293.66],
};

/** The sky for the present ('today'), from the visitor's own clock. */
export function skyForHour(h) {
  if (h >= 5 && h < 7) return SUNRISE;
  if (h >= 7 && h < 11) return FRESH_MORNING;
  if (h >= 11 && h < 16) return FRESH_MIDDAY;
  if (h >= 16 && h < 18) return GOLDEN;
  if (h >= 18 && h < 19.5) return DECEMBER_SUNSET;
  return NIGHT;
}

import { PERIOD, LUB, DUB, now } from './beat';
import { win, smoothstep, clamp } from './math';
import { SEGMENTS, SEAS, SHORES, PONDS, RIVERS, roadZAt, pathX, frameTs, segZ } from '../world/layout';
import { currentEnv } from '../world/Atmosphere';
import { scroll } from '../store';
import { CHORDS } from '../world/biomes';
import { content } from '../content';
import { isYouTubeSrc, playYt, setYtVolume, pauseYt, resumeYt, stopYt } from './youtube';

/*
  SOUND
  -----
  • A generative pad that changes chord with every chapter's biome.
  • Wind while falling, a heartbeat (shared clock with the visuals) in the
    womb and at the end.
  • Optional song: put your own audio file at public/audio/photograph.mp3 and it
    plays underneath everything, ducking in the womb and swelling at the heart.
    If the file isn't there, the site simply uses the generative score.
*/
// The background song can be uploaded in developer mode (Ending & words).
const M = content.story.music || {};
/** The playlist: every song in order (an older single-song setup becomes a playlist of one). */
const TRACKS = (Array.isArray(M.tracks) && M.tracks.length ? M.tracks : M.src ? [{ src: M.src, title: M.title }] : [{ src: '/audio/photograph.mp3', title: 'Photograph · acoustic' }])
  .filter((t) => t && t.src)
  .map((t) => ({ src: t.src, title: (t.title || '').trim() || 'A song' }));
export const MUSIC = {
  tracks: TRACKS,
  volume: typeof M.volume === 'number' ? M.volume : 0.85,
};
let track = 0;
export const trackCount = () => TRACKS.length;
const currentTitle = () => (TRACKS[track] ? TRACKS[track].title : '');

/** iPhones: play as media, so sound continues with the silent switch on (iOS 17+). */
function mediaSession() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch {
    /* older browsers */
  }
}

const INTRO = [
  { p: 0.0, chord: [261.63, 329.63, 392.0, 493.88, 587.33], cut: 1100 }, // heaven
  { p: 0.09, chord: [220.0, 261.63, 329.63, 392.0, 493.88], cut: 1000 }, // the fall
  { p: 0.165, chord: [87.31, 130.81, 174.61, 220.0, 261.63], cut: 420 }, // womb
  { p: 0.25, chord: [110.0, 164.81, 220.0, 277.18, 329.63], cut: 1100 }, // tunnel
];
// daytime chapters get soft birdsong
const DAY = new Set(['home', 'toys', 'park', 'school', 'computer', 'farewell', 'campus', 'summit', 'waterfall']);
const CUTS = { ocean: 900, monsoon: 1400, room: 1300, lanterns: 1500, cityNight: 1700, tech: 1700, dusk: 1600 };
const SECTIONS = [
  ...INTRO,
  ...SEGMENTS.map((s) => ({ p: s.q0 - 0.004, chord: CHORDS[s.b.chord], cut: Math.min(CUTS[s.biome] || 1200, 1200), birds: DAY.has(s.biome) })),
  { p: 0.845, chord: [110.0, 130.81, 164.81, 220.0, 246.94], cut: 650 }, // heart
];

let ctx = null;
let master;
let padBus;
let padFilter;
let heartBus;
let windBus;
let windFilter;
let musicGain;
let birdBus;
let birdsOn = 0;
let music;
let trackGain;
let fadingOut = false;
let failures = 0;
let musicReady = false;
let bgIsYt = false;
let letterIsYt = false;
const voices = [];
let section = -1;
let nextBeat = 0;
let lastUpdate = 0;
let muted = true;
const musicListeners = new Set();

const ytBgTargetVol = () => (muted ? 0 : MUSIC.volume * (1 - 0.92 * duck) * 0.85);

function fadeTrack(to, seconds) {
  if (bgIsYt) {
    setYtVolume('bg', to * ytBgTargetVol());
    return;
  }
  if (!trackGain || !ctx) return;
  const t = ctx.currentTime;
  trackGain.gain.cancelScheduledValues(t);
  trackGain.gain.setValueAtTime(trackGain.gain.value, t);
  trackGain.gain.linearRampToValueAtTime(to, t + seconds);
}

function playTrack(i) {
  if (!TRACKS.length) return;
  track = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length;
  fadingOut = false;
  const src = TRACKS[track].src;
  if (isYouTubeSrc(src)) {
    bgIsYt = true;
    if (music) music.pause();
    playYt('bg', src, {
      volume: ytBgTargetVol(),
      loop: TRACKS.length === 1,
      onReadyPlay: () => {
        musicListeners.forEach((fn) => fn(currentTitle()));
        if (muted) pauseYt('bg');
      },
      onEnded: () => playTrack(track + 1),
      onError: () => {
        failures++;
        if (failures < TRACKS.length) playTrack(track + 1);
        else musicListeners.forEach((fn) => fn(''));
      },
    });
    return;
  }
  bgIsYt = false;
  stopYt('bg');
  if (!music) return;
  music.loop = TRACKS.length === 1;
  music.src = src; // 'canplay' fades it in and tells the corner its name
  music.load();
}

/** Skip to the next song in the playlist (a quick fade, then the next one). */
export function nextTrack() {
  if (TRACKS.length < 2) return;
  failures = 0;
  fadingOut = true;
  fadeTrack(0, 0.5);
  setTimeout(() => playTrack(track + 1), bgIsYt ? 150 : 520);
}

export const isAudioStarted = () => !!ctx;
export const isMuted = () => muted;
/** Subscribe to "a song is playing" (receives its title, or '' if none). */
export function onMusic(fn) {
  musicListeners.add(fn);
  if (musicReady) fn(currentTitle());
  return () => musicListeners.delete(fn);
}

export function startAudio() {
  if (ctx) {
    setMuted(false);
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  mediaSession();
  ctx = new AC();

  master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);

  const delay = ctx.createDelay(1.0);
  delay.delayTime.value = 0.37;
  const fb = ctx.createGain();
  fb.gain.value = 0.22;
  const wet = ctx.createGain();
  wet.gain.value = 0.14;
  delay.connect(fb).connect(delay);
  delay.connect(wet).connect(master);

  padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 2000;
  padFilter.Q.value = 0.5;
  padBus = ctx.createGain();
  padBus.gain.value = 0.5;
  padFilter.connect(padBus);
  padBus.connect(master);
  padBus.connect(delay);

  INTRO[0].chord.forEach((f, i) => {
    [-6, 6].forEach((det) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.value = 0.032;
      o.connect(g).connect(padFilter);
      o.start();
      voices.push({ o, i });
    });
  });
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lg = ctx.createGain();
  lg.gain.value = 120;
  lfo.connect(lg).connect(padFilter.frequency);
  lfo.start();

  heartBus = ctx.createGain();
  heartBus.gain.value = 0;
  const hf = ctx.createBiquadFilter();
  hf.type = 'lowpass';
  hf.frequency.value = 1100;
  heartBus.connect(hf).connect(master);

  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buf;
  noise.loop = true;
  windFilter = ctx.createBiquadFilter();
  windFilter.type = 'lowpass';
  windFilter.frequency.value = 380;
  windFilter.Q.value = 0.3;
  windBus = ctx.createGain();
  windBus.gain.value = 0;
  noise.connect(windFilter).connect(windBus).connect(master);
  noise.start();

  // the songs (optional): one player, a playlist played in order and looped,
  // each song fading in, and fading out as it ends, so they flow into one another
  musicGain = ctx.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(master);
  trackGain = ctx.createGain();
  trackGain.gain.value = 0;
  trackGain.connect(musicGain);
  music = new Audio();
  music.crossOrigin = 'anonymous';
  music.loop = TRACKS.length === 1;
  music.preload = 'auto';
  music.addEventListener('canplay', () => {
    if (!musicReady) {
      musicReady = true;
      ctx.createMediaElementSource(music).connect(trackGain);
    }
    fadeTrack(1, 1.6);
    if (!muted) music.play().catch(() => {});
    musicListeners.forEach((fn) => fn(currentTitle()));
  });
  music.addEventListener('timeupdate', () => {
    // the last few seconds of a song fade away before the next begins
    if (TRACKS.length > 1 && music.duration && music.duration - music.currentTime < 2.6 && !fadingOut) {
      fadingOut = true;
      fadeTrack(0, 0.9);
    }
  });
  music.addEventListener('ended', () => playTrack(track + 1));
  music.addEventListener('error', () => {
    // a song that won't load is skipped (but never loop forever on a broken list)
    failures++;
    if (failures < TRACKS.length) playTrack(track + 1);
    else musicListeners.forEach((fn) => fn(''));
  });
  if (TRACKS.length) {
    playTrack(0);
  }

  buildAmbience();

  birdBus = ctx.createGain();
  birdBus.gain.value = 0;
  const birdPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (birdPan) birdBus.connect(birdPan).connect(master);
  else birdBus.connect(master);
  birdBus.connect(delay);

  nextBeat = Math.ceil(now() / PERIOD) * PERIOD;
  setInterval(scheduleBeats, 50);
  setMuted(false);
}

function thump(at, freq, vol) {
  // a deep body plus warm overtones (laptop/phone speakers can't play the deep part alone)
  [
    [1, 'sine', vol],
    [2, 'sine', vol * 0.55],
    [3, 'sine', vol * 0.28],
    [4.6, 'sine', vol * 0.12],
  ].forEach(([mul, type, v]) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq * mul * 1.7, at);
    o.frequency.exponentialRampToValueAtTime(freq * mul, at + 0.06);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(v, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);
    o.connect(g).connect(heartBus);
    o.start(at);
    o.stop(at + 0.3);
  });
}

/** One small bird: a few quick, soft whistles. */
function chirp(at) {
  const base = 2300 + Math.random() * 1800;
  const notes = 2 + Math.floor(Math.random() * 4);
  for (let k = 0; k < notes; k++) {
    const t0 = at + k * (0.09 + Math.random() * 0.06);
    const o = ctx.createOscillator();
    o.type = 'sine';
    const f = base * (0.9 + Math.random() * 0.3);
    o.frequency.setValueAtTime(f, t0);
    o.frequency.exponentialRampToValueAtTime(f * (Math.random() > 0.5 ? 1.35 : 0.75), t0 + 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.085);
    o.connect(g).connect(birdBus);
    o.start(t0);
    o.stop(t0 + 0.1);
  }
}

function scheduleBeats() {
  if (!ctx) return;
  const t = now();
  const offset = ctx.currentTime - t;
  while (nextBeat < t + 0.25) {
    const at = nextBeat + offset;
    if (at > ctx.currentTime) {
      thump(at + LUB * PERIOD, 58, 0.9);
      thump(at + DUB * PERIOD, 50, 0.6);
    }
    nextBeat += PERIOD;
  }
  // now and then, a bird (only in daytime chapters)
  if (birdsOn > 0 && Math.random() < 0.035) chirp(ctx.currentTime + 0.05 + Math.random() * 0.2);
}

/* ------------------------------------------------------------ sounds of places
   One stream of noise, shaped into the sea, the rain, the wind, a market, running
   water; plus crickets at night. Each rises and falls with how near you are. */
const amb = {};
function buildAmbience() {
  const len = ctx.sampleRate * 3;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b = 0.985 * b + 0.15 * w; // a little brown, for body
    d[i] = w * 0.55 + b * 0.6;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.start();
  const chain = (type, freq, q, extra) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f);
    let last = f;
    if (extra) {
      extra.forEach((n) => {
        last.connect(n);
        last = n;
      });
    }
    last.connect(g).connect(master);
    return { f, g };
  };
  amb.waves = chain('lowpass', 520, 0.6);
  amb.rain = chain('bandpass', 5200, 0.5);
  amb.wind = chain('bandpass', 420, 1.6);
  amb.market = chain('bandpass', 950, 0.9);
  amb.water = chain('bandpass', 2600, 2.2);
  amb.under = chain('lowpass', 260, 0.9);
  amb.nextCricket = 0;
  amb.nextTink = 0;
}

/** How close (0..1) the walk is to something at road position zc, fading over `reach` units. */
const near = (z, zc, reach) => Math.max(0, 1 - Math.abs(z - zc) / reach);
const inside = (z, z0, z1, edge) => Math.min(Math.max(0, (z0 + edge - z) / edge), Math.max(0, (z - (z1 - edge)) / edge), 1);

function cricket(at) {
  const f = 4200 + Math.random() * 900;
  for (let k = 0; k < 3; k++) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    const t0 = at + k * 0.055;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.008, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + 0.06);
  }
}

function updateAmbience(p, ct) {
  if (!amb.waves) return;
  const onRoad = p > 0.322 && p < 0.84;
  const z = onRoad ? roadZAt(p) : 1e9;
  let waves = 0;
  let under = 0;
  let rain = 0;
  let wind = 0;
  let market = 0;
  let water = 0;
  if (onRoad) {
    for (const sea of SEAS) {
      waves = Math.max(waves, inside(z, sea.z0 + 120, sea.z0 - 4, 60)); // the beach before the dive
      under = Math.max(under, inside(z, sea.z0 - 8, sea.z1 + 6, 12)); // and the hush under the sea
    }
    for (const sh of SHORES) waves = Math.max(waves, inside(z, sh.z0 + 40, sh.z1 - 40, 50) * (sh.from > 30 ? 0.45 : 1));
    for (const pd of PONDS) water = Math.max(water, near(z, pd.z, 45) * 0.7);
    for (const rv of RIVERS) water = Math.max(water, inside(z, rv.z0, rv.z1, 40) * 0.45);
    const seg = SEGMENTS[Math.min(SEGMENTS.length - 1, Math.max(0, Math.floor((p - 0.32) / ((0.84 - 0.32) / SEGMENTS.length))))];
    const rainy = { monsoon: 1, room: 0.7, mountain: 0.5 }[seg.biome] || 0;
    rain = rainy;
    if (seg.biome === 'mountain') wind = 0.8;
    (seg.visits || []).forEach((v) => {
      const ts = frameTs(seg);
      const mz = segZ(seg, ts[Math.min(Math.max(v.month, 0), 11)]);
      if (v.scene === 'jaipur') market = Math.max(market, near(z, mz, 70));
      if (v.scene === 'canyon') wind = Math.max(wind, near(z, segZ(seg, ts[v.month] + (ts[1] - ts[0]) * 1.8), 90) * 0.9);
    });
    waves *= 1 - under;
  }
  // the lantern lake: water lapping at the boat
  const lake = scroll.lake > 0.02 && p <= 0.8406 ? scroll.lake : 0;
  if (lake) water = Math.max(water, 0.8);
  const g = (node, v, k = 1) => node.g.gain.setTargetAtTime(v * k, ct, 0.9);
  g(amb.waves, waves, 0.15);
  g(amb.under, under, 0.16);
  g(amb.rain, rain, 0.05);
  g(amb.wind, wind, 0.1);
  g(amb.water, water, 0.035);
  // the sea breathes: waves come and go
  if (waves > 0.01) amb.waves.f.frequency.setTargetAtTime(380 + 420 * (0.5 + 0.5 * Math.sin(ct * 0.55)), ct, 0.4);
  // wind gusts sweep up and down
  if (wind > 0.01) amb.wind.f.frequency.setTargetAtTime(300 + 260 * (0.5 + 0.5 * Math.sin(ct * 0.31) * Math.sin(ct * 0.13 + 1)), ct, 0.6);
  // a market: voices rising and falling, and now and then a little bell
  g(amb.market, market * (0.5 + 0.5 * Math.random()), 0.03);
  if (market > 0.2 && ct > amb.nextTink) {
    amb.nextTink = ct + 1.5 + Math.random() * 3;
    const f = 1800 + Math.random() * 1400;
    [f, f * 2.7].forEach((ff, i) => {
      const o = ctx.createOscillator();
      const gg = ctx.createGain();
      o.frequency.value = ff;
      gg.gain.setValueAtTime(0.0001, ct);
      gg.gain.exponentialRampToValueAtTime(0.01 * market * (i ? 0.4 : 1), ct + 0.01);
      gg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.9);
      o.connect(gg).connect(master);
      o.start(ct);
      o.stop(ct + 1);
    });
  }
  // crickets on dry land at night
  const night = (onRoad || lake) && under < 0.1 && (currentEnv.stars || 0) > 0.6 && (currentEnv.aurora || 0) < 0.5 ? 1 : 0;
  if (night && ct > amb.nextCricket) {
    amb.nextCricket = ct + 0.35 + Math.random() * 1.2;
    cricket(ct + 0.02);
  }
}

export function updateAudio(p, velocity) {
  if (!ctx || muted) return;
  const t = now();
  if (t - lastUpdate < 0.08) return;
  lastUpdate = t;
  const ct = ctx.currentTime;

  let s = 0;
  for (let i = 0; i < SECTIONS.length; i++) if (p >= SECTIONS[i].p) s = i;
  if (s !== section) {
    section = s;
    const sec = SECTIONS[s];
    voices.forEach(({ o, i }) => o.frequency.setTargetAtTime(sec.chord[i], ct, 0.9));
    padFilter.frequency.setTargetAtTime(sec.cut, ct, 1.2);
  }
  const womb = win(p, 0.17, 0.27, 0.012);
  const end = smoothstep(0.85, 0.9, p);
  // the heartbeat: a soft pulse through the whole story, strong in the womb and at the heart
  const strong = Math.max(womb, end);
  heartBus.gain.setTargetAtTime(0.28 + strong * 1.1, ct, 0.3);
  // soft air in the background (the loud "whoosh" is gone)
  windBus.gain.setTargetAtTime(0.018, ct, 0.5);
  void velocity;
  // birds in daytime chapters, out of the way of the heart scenes
  const onRoad = p > 0.32 && p < 0.84;
  birdsOn = onRoad && SECTIONS[s].birds ? 1 : 0;
  birdBus.gain.setTargetAtTime(birdsOn * 0.5, ct, 1.2);

  updateAmbience(p, ct);

  if (musicReady) {
    // your song carries the story; the soft humming drone stays underneath
    padBus.gain.setTargetAtTime(0.28, ct, 0.8);
    const vol = MUSIC.volume;
    const level = vol * (1 - womb * 0.45 - win(p, 0.86, 0.915, 0.01) * 0.2);
    musicGain.gain.setTargetAtTime(level, ct, 0.6);
  } else {
    padBus.gain.setTargetAtTime(0.5, ct, 0.8);
  }
}

// ------------------------------------------------------------ letter songs
// A letter can carry its own song. While it plays, the whole background score
// (music, pad, heartbeat) fades down; closing the letter brings it back.
let duck = 0;
let letterSong = null;
let letterFade = null;

const masterLevel = () => (muted ? 0 : 0.9 * (1 - 0.92 * duck));
function applyMaster(tc = 0.35) {
  if (ctx) master.gain.setTargetAtTime(masterLevel(), ctx.currentTime, tc);
  if (bgIsYt) setYtVolume('bg', ytBgTargetVol());
}

function fadeTo(el, target, ms, done) {
  clearInterval(letterFade);
  const start = el.volume;
  const t0 = performance.now();
  letterFade = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    el.volume = start + (target - start) * k;
    if (k >= 1) {
      clearInterval(letterFade);
      done?.();
    }
  }, 30);
}

/*
  Phones only allow sound that starts from a tap. Opening a letter takes a
  moment (animation, unlocking, decrypting), so by the time the song is ready
  the tap no longer counts. The fix: ONE player that is switched on silently at
  the very moment of the tap (primeLetterAudio); once a phone has seen it play
  from a tap, it lets that same player start the real song a moment later.
*/
let player = null;
let silentUrl = null;
function silence() {
  if (silentUrl) return silentUrl;
  // 0.1 s of silent 8 kHz mono WAV
  const n = 800;
  const b = new DataView(new ArrayBuffer(44 + n));
  const w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  b.setUint32(4, 36 + n, true);
  w(8, 'WAVEfmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true);
  b.setUint32(28, 8000, true);
  b.setUint16(32, 1, true);
  b.setUint16(34, 8, true);
  w(36, 'data');
  b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  silentUrl = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
  return silentUrl;
}
function getPlayer() {
  if (!player) {
    player = new Audio();
    player.loop = true;
    player.playsInline = true;
    player.setAttribute('playsinline', '');
  }
  return player;
}

/** Call synchronously inside a tap/click: unlocks the letter player on phones. */
export function primeLetterAudio() {
  mediaSession();
  const el = getPlayer();
  if (letterSong) return;
  try {
    el.src = silence();
    el.volume = 0;
    const p = el.play();
    if (p) p.catch(() => {});
  } catch {
    /* ignore */
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

/** Play a letter's song (resolves false if the browser still blocked playback). */
export async function playLetterSong(src) {
  clearInterval(letterFade);
  if (isYouTubeSrc(src)) {
    if (letterSong) {
      letterSong.pause();
      letterSong = null;
    }
    letterIsYt = true;
    duck = 1;
    applyMaster(0.5);
    playYt('letter', src, { volume: 0.9, loop: true });
    return true;
  }

  letterIsYt = false;
  stopYt('letter');
  const el = getPlayer();
  el.src = src;
  el.loop = true;
  el.volume = 0;
  letterSong = el;
  try {
    await el.play();
  } catch {
    letterSong = null;
    return false;
  }
  duck = 1;
  applyMaster(0.5);
  fadeTo(el, 0.9, 1400);
  return true;
}

export function stopLetterSong(immediate = false) {
  const wasYt = letterIsYt;
  letterIsYt = false;
  if (wasYt) stopYt('letter');

  const el = letterSong;
  letterSong = null;
  duck = 0;
  applyMaster(0.8);
  if (!el) return;
  if (immediate) {
    el.pause();
    return;
  }
  fadeTo(el, 0, 900, () => {
    if (!letterSong) el.pause();
  });
}

export const isLetterSongPlaying = () => letterIsYt || (!!letterSong && !letterSong.paused);

/* ------------------------------------------------------------ voice notes
   A voice deserves quiet: while one plays, the music, the drone and any
   letter song all fall away, and come back when it ends. */
let voiceEl = null;
const voiceListeners = new Set();
const voiceState = { src: null, playing: false, t: 0, d: 0 };
const emitVoice = () => voiceListeners.forEach((f) => f({ ...voiceState }));
export const onVoice = (fn) => (voiceListeners.add(fn), fn({ ...voiceState }), () => voiceListeners.delete(fn));

export async function playVoice(src) {
  mediaSession();
  if (ctx && ctx.state === 'suspended') ctx.resume();
  if (!voiceEl) {
    voiceEl = new Audio();
    voiceEl.preload = 'auto';
    voiceEl.addEventListener('timeupdate', () => {
      voiceState.t = voiceEl.currentTime;
      voiceState.d = voiceEl.duration || 0;
      emitVoice();
    });
    voiceEl.addEventListener('ended', () => stopVoice());
  }
  if (voiceState.src !== src) voiceEl.src = src;
  voiceState.src = src;
  duck = 1;
  applyMaster(0.4);
  if (letterSong) fadeTo(letterSong, 0.12, 600);
  if (letterIsYt) setYtVolume('letter', 0.12);
  try {
    await voiceEl.play();
    voiceState.playing = true;
  } catch {
    voiceState.playing = false;
  }
  emitVoice();
  return voiceState.playing;
}

export function stopVoice() {
  if (voiceEl) voiceEl.pause();
  voiceState.playing = false;
  // back to how it was: a letter song if one is open, otherwise the music
  duck = letterSong || letterIsYt ? 1 : 0;
  applyMaster(0.8);
  if (letterSong) fadeTo(letterSong, 0.9, 900);
  if (letterIsYt) setYtVolume('letter', 0.9);
  emitVoice();
}

export function setMuted(m) {
  muted = m;
  if (!ctx) return;
  if (!m) ctx.resume();
  applyMaster();
  if (bgIsYt) {
    if (m) pauseYt('bg');
    else resumeYt('bg');
  } else if (musicReady) {
    if (m) music.pause();
    else music.play().catch(() => {});
  }
}

/* ------------------------------------------------------------ little sounds for things you touch */
function noiseBuffer(sec) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function tone(freq, start, dur, gain, type = 'sine', to = null) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (to) o.frequency.exponentialRampToValueAtTime(to, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(master);
  o.start(start);
  o.stop(start + dur + 0.05);
}
function burst(start, dur, gain, freq = 2000, q = 0.8, type = 'bandpass') {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(dur);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(master);
  src.start(start);
}
/** pop · kick · click · bell · chime */
export function sfx(kind) {
  if (!ctx || muted) return;
  if (ctx.state === 'suspended') ctx.resume();
  const t = ctx.currentTime + 0.01;
  if (kind === 'pop') {
    burst(t, 0.09, 0.9, 3200, 0.7, 'highpass');
    tone(900, t, 0.08, 0.25, 'sine', 300);
  } else if (kind === 'kick') {
    tone(140, t, 0.18, 0.7, 'sine', 45);
    burst(t, 0.05, 0.4, 900, 1.2);
  } else if (kind === 'click') {
    [0, 0.06, 0.12].forEach((d, i) => burst(t + d, 0.03, 0.35 - i * 0.08, 2500 + i * 300, 3));
  } else if (kind === 'bell') {
    // a brass school bell: a few inharmonic partials, ringing out
    [[660, 0.35, 2.6], [1786, 0.18, 1.8], [3560, 0.08, 1.0], [5280, 0.04, 0.6]].forEach(([f, g, d]) => tone(f, t, d, g));
    [[660, 0.25, 2.2], [1786, 0.12, 1.5]].forEach(([f, g, d]) => tone(f, t + 0.32, d, g));
  } else if (kind === 'rustle') {
    // leaves and petals shaken loose
    burst(t, 0.5, 0.22, 4200, 0.6);
    burst(t + 0.12, 0.45, 0.16, 3000, 0.6);
  } else if (kind === 'splash') {
    // a darting fish: a quick swish and a few bubbles
    burst(t, 0.16, 0.25, 1400, 0.9);
    [0, 0.07, 0.15, 0.22].forEach((d, i) => tone(500 + i * 180 + Math.random() * 120, t + d, 0.09, 0.08, 'sine', 900 + i * 200));
  } else if (kind === 'thud') {
    // a wooden block tumbling
    [0, 0.22, 0.4, 0.55].forEach((d, i) => {
      tone(220 - i * 18, t + d, 0.1, 0.32 - i * 0.06, 'triangle', 120);
      burst(t + d, 0.04, 0.12, 1800, 2);
    });
  } else if (kind === 'bounce') {
    // a rubber ball
    tone(330, t, 0.16, 0.35, 'sine', 140);
    tone(300, t + 0.42, 0.12, 0.18, 'sine', 130);
    tone(280, t + 0.7, 0.1, 0.09, 'sine', 120);
  } else if (kind === 'chime') {
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(f, t + i * 0.11, 1.4, 0.14, 'sine'));
  } else if (kind === 'thwip') {
    // Spider-Man web-shooter: rapid high-velocity hiss sweeping down with a sharp mechanical snap
    burst(t, 0.07, 0.45, 3600, 2.5, 'bandpass');
    burst(t + 0.015, 0.1, 0.32, 2200, 1.8, 'lowpass');
    tone(780, t, 0.06, 0.24, 'sine', 190);
  }
}

export function playWebThwip() {
  playHit('thwip');
}

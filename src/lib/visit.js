/*
  VISITS & LANTERNS
  -----------------
  A few anonymous numbers for your private stats page (how far people got, on
  what kind of device, for how long), and the guestbook lanterns at the end.

  No names, IP addresses or exact locations are sent. A lantern carries only
  what its writer typed. Lanterns from other people are shown only after you
  approve them in developer mode.

  These talk to the small server that runs on your computer (/__visit/...).
  On a plain static host that server isn't there, so everything here quietly
  does nothing until a small online database takes its place.
*/
import { scroll } from '../store';
import { isMobile } from './device';
import { insertSupabaseLetter, insertSupabaseLantern, fetchSupabaseLanterns } from './supabase';

const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
const started = performance.now();
const state = { maxQ: 0, year: '', film: false, letters: 0, enabled: true };

const post = (route, body, beacon = false) => {
  if (!state.enabled) return Promise.resolve(null);
  const data = JSON.stringify(body);
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon(`/__visit/${route}`, new Blob([data], { type: 'application/json' }));
    return Promise.resolve(null);
  }
  return fetch(`/__visit/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data })
    .then((r) => (r.ok ? r.json() : r.json().then((e) => Promise.reject(new Error(e.error || 'failed')))))
    .catch((e) => {
      if (e instanceof TypeError) state.enabled = false; // no server here (a static host): stop trying
      throw e;
    });
};

function browserName() {
  const ua = navigator.userAgent;
  return /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : 'Other';
}

let timer = 0;
/** Start counting this visit (called once, when the page opens). */
export function startVisit() {
  if (location.search.includes('debug') || location.hash === '#dev') return; // my own tests and editing don't count
  post('hit', {
    id,
    device: isMobile ? 'phone' : 'computer',
    browser: browserName(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    lang: navigator.language || '',
  }).catch(() => {});
  const report = (beacon) =>
    post('progress', { id, maxQ: state.maxQ, year: state.year, seconds: Math.round((performance.now() - started) / 1000), film: state.film, letters: state.letters }, beacon).catch(() => {});
  timer = setInterval(() => {
    state.maxQ = Math.max(state.maxQ, scroll.current);
    report(false);
  }, 15000);
  addEventListener('pagehide', () => report(true));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && report(true));
}

/** Small things worth counting. */
export const noteYear = (y) => (state.year = y);
export const noteFilm = () => (state.film = true);
export const noteLetter = () => (state.letters += 1);
export const trackProgress = (q) => (state.maxQ = Math.max(state.maxQ, q));

/** Lanterns other people left (approved ones only). */
export async function fetchLanterns() {
  const cloud = await fetchSupabaseLanterns();
  if (cloud && cloud.length > 0) return cloud;
  return fetch('/__visit/lanterns')
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => cloud || []);
}

/** Leave a lantern. Resolves when it's safely kept; rejects with a readable message otherwise. */
export async function sendLantern(name, message) {
  const sent = await insertSupabaseLantern({ name, message });
  if (sent) {
    post('lantern', { name, message, visit: id }).catch(() => {});
    return { ok: true };
  }
  return post('lantern', { name, message, visit: id });
}

/** Leave a personal letter or reply to a letter. */
export async function sendGuestLetter({ name, message, replyToId = null, email = '' }) {
  const sent = await insertSupabaseLetter({ name, message, email, replyToId });
  if (sent) {
    post('guest-letter', { name, message, replyToId, email, visit: id }).catch(() => {});
    return { ok: true };
  }
  return post('guest-letter', { name, message, replyToId, email, visit: id });
}

export const stopVisit = () => clearInterval(timer);

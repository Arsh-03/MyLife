// One shared heartbeat clock drives the visuals and the audio, so they stay in sync.
export const BPM = 72;
export const PERIOD = 60 / BPM;
export const LUB = 0.02; // phase of the first beat
export const DUB = 0.2; // phase of the second beat

export const now = () => performance.now() / 1000;

export function beatValue(t = now()) {
  const ph = (t % PERIOD) / PERIOD;
  return Math.exp(-(((ph - LUB) / 0.035) ** 2)) + 0.6 * Math.exp(-(((ph - DUB) / 0.045) ** 2));
}

export const beatPhase = (t = now()) => (t % PERIOD) / PERIOD;

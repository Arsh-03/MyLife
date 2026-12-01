// Lightweight YouTube IFrame Player API controller for full-length background & letter music.
// Allows searching full songs in Admin and streaming them seamlessly for visitors with volume fading & ducking.

let apiPromise = null;
const players = new Map(); // slot -> { player, ready, volume, loop, onEnded, onError, onReadyPlay, pendingVideoId, stopped }

export function extractYouTubeId(src) {
  if (!src || typeof src !== 'string') return null;
  const trimmed = src.trim();
  if (trimmed.startsWith('yt:')) return trimmed.slice(3).trim() || null;
  const m = trimmed.match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export function isYouTubeSrc(src) {
  return Boolean(extractYouTubeId(src));
}

function loadYouTubeAPI() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    document.head.appendChild(tag);
  });
  return apiPromise;
}

function ensureContainer(slot) {
  const id = `sb-yt-host-${slot}`;
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.style.cssText =
      'position:fixed;left:-9999px;top:-9999px;width:240px;height:135px;opacity:0.001;pointer-events:none;z-index:-1;';
    const inner = document.createElement('div');
    inner.id = `${id}-inner`;
    el.appendChild(inner);
    document.body.appendChild(el);
  }
  return `${id}-inner`;
}

export async function playYt(slot, videoIdOrSrc, { volume = 0.85, loop = false, onEnded, onError, onReadyPlay } = {}) {
  const videoId = extractYouTubeId(videoIdOrSrc) || videoIdOrSrc;
  if (!videoId) return;

  let entry = players.get(slot);
  if (!entry) {
    entry = {
      player: null,
      ready: false,
      volume,
      loop,
      onEnded,
      onError,
      onReadyPlay,
      pendingVideoId: videoId,
      stopped: false,
    };
    players.set(slot, entry);
  } else {
    entry.volume = volume;
    entry.loop = loop;
    entry.onEnded = onEnded;
    entry.onError = onError;
    entry.onReadyPlay = onReadyPlay;
    entry.pendingVideoId = videoId;
    entry.stopped = false;
  }

  const YT = await loadYouTubeAPI();
  if (entry.stopped) return;

  if (entry.player && entry.ready) {
    entry.player.setVolume(Math.round(Math.max(0, Math.min(1, entry.volume)) * 100));
    entry.player.loadVideoById(videoId);
    entry.onReadyPlay?.();
    return;
  }

  if (!entry.player) {
    const targetId = ensureContainer(slot);
    entry.player = new YT.Player(targetId, {
      height: '135',
      width: '240',
      videoId,
      playerVars: {
        autoplay: 1,
        controls: 0,
        disablekb: 1,
        fs: 0,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        origin: window.location.origin,
      },
      events: {
        onReady: (e) => {
          entry.ready = true;
          if (entry.stopped) {
            e.target.stopVideo?.();
            return;
          }
          e.target.setVolume(Math.round(Math.max(0, Math.min(1, entry.volume)) * 100));
          if (entry.pendingVideoId && entry.pendingVideoId !== videoId) {
            e.target.loadVideoById(entry.pendingVideoId);
          } else {
            e.target.playVideo?.();
          }
          entry.onReadyPlay?.();
        },
        onStateChange: (e) => {
          if (entry.stopped) return;
          if (e.data === YT.PlayerState.ENDED) {
            if (entry.loop) {
              e.target.seekTo(0);
              e.target.playVideo();
            } else {
              entry.onEnded?.();
            }
          }
        },
        onError: (e) => {
          if (entry.stopped) return;
          entry.onError?.(e.data);
        },
      },
    });
  }
}

export function setYtVolume(slot, vol0to1) {
  const entry = players.get(slot);
  if (!entry) return;
  entry.volume = Math.max(0, Math.min(1, vol0to1));
  if (entry.player && entry.ready) {
    try {
      entry.player.setVolume(Math.round(entry.volume * 100));
    } catch {
      /* ignore */
    }
  }
}

export function pauseYt(slot) {
  const entry = players.get(slot);
  if (!entry) return;
  if (entry.player && entry.ready) {
    try {
      entry.player.pauseVideo();
    } catch {
      /* ignore */
    }
  }
}

export function resumeYt(slot) {
  const entry = players.get(slot);
  if (!entry || entry.stopped) return;
  if (entry.player && entry.ready) {
    try {
      entry.player.playVideo();
    } catch {
      /* ignore */
    }
  }
}

export function stopYt(slot) {
  const entry = players.get(slot);
  if (!entry) return;
  entry.stopped = true;
  if (entry.player && entry.ready) {
    try {
      entry.player.stopVideo();
    } catch {
      /* ignore */
    }
  }
}

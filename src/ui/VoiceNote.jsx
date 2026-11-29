import React, { useEffect, useState } from 'react';
import { playVoice, stopVoice, onVoice } from '../lib/audio';
import { openFile } from '../lib/lock';

const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A small voice-note player: tap to listen; the music steps back while it plays. */
export function VoiceNote({ item, label = 'A voice note' }) {
  const [url, setUrl] = useState(null);
  const [v, setV] = useState({ src: null, playing: false, t: 0, d: 0 });
  useEffect(() => onVoice(setV), []);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (item) openFile(item).then((u) => alive && setUrl(u)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [item]);
  // a voice note stops when its photo or letter closes
  useEffect(() => () => url && v.src === url && stopVoice(), [url]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!item) return null;
  const mine = url && v.src === url;
  const playing = mine && v.playing;
  const progress = mine && v.d ? v.t / v.d : 0;
  return (
    <button
      className={`voice-note ${playing ? 'playing' : ''}`}
      disabled={!url}
      onClick={(e) => {
        e.stopPropagation();
        playing ? stopVoice() : playVoice(url);
      }}
      aria-label={playing ? 'Pause the voice note' : 'Play the voice note'}
    >
      <span className="voice-icon" aria-hidden="true">{playing ? '❚❚' : '▶'}</span>
      <span className="voice-wave" aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <i key={i} style={{ '--h': `${30 + 60 * Math.abs(Math.sin(i * 1.7))}%`, opacity: i / 18 < progress ? 1 : 0.4 }} />
        ))}
      </span>
      <span className="voice-label">{mine && v.d ? `${time(v.t)} / ${time(v.d)}` : url ? label : 'Opening…'}</span>
    </button>
  );
}

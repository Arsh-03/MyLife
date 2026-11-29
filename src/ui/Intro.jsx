import React, { useEffect, useState } from 'react';
import { onWarm } from '../lib/device';

export function Intro({ onEnter, forLetter = null }) {
  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    // ready once the fonts are in and the world's shaders are compiled
    // (so the birth and the first year don't stutter); never wait forever
    let alive = true;
    let fonts = false;
    let world = false;
    const check = () => alive && fonts && world && setReady(true);
    document.fonts?.ready.then(() => ((fonts = true), check()));
    if (!document.fonts) fonts = true;
    const off = onWarm(() => ((world = true), check()));
    const t = setTimeout(() => alive && setReady(true), 12000);
    return () => {
      alive = false;
      off();
      clearTimeout(t);
    };
  }, []);

  const go = (sound, film = false, letter = false) => {
    setLeaving(true);
    onEnter(sound, film, letter);
  };

  return (
    <div className={`intro ${leaving ? 'leaving' : ''} ${ready ? 'is-ready' : 'is-loading'}`}>
      <div className="intro-inner">
        <p className="eyebrow">A life in one scroll · 2005 — now</p>
        <h1>
          Still <em>Beating</em>
        </h1>
        <svg className="intro-ecg" viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 30 H220 L236 30 L246 8 L260 52 L270 20 L280 30 H360 L372 24 L382 30 H600" />
        </svg>
        <p className="intro-copy">
          From before the beginning to a heart that is still beating.
          <br />
          Best with headphones, in the dark.
        </p>
        {!ready && (
          <div className="intro-loading" role="status" aria-live="polite">
            <span className="intro-heart" aria-hidden="true">♥</span>
            <span>Opening the book of a life…</span>
          </div>
        )}
        {forLetter && (
          <p className="intro-for">
            A letter is waiting for you{forLetter.locked ? '' : `, ${forLetter.to}`}.
          </p>
        )}
        <div className={`intro-actions ${ready ? 'ready' : ''}`}>
          {forLetter && (
            <button className="btn primary" onClick={() => go(true, false, true)} disabled={!ready}>
              ✉ Open my letter
            </button>
          )}
          <button className={`btn ${forLetter ? 'ghost' : 'primary'}`} onClick={() => go(true)} disabled={!ready}>
            {forLetter ? 'Walk the whole story first' : 'Begin with sound'}
          </button>
          <button className="btn ghost" onClick={() => go(false)} disabled={!ready}>
            Begin in silence
          </button>
        </div>
        <button className={`intro-film ${ready ? 'ready' : ''}`} onClick={() => go(true, true)} disabled={!ready}>
          <span aria-hidden="true">▶</span> Or sit back and watch it as a film
        </button>
      </div>
    </div>
  );
}

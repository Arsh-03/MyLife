import React, { useState, useEffect, useRef } from 'react';
import { LanternSky, LeaveLantern } from './Lanterns';
import { trackProgress } from '../lib/visit';
import { scroll } from '../store';
import { win, bump, smoothstep } from '../lib/math';
import { updateAudio } from '../lib/audio';
import { kanjiNumber } from '../story';
import { LINES } from '../world/layout';
import { AgeCounter } from './AgeCounter';

const AGE = (year) => {
  const a = year - 2005;
  return a <= 1 ? (a === 1 ? 'age 0 → 1' : 'age 0') : `age ${a - 1} → ${a}`;
};

function Line({ line, innerRef, onLetters }) {
  if (line.kind === 'chapter') {
    const s = line.seg;
    return (
      <div className="ov ov-chapter">
        <div ref={innerRef} className="ov-inner">
          <span className="kanji">第{kanjiNumber(s.chapter)}章</span>
          <div>
            <p className="eyebrow">
              Chapter {s.chapter} · {AGE(s.year)}
            </p>
            <h2>{s.title}</h2>
            <p className="chapter-year">{s.year}</p>
          </div>
        </div>
      </div>
    );
  }
  if (line.kind === 'date') {
    return (
      <div className="ov ov-date">
        <div ref={innerRef} className="ov-inner">
          <p className="eyebrow">誕生 · Arrival{line.place ? ` · ${line.place}` : ''}</p>
          <h1>{line.text}</h1>
          <p className="date-sub">{line.sub}</p>
        </div>
      </div>
    );
  }
  if (line.kind === 'tribute') {
    return (
      <div className="ov ov-tribute">
        <div ref={innerRef} className="ov-inner">
          <p className="tribute-main">{line.text}</p>
          <p className="tribute-sub">{line.sub}</p>
        </div>
      </div>
    );
  }
  return (
    <div className={`ov ov-${line.kind}`}>
      <p ref={innerRef} className="ov-inner">
        {line.text}
        {line.sub && <span className="ov-small">{line.sub}</span>}
      </p>
    </div>
  );
}

export function Overlay({ onLetters }) {
  const refs = useRef([]);
  const flash = useRef();
  const counter = useRef();
  const lakeLine = useRef();
  const [onLake, setOnLake] = useState(false);
  const lakeRef = useRef(false);

  useEffect(() => {
    let raf;
    const loop = () => {
      const p = scroll.current;
      LINES.forEach((l, i) => {
        const el = refs.current[i];
        if (!el) return;
        const f = Math.min(0.008, (l.b - l.a) * 0.18);
        const o = win(p, l.a, l.b, f);
        if (o < 0.001) {
          if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
          return;
        }
        el.style.visibility = 'visible';
        el.style.opacity = o.toFixed(3);
        el.style.transform = `translate3d(0, ${((1 - o) * 14).toFixed(2)}px, 0)`;
        el.style.filter = o > 0.98 ? 'none' : `blur(${((1 - o) * 8).toFixed(2)}px)`;
      });
      flash.current.style.opacity = Math.min(1, bump(p, 0.307, 0.009) * 1.15).toFixed(3);
      const c = smoothstep(0.915, 0.94, p);
      counter.current.style.opacity = c.toFixed(3);
      counter.current.style.visibility = c > 0.001 ? 'visible' : 'hidden';
      counter.current.style.pointerEvents = c > 0.5 ? 'auto' : 'none';
      counter.current.style.transform = `translate3d(0, ${((1 - c) * 20).toFixed(1)}px, 0)`;
      trackProgress(p);
      const ll = p <= 0.8406 ? win(scroll.lake, 0.04, 0.85, 0.04) : 0;
      lakeLine.current.style.opacity = ll.toFixed(3);
      lakeLine.current.style.visibility = ll > 0.001 ? 'visible' : 'hidden';
      lakeLine.current.style.pointerEvents = ll > 0.1 ? 'auto' : 'none';

      // Lantern sky appears across the lantern lake, NEVER on the heart page
      const lakeNow = p <= 0.8406 && scroll.lake > 0.02;
      if (lakeNow !== lakeRef.current) {
        lakeRef.current = lakeNow;
        setOnLake(lakeNow);
      }
      updateAudio(p, scroll.velocity);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="overlay" aria-live="polite">
      {LINES.map((l, i) => (
        <Line key={i} line={l} innerRef={(el) => (refs.current[i] = el)} />
      ))}
      <div className="ov ov-counter">
        <div ref={counter} className="ov-inner">
          <AgeCounter onLetters={onLetters} />
        </div>
      </div>
      <div ref={lakeLine} className="ov ov-sub lake-line" style={{ visibility: 'hidden' }}>
        <div className="ov-inner lake-box">
          <p>Every light here was left by someone who walked this with me.</p>
          <LeaveLantern onOpenLetters={onLetters} />
        </div>
      </div>
      <LanternSky visible={onLake} />
      <div ref={flash} className="flash" />
    </div>
  );
}

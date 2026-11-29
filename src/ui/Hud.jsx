import React, { useEffect, useRef, useState } from 'react';
import { onFilm, toggleFilm, isFilmPlaying } from '../lib/film';
import { nextTrack, trackCount } from '../lib/audio';
import { scroll, jumpTo } from '../store';
import { NAV, yearAt, monthAt, ageMonthsAt } from '../world/layout';

export function Hud({ muted, onToggleSound, onLetters, nowPlaying }) {
  const year = useRef();
  const month = useRef();
  const age = useRef();
  const [film, setFilm] = useState(isFilmPlaying());
  useEffect(() => onFilm(setFilm), []);
  const bar = useRef();
  const hint = useRef();
  const dots = useRef([]);

  useEffect(() => {
    let raf;
    let lastYear = '';
    let lastMonth = null;
    let lastAge = undefined;
    let lastActive = -1;
    const loop = () => {
      const p = scroll.current;
      const y = yearAt(p);
      if (y !== lastYear) {
        lastYear = y;
        year.current.textContent = y;
      }
      const a = ageMonthsAt(p);
      if (a !== lastAge) {
        lastAge = a;
        const el = age.current;
        if (a === null) el.textContent = '';
        else {
          const y = Math.floor(a / 12);
          const mo = a % 12;
          const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
          el.textContent = a === 0 ? 'age · newborn' : y === 0 ? `age · ${plural(mo, 'month')}` : mo === 0 ? `age · ${plural(y, 'year')}` : `age · ${plural(y, 'year')}, ${plural(mo, 'month')}`;
          // a soft tick each time you grow a month older (a bigger one on birthdays)
          el.classList.remove('tick', 'birthday');
          void el.offsetWidth;
          el.classList.add(a > 0 && mo === 0 ? 'birthday' : 'tick');
        }
      }
      const m = monthAt(p);
      if (m !== lastMonth) {
        lastMonth = m;
        month.current.textContent = m || 'year';
      }
      bar.current.style.transform = `scaleY(${p.toFixed(4)})`;
      hint.current.style.opacity = Math.max(0, 1 - p * 60).toFixed(3);
      year.current.parentElement.style.opacity = p > 0.905 ? '0' : '1';
      let active = 0;
      NAV.forEach((c, i) => {
        if (p >= c.q - 0.004) active = i;
      });
      if (active !== lastActive) {
        dots.current.forEach((d, i) => d && d.classList.toggle('active', i === active));
        lastActive = active;
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="hud">
      <div className="brand">
        <span className="brand-heart" aria-hidden="true">♥</span>
        <span>Still Beating</span>
      </div>
      <div className="hud-right">
        <button className="letters-btn" onClick={onLetters}>
          <svg viewBox="0 0 24 18" aria-hidden="true">
            <rect x="1" y="1" width="22" height="16" rx="1.5" />
            <path d="M1.5 2 12 10l10.5-8" />
          </svg>
          <span>Letters</span>
        </button>
        <button className={`film-btn ${film ? 'on' : ''}`} onClick={toggleFilm} aria-label={film ? 'Pause the film' : 'Play as a film'} title={film ? 'Pause (or just scroll)' : 'Sit back and watch'}>
          <span className="film-icon" aria-hidden="true">{film ? '❚❚' : '▶'}</span>
          <span className="film-label">{film ? 'Pause' : 'Play'}</span>
        </button>
        <button className="sound" onClick={onToggleSound} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
          <span className={`bars ${muted ? 'off' : ''}`} aria-hidden="true">
            <i /><i /><i /><i />
          </span>
          <span className="sound-label">{muted ? 'Sound off' : nowPlaying || 'Sound on'}</span>
        </button>
        {!muted && nowPlaying && trackCount() > 1 && (
          <button className="next-song" onClick={nextTrack} aria-label="Next song" title="Next song">
            ⏭
          </button>
        )}
      </div>
      <nav className="chapters" aria-label="Chapters">
        <div className="track">
          <div ref={bar} className="track-fill" />
        </div>
        {NAV.map((c, i) => (
          <button key={c.id} ref={(el) => (dots.current[i] = el)} className="chap" onClick={() => jumpTo(c.q)}>
            <span className="chap-label">
              <em>{c.kanji}</em> {c.label} · {c.title}
            </span>
            <span className="chap-dot" />
          </button>
        ))}
      </nav>
      <div className="year">
        <span ref={month} className="year-label">year</span>
        <span ref={year} className="year-num" />
        <span ref={age} className="year-age" aria-live="off" />
      </div>
      <div ref={hint} className="hint">
        <span>Scroll to begin</span>
        <span className="hint-line" />
      </div>
    </div>
  );
}

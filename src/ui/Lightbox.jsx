import React, { useCallback, useEffect, useRef, useState } from 'react';
import { kanjiNumber } from '../story';
import { VoiceNote } from './VoiceNote';

/**
 * A little deck of prints. The top photo slides away to reveal the next one;
 * arrows, the keyboard, or a swipe / drag move through it.
 */
function PhotoDeck({ images, index, onIndex, title }) {
  const n = images.length;
  const [leaving, setLeaving] = useState(null); // { idx, dir }
  const [entering, setEntering] = useState(null); // dir the new top card arrives from
  const [drag, setDrag] = useState(0);
  const start = useRef(null);
  const width = useRef(1);

  const go = useCallback(
    (dir, to) => {
      if (n < 2) return;
      const next = to ?? (index + dir + n) % n;
      if (next === index) return;
      if (dir > 0) setLeaving({ idx: index, dir: -1, key: Date.now() }); // the print slides off to the left
      else setEntering(1);
      setDrag(0);
      onIndex(next);
    },
    [index, n, onIndex]
  );

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(null), 520);
    return () => clearTimeout(t);
  }, [leaving]);
  useEffect(() => {
    if (!entering) return;
    const t = setTimeout(() => setEntering(null), 520);
    return () => clearTimeout(t);
  }, [entering]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  // preload the neighbours so the next print is ready before it's shown
  useEffect(() => {
    [1, -1].forEach((d) => {
      const im = images[(index + d + n) % n];
      if (im?.src) new Image().src = im.src;
    });
  }, [index, images, n]);

  const down = (e) => {
    if (n < 2 || e.target.closest('button')) return; // the arrows are buttons, not drags
    start.current = e.clientX;
    width.current = e.currentTarget.getBoundingClientRect().width || 1;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => start.current !== null && setDrag(e.clientX - start.current);
  const up = () => {
    if (start.current === null) return;
    start.current = null;
    if (Math.abs(drag) > width.current * 0.18) go(drag < 0 ? 1 : -1);
    else setDrag(0);
  };

  const depth = Math.min(n, 3);
  const cards = Array.from({ length: depth }, (_, k) => (index + k) % n);

  return (
    <div className="deck">
      <div
        className={`deck-stack ${n > 1 ? 'multi' : ''}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {cards
          .map((idx, k) => {
            const top = k === 0;
            const tilt = [0, 3.2, -2.6][k];
            const dragStyle = top && drag ? { transform: `translateX(${drag}px) rotate(${drag * 0.03}deg)`, transition: 'none' } : null;
            return (
              <figure
                key={`${idx}-${k === 0 ? 'top' : 'b'}`}
                className={`print ${top ? 'top' : ''} ${top && entering ? 'enter' : ''}`}
                style={{ zIndex: 10 - k, '--k': k, '--tilt': `${tilt}deg`, ...dragStyle }}
              >
                <img src={images[idx].src} alt={top ? title : ''} draggable={false} onContextMenu={(e) => e.preventDefault()} />
              </figure>
            );
          })
          .reverse()}
        {leaving && (
          <figure key={`out-${leaving.key}`} className="print out" style={{ zIndex: 20 }}>
            <img src={images[leaving.idx].src} alt="" draggable={false} onContextMenu={(e) => e.preventDefault()} />
          </figure>
        )}
        {n > 1 && (
          <>
            <button className="deck-arrow prev" onClick={() => go(-1)} aria-label="Previous photo">
              ‹
            </button>
            <button className="deck-arrow next" onClick={() => go(1)} aria-label="Next photo">
              ›
            </button>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="deck-dots" role="tablist" aria-label="Photos">
          {images.map((_, k) => (
            <button
              key={k}
              className={k === index ? 'on' : ''}
              onClick={() => go(k > index ? 1 : -1, k)}
              aria-label={`Photo ${k + 1} of ${n}`}
            />
          ))}
          <span className="deck-count">
            {String(index + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}
          </span>
        </div>
      )}
    </div>
  );
}

export function Lightbox({ memory, onClose }) {
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [memory]);

  useEffect(() => {
    if (!memory) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
    };
  }, [memory, onClose]);

  if (!memory) return null;
  const [c1, c2] = memory.palette;
  const images = memory.images || (memory.src ? [{ src: memory.src, caption: memory.caption }] : []);
  const current = images[index] || {};
  const caption = current.caption || memory.caption;

  return (
    <div className="lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label={memory.title}>
      <div className="lb-card" onClick={(e) => e.stopPropagation()}>
        <div className="lb-photo" style={images.length ? null : { background: `linear-gradient(135deg, ${c1}, ${c2})` }}>
          {images.length ? (
            <PhotoDeck images={images} index={index} onIndex={setIndex} title={memory.title} />
          ) : (
            <span className="lb-year">{memory.month ? memory.month.slice(0, 3) : memory.year}</span>
          )}
        </div>
        <div className="lb-text">
          <p className="eyebrow">
            第{kanjiNumber(memory.chapter)}章 · Chapter {memory.chapter} · {memory.chapterTitle} · {memory.month ? `${memory.month} ${memory.year}` : memory.year}
            {memory.place ? ` · ${memory.place}` : ''}
          </p>
          <h3>{memory.title || `${memory.month} ${memory.year}`}</h3>
          <p className="lb-story" key={index}>
            {caption ||
              (memory.future
                ? 'This month is still being written.'
                : memory.empty
                ? `There’s room here for a photograph from ${memory.month || ''} ${memory.year}.`
                : images.length > 1
                ? ''
                : 'A photograph from this year goes here.')}
          </p>
          {memory.voice && <VoiceNote item={memory.voice} />}
          <button className="btn ghost" onClick={onClose}>
            Back to the journey
          </button>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useRef } from 'react';
import { BIRTH, DEDICATION } from '../story';
import { beatValue } from '../lib/beat';
import { LeaveLantern } from './Lanterns';

const AVG_BPM = 80; // rough lifetime average (children's hearts beat faster)
const pad = (n, l = 2) => String(n).padStart(l, '0');
const fmt = (n) => Math.floor(n).toLocaleString('en-US');

function age(nowDate) {
  let years = nowDate.getFullYear() - BIRTH.getFullYear();
  let last = new Date(BIRTH.getFullYear() + years, BIRTH.getMonth(), BIRTH.getDate());
  if (last > nowDate) {
    years -= 1;
    last = new Date(BIRTH.getFullYear() + years, BIRTH.getMonth(), BIRTH.getDate());
  }
  const next = new Date(BIRTH.getFullYear() + years + 1, BIRTH.getMonth(), BIRTH.getDate());
  const ms = nowDate - last;
  const days = Math.floor(ms / 86400000);
  const rem = ms - days * 86400000;
  return {
    years,
    days,
    h: Math.floor(rem / 3600000),
    m: Math.floor((rem % 3600000) / 60000),
    s: Math.floor((rem % 60000) / 1000),
    seconds: (nowDate - BIRTH) / 1000,
    toNext: Math.ceil((next - nowDate) / 86400000),
    nextAge: years + 1,
  };
}

export function AgeCounter({ onLetters }) {
  const el = {
    years: useRef(),
    days: useRef(),
    clock: useRef(),
    beats: useRef(),
    secs: useRef(),
    next: useRef(),
    ecg: useRef(),
    dot: useRef(),
  };

  useEffect(() => {
    let raf;
    let last = '';
    const tick = () => {
      const a = age(new Date());
      const clock = `${pad(a.h)}:${pad(a.m)}:${pad(a.s)}`;
      if (clock !== last) {
        last = clock;
        el.years.current.textContent = a.years;
        el.days.current.textContent = a.days;
        el.clock.current.textContent = clock;
        el.secs.current.textContent = fmt(a.seconds);
        el.next.current.textContent =
          a.toNext <= 60 ? `Turning ${a.nextAge} in ${a.toNext} day${a.toNext === 1 ? '' : 's'}.` : '';
      }
      el.beats.current.textContent = fmt((a.seconds * AVG_BPM) / 60);
      const b = beatValue();
      el.dot.current.style.transform = `scale(${1 + b * 0.6})`;
      el.dot.current.style.opacity = 0.55 + b * 0.45;
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="age">
      <p className="eyebrow">
        <span className="live-dot" ref={el.dot} /> 鼓動 · Epilogue · live
      </p>
      <h2 className="age-title">Still beating.</h2>
      <div className="age-main">
        <span ref={el.years} className="num" />
        <span className="unit">years</span>
        <span ref={el.days} className="num" />
        <span className="unit">days</span>
      </div>
      <div ref={el.clock} className="age-clock" />
      <svg className="ecg" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true">
        <path ref={el.ecg} d="M0 20 H110 L120 20 L126 6 L134 34 L140 14 L146 20 H190 L198 16 L204 20 H300" />
      </svg>
      <dl className="age-stats">
        <div>
          <dt>heartbeats so far</dt>
          <dd>≈ <span ref={el.beats} /></dd>
        </div>
        <div>
          <dt>seconds alive</dt>
          <dd><span ref={el.secs} /></dd>
        </div>
      </dl>
      <p ref={el.next} className="age-next" />
      <blockquote className="dedication">
        {DEDICATION.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </blockquote>
      <div className="age-actions">
        <LeaveLantern onOpenLetters={onLetters} />
        <button className="btn ghost letters-cta" onClick={onLetters}>
          ✉ Read my letters
        </button>
      </div>
      <p className="age-foot">Born 3 December 2005 · Belagavi · to be continued</p>
    </div>
  );
}

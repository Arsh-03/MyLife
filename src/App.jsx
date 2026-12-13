import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import Lenis from 'lenis';
import { scroll, pointer, STORY_VH, pageToQ, pageToLake, smooth } from './store';
import { startAudio, setMuted, isAudioStarted, onMusic } from './lib/audio';
import { World } from './world/World';
import { Overlay } from './ui/Overlay';
import { Hud } from './ui/Hud';
import { Intro } from './ui/Intro';
import { Lightbox } from './ui/Lightbox';
import { Letters } from './ui/Letters';
import { Admin } from './ui/Admin';
import { linkedLetter } from './letters';
import { isMobile, MAX_DPR, MIN_DPR } from './lib/device';
import { playFilm, stopFilm, onFilm } from './lib/film';
import { startVisit, noteFilm, noteLetter } from './lib/visit';
import { startSnap, pauseSnap } from './lib/snap';

export default function App() {
  const [entered, setEntered] = useState(false);
  const [showIntro, setShowIntro] = useState(true);
  const [muted, setMutedState] = useState(true);
  const [memory, setMemory] = useState(null);
  const [lettersOpen, setLettersOpen] = useState(false);
  const [forLetter] = useState(() => linkedLetter());
  const [openAt, setOpenAt] = useState(null);
  const [nowPlaying, setNowPlaying] = useState('');
  const [adminOpen, setAdminOpen] = useState(false);
  const [lowFx, setLowFx] = useState(isMobile); // phones start on the light pipeline

  // secret developer mode: Ctrl + Shift + D, or #dev in the address
  useEffect(() => {
    const check = () => location.hash === '#dev' && setAdminOpen(true);
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
        e.preventDefault();
        setAdminOpen(true);
      }
    };
    check();
    window.addEventListener('hashchange', check);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('hashchange', check);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  const [dpr, setDpr] = useState(MAX_DPR);

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const f = max > 0 ? Math.min(Math.max(window.scrollY / max, 0), 1) : 0;
      scroll.target = pageToQ(f);
      scroll.lakeTarget = pageToLake(f);
    };
    const onMove = (e) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('pointermove', onMove, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  useEffect(() => onMusic(setNowPlaying), []);
  // anonymous numbers for the private stats page (see lib/visit.js)
  useEffect(() => {
    startVisit();
    return onFilm((on) => on && noteFilm());
  }, []);
  useEffect(() => {
    if (lettersOpen) noteLetter();
  }, [lettersOpen]);

  // Lenis: buttery smooth page scrolling (wheel, trackpad and keyboard)
  useEffect(() => {
    const lenis = new Lenis({
      duration: isMobile ? 1.0 : 1.2,
      easing: (t) => 1 - Math.pow(1 - t, 3.0),
      wheelMultiplier: 0.45,
      touchMultiplier: 0.6,
      smoothWheel: true,
      // panels with their own scrolling (developer mode, letters, photo viewer, dialogs):
      // Lenis must leave their wheel/touch events alone, or they can't scroll
      prevent: (node) =>
        ['admin', 'ad-gate', 'letters', 'lightbox', 'lock-ask', 'compose-modal', 'crop-modal'].some((c) =>
          node.classList?.contains(c)
        ),
    });
    smooth.lenis = lenis;
    const stopSnap = startSnap(); // one flick = one month, through the years
    if (location.search.includes('debug')) window.__lenis = lenis; // used by the screenshot tests
    lenis.stop();
    let raf;
    const loop = (time) => {
      lenis.raf(time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      stopSnap();
      lenis.destroy();
      smooth.lenis = null;
    };
  }, []);

  // no scrolling behind the intro, a photo or the letters
  useEffect(() => {
    document.documentElement.classList.toggle('locked', !entered);
    const l = smooth.lenis;
    if (!l) return;
    if (entered && !memory && !lettersOpen && !adminOpen) l.start();
    else l.stop();
    pauseSnap(!(entered && !memory && !lettersOpen && !adminOpen));
  }, [entered, memory, lettersOpen, adminOpen]);

  const enter = (withSound, film = false, letter = false) => {
    if (letter && forLetter) {
      setOpenAt(forLetter.id);
      setLettersOpen(true);
    }
    if (withSound) {
      startAudio();
      setMutedState(false);
    }
    setEntered(true);
    setTimeout(() => setShowIntro(false), 1600);
    if (film) setTimeout(playFilm, 1700);
  };

  // a photo, the letters or developer mode opening on top pauses the film
  useEffect(() => {
    if (memory || lettersOpen || adminOpen) stopFilm();
  }, [memory, lettersOpen, adminOpen]);

  const toggleSound = () => {
    if (!isAudioStarted()) {
      startAudio();
      setMutedState(false);
      return;
    }
    setMuted(!muted);
    setMutedState(!muted);
  };

  const closeMemory = useCallback(() => setMemory(null), []);
  const openLetters = useCallback(() => setLettersOpen(true), []);
  const closeLetters = useCallback(() => setLettersOpen(false), []);

  useEffect(() => {
    const onOpenLettersEvt = () => setLettersOpen(true);
    window.addEventListener('sb-open-letters', onOpenLettersEvt);
    return () => window.removeEventListener('sb-open-letters', onOpenLettersEvt);
  }, []);

  return (
    <>
      <div className="stage">
        <Canvas
          flat
          frameloop={adminOpen ? 'never' : 'always'}
          shadows={isMobile ? false : 'soft'}
          dpr={dpr}
          camera={{ fov: 55, near: 0.1, far: 2500, position: [0, 203.5, 36] }}
          gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        >
          {/* drop resolution on slower GPUs instead of stuttering */}
          {/* slower GPUs: first lower the resolution, then drop the ambient-occlusion layer (shadows stay) */}
          <PerformanceMonitor
            flipflops={3}
            onDecline={() =>
              // first the extra effects go, then resolution, but never below the
              // screen's own pixels (that's what made everything look blurred)
              setDpr((d) => {
                setLowFx(true);
                return Math.max(MIN_DPR, d - 0.25);
              })
            }
          />
          <Suspense fallback={null}>
            <World onOpenMemory={setMemory} lowFx={lowFx} />
          </Suspense>
        </Canvas>
      </div>
      <Overlay onLetters={openLetters} />
      {entered && <Hud muted={muted} onToggleSound={toggleSound} onLetters={openLetters} nowPlaying={nowPlaying} />}
      <div className="scroll-space" style={{ height: `${STORY_VH}vh` }} aria-hidden="true" />
      {showIntro && <Intro onEnter={enter} forLetter={forLetter} />}
      <Lightbox memory={memory} onClose={closeMemory} />
      <Letters open={lettersOpen} onClose={closeLetters} openAt={openAt} onOpened={() => setOpenAt(null)} />
      <Admin
        open={adminOpen}
        onClose={() => {
          setAdminOpen(false);
          if (location.hash === '#dev') history.replaceState(null, '', location.pathname + location.search);
        }}
      />
    </>
  );
}

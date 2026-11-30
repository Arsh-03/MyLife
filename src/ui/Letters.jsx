import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LETTERS } from '../letters';
import { unseal, openFile } from '../lib/lock';
import { VoiceNote } from './VoiceNote';
import { playLetterSong, stopLetterSong, primeLetterAudio } from '../lib/audio';
import { sendGuestLetter } from '../lib/visit';
import { VoiceLetterModal } from './VoiceLetterModal';

// letters unlocked during this visit (so a person isn't asked twice)
const unlocked = new Map();

const resolve = (l) => (l.locked ? (unlocked.has(l.id) ? { ...l, ...unlocked.get(l.id) } : null) : l);
const norm = (s) => String(s || '').toLowerCase();
const who = (l) => norm(l.to).trim();
/** Letters to the same person are pages of one letter, in the order they were written. */
const pagesOf = (l) => LETTERS.filter((x) => who(x) === who(l));
/** One envelope per person (the first letter stands for the rest). */
const ENVELOPES = LETTERS.filter((l, i) => LETTERS.findIndex((x) => who(x) === who(l)) === i);
// the answer that opened a person's letter, so their next pages can open without asking again
const answers = new Map();

/** A photo that may be encrypted: decrypted in the browser only after the letter is opened. */
function PrivateImg({ item, alt }) {
  const [url, setUrl] = useState(typeof item === 'string' ? item : null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    openFile(item)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [item]);
  if (failed) return <div className="print-missing">Photo unavailable</div>;
  if (!url) return <div className="print-loading" />;
  return <img src={url} alt={alt} draggable={false} onContextMenu={(e) => e.preventDefault()} />;
}

/** The physical photo stack from the first version: tilted prints, the next ones peeking out behind. */
function PhotoStack({ photos, name }) {
  const [active, setActive] = useState(0);
  const wheelAt = useRef(0);
  const total = photos.length;
  useEffect(() => setActive(0), [photos]);
  if (!total) return null;
  const go = (d) => setActive((i) => (i + d + total) % total);
  const LAYOUT = [
    { rot: -3.5, s: 1, x: 0, y: 0, o: 1 },
    { rot: 4.5, s: 0.94, x: 10, y: -8, o: 0.75 },
    { rot: -8, s: 0.88, x: -12, y: -14, o: 0.5 },
    { rot: 8.5, s: 0.82, x: 14, y: -20, o: 0.25 },
  ];
  return (
    <div className="photo-stack-wrap">
      <div
        className="photo-stack"
        onWheel={(e) => {
          const now = performance.now();
          if (now - wheelAt.current < 380 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 8) return;
          wheelAt.current = now;
          go((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1);
        }}
      >
        {photos.map((p, i) => {
          const offset = (i - active + total) % total;
          const L = LAYOUT[Math.min(offset, 3)];
          const src = typeof p === 'string' ? p : p.src;
          const caption = typeof p === 'string' ? '' : p.caption || '';
          return (
            <figure
              key={src + i}
              className={`print ${offset === 0 ? 'active' : ''}`}
              onClick={() => (offset === 0 ? go(1) : setActive(i))}
              style={{
                transform: `translate(${L.x}px, ${L.y}px) rotate(${L.rot}deg) scale(${L.s})`,
                opacity: L.o,
                zIndex: 30 - offset,
              }}
            >
              <div className="print-head">
                <span>MEMOIR FILM</span>
                <span>
                  {i + 1} / {total}
                </span>
              </div>
              <div className="print-img">
                <PrivateImg item={p} alt={caption || `A moment with ${name}`} />
              </div>
              <figcaption>{caption || `A moment with ${name}`}</figcaption>
            </figure>
          );
        })}
      </div>
      {total > 1 && (
        <div className="letters-controls small">
          <button onClick={() => go(-1)} aria-label="Previous photo">←</button>
          <div className="letters-dots">
            {photos.map((_, i) => (
              <span key={i} className={i === active ? 'on' : ''} onClick={() => setActive(i)} />
            ))}
          </div>
          <button onClick={() => go(1)} aria-label="Next photo">→</button>
        </div>
      )}
    </div>
  );
}

/** Modal allowing a guest to leave a letter or reply directly to the host. */
function ComposeLetterModal({ initialTo = '', replyToId = null, onClose }) {
  const [name, setName] = useState(initialTo || '');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | sent | error
  const [error, setError] = useState('');
  const [showVoiceModal, setShowVoiceModal] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (message.trim().length < 2 || state === 'sending') return;
    setState('sending');
    try {
      await sendGuestLetter({ name: name.trim(), message: message.trim(), replyToId, email: email.trim() });
      setState('sent');
    } catch (err) {
      setError(err instanceof TypeError ? 'Letters cannot be sent from this copy yet.' : err.message);
      setState('error');
    }
  };

  return (
    <div className="compose-modal" onClick={(e) => e.target === e.currentTarget && state !== 'sending' && onClose()}>
      <form className={`compose-card ${state}`} onSubmit={submit}>
        <button type="button" className="compose-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        {state === 'sent' ? (
          <div className="compose-sent">
            <span className="compose-seal" aria-hidden="true">♥</span>
            <h3>Your letter is sealed.</h3>
            <p>Thank you for writing to me. It has been delivered quietly and kept safe for my eyes only.</p>
            <button type="button" className="btn ghost" onClick={onClose}>
              Back to letters
            </button>
          </div>
        ) : (
          <>
            <p className="eyebrow">{replyToId ? 'Replying to your letter' : 'Leave a letter for me'}</p>
            <h3>{replyToId ? `A reply from ${name || 'you'}` : 'Write what is on your heart'}</h3>
            <p className="compose-sub">
              {replyToId
                ? 'Your reply will be kept private and stored safely for me.'
                : 'Even if there wasn’t a letter here for you yet, I would love to hear from you.'}
            </p>
            <input
              value={name}
              maxLength={60}
              placeholder="Your name"
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
            <input
              type="text"
              value={email}
              maxLength={120}
              placeholder="Your email or social handle (optional, if you’d like a reply)"
              onChange={(e) => setEmail(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: 'rgba(255, 230, 210, 0.7)' }}>Your Words</span>
              <button
                type="button"
                className="compose-voice-btn"
                onClick={() => setShowVoiceModal(true)}
                title="Speak in Hinglish or English to structure this letter with AI"
              >
                🎙️✨ Speak your letter (AI)
              </button>
            </div>
            <textarea
              value={message}
              rows={6}
              placeholder="A few lines, a memory, or anything you'd like to say to me…"
              onChange={(e) => setMessage(e.target.value)}
              required
            />
            {state === 'error' && <p className="compose-error">{error}</p>}
            <div className="compose-actions">
              <button type="button" className="btn ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn primary" disabled={message.trim().length < 2 || state === 'sending'}>
                {state === 'sending' ? 'Sealing & sending…' : 'Seal & send letter'}
              </button>
            </div>
          </>
        )}
      </form>

      <VoiceLetterModal
        isOpen={showVoiceModal}
        onClose={() => setShowVoiceModal(false)}
        initialRecipient={initialTo || 'Me'}
        initialText={message}
        title={replyToId ? 'Speak your reply' : 'Speak your letter'}
        onApply={({ fullText }) => {
          setMessage(fullText);
        }}
      />
    </div>
  );
}

/** A carousel of sealed envelopes with search; the front one opens into a letter. */
export function Letters({ open, onClose, openAt = null, onOpened }) {
  const [index, setIndex] = useState(0);
  const [opening, setOpening] = useState(false);
  const [reading, setReading] = useState(null);
  const [asking, setAsking] = useState(null); // a locked letter waiting for its answer
  const [answer, setAnswer] = useState('');
  const [wrong, setWrong] = useState(false);
  const [broken, setBroken] = useState(false);
  const [checking, setChecking] = useState(false);
  const [query, setQuery] = useState('');
  const [songState, setSongState] = useState('none'); // none | playing | blocked
  const [composing, setComposing] = useState(null); // null | { to, replyToId }
  const drag = useRef(null);
  const wheelAt = useRef(0);
  const n = ENVELOPES.length;
  const [pageDir, setPageDir] = useState(0); // -1 / 1: which way the page turned

  const go = useCallback((d) => setIndex((i) => (i + d + n) % n), [n]);

  const matches = useMemo(() => {
    const q = norm(query).trim();
    if (!q) return [];
    return ENVELOPES.map((l, i) => ({ l, i, score: norm(l.to).startsWith(q) ? 0 : norm(l.to).includes(q) ? 1 : norm(l.relation).includes(q) ? 2 : 9 }))
      .filter((m) => m.score < 9)
      .sort((a, b) => a.score - b.score);
  }, [query]);

  // as you type, the best match glides to the front
  useEffect(() => {
    if (matches.length) setIndex(matches[0].i);
  }, [matches]);

  const showLetter = (l) => {
    const r = resolve(l);
    if (r) {
      setReading(r);
      setAsking(null);
    } else {
      setAsking(l);
      setAnswer('');
      setWrong(false);
    }
  };

  const openLetter = (l) => {
    primeLetterAudio(); // must happen during the tap, so phones allow the song
    setIndex(ENVELOPES.findIndex((e) => who(e) === who(l)));
    setPageDir(0);
    setOpening(true);
    setTimeout(() => {
      setOpening(false);
      showLetter(l);
    }, l.locked && !unlocked.has(l.id) ? 450 : 950);
  };

  const turnPage = async (dir) => {
    if (!reading) return;
    const pages = pagesOf(reading);
    const k = pages.findIndex((l) => l.id === reading.id);
    const next = pages[k + dir];
    if (!next) return;
    primeLetterAudio();
    setPageDir(dir);
    if (next.locked && !unlocked.has(next.id) && answers.has(who(next))) {
      // most people use one answer for all their pages: try it before asking again
      try {
        const payload = await unseal(next.cipher, answers.get(who(next)));
        if (payload) unlocked.set(next.id, payload);
      } catch {
        /* fall through to asking */
      }
    }
    const r = resolve(next);
    if (r) setReading(r);
    else {
      setReading(null);
      showLetter(next);
    }
  };

  const tryAnswer = async (e) => {
    e?.preventDefault();
    if (!asking || checking) return;
    primeLetterAudio();
    setChecking(true);
    setBroken(false);
    let payload = null;
    try {
      payload = await unseal(asking.cipher, answer);
    } catch (err) {
      // not a wrong answer: this device couldn't run the decryption at all
      console.error(err);
      setChecking(false);
      setBroken(true);
      return;
    }
    setChecking(false);
    if (!payload) {
      setWrong(true);
      return;
    }
    unlocked.set(asking.id, payload);
    answers.set(who(asking), answer);
    showLetter(asking);
  };

  // each letter can carry its own song; otherwise the background music keeps playing
  useEffect(() => {
    if (!reading?.song?.src) {
      stopLetterSong();
      setSongState('none');
      return;
    }
    let alive = true;
    setSongState('loading');
    openFile(reading.song)
      .then((url) => (alive ? playLetterSong(url) : false))
      .then((ok) => alive && setSongState(ok ? 'playing' : 'blocked'))
      .catch(() => alive && setSongState('blocked'));
    return () => {
      alive = false;
    };
  }, [reading]);

  // arriving from a personal link: go straight to that person's letter
  useEffect(() => {
    if (!open || !openAt) return;
    const l = LETTERS.find((x) => x.id === openAt);
    onOpened?.();
    if (l) setTimeout(() => openLetter(l), 500);
  }, [open, openAt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) {
      setReading(null);
      setAsking(null);
      setOpening(false);
      setQuery('');
      setComposing(null);
      stopLetterSong();
    }
  }, [open]);

  useEffect(() => {
    const onOpenEvt = (e) => {
      if (e.detail?.compose) {
        setComposing({ to: e.detail.to || '', replyToId: e.detail.replyToId || null });
      }
    };
    window.addEventListener('sb-open-letters', onOpenEvt);
    return () => window.removeEventListener('sb-open-letters', onOpenEvt);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      if (e.key === 'Escape') {
        if (composing) setComposing(null);
        else if (asking) setAsking(null);
        else if (reading) setReading(null);
        else onClose();
      }
      if (reading && e.key === 'ArrowRight') turnPage(1);
      if (reading && e.key === 'ArrowLeft') turnPage(-1);
      if (!reading && !asking && e.key === 'ArrowRight') go(1);
      if (!reading && !asking && e.key === 'ArrowLeft') go(-1);
      if (!reading && !asking && e.key === 'Enter') openLetter(ENVELOPES[index]);
    };
    window.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
    };
  }, [open, reading, asking, index, go, onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  return (
    <div className="letters" role="dialog" aria-modal="true" aria-label="Letters">
      <button className="letters-close" onClick={onClose} aria-label="Close letters">
        ✕
      </button>

      {!reading ? (
        <div className="letters-stage">
          <header className="letters-head">
            <p className="eyebrow">手紙 · Letters</p>
            <h2>To the people who wrote this story with me.</h2>
            <div className="letters-head-actions">
              <button
                type="button"
                className="btn ghost small leave-letter-head-cta"
                onClick={() => setComposing({ to: '', replyToId: null })}
              >
                ✍ Leave a letter for me
              </button>
            </div>
          </header>

          <form
            className="letter-search"
            onSubmit={(e) => {
              e.preventDefault();
              if (matches.length) openLetter(matches[0].l);
            }}
          >
            <span aria-hidden="true">⌕</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Looking for your letter? Type your name…"
              aria-label="Search letters by name"
              autoComplete="off"
              enterKeyHint="go"
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                ✕
              </button>
            )}
            {query && (
              <ul className="search-results">
                {matches.length ? (
                  matches.slice(0, 6).map(({ l }) => (
                    <li key={l.id}>
                      <button type="button" onClick={() => openLetter(l)}>
                        <span className="dot" style={{ background: l.color }} />
                        <span className="who">{l.to}</span>
                        <span className="rel">{l.relation}</span>
                        {l.locked && <span className="lock">🔒</span>}
                      </button>
                    </li>
                  ))
                ) : (
                  <li className="none no-letter-match">
                    <span>No letter with that name yet.</span>
                    <button
                      type="button"
                      className="btn-leave-letter"
                      onClick={() => setComposing({ to: query, replyToId: null })}
                    >
                      ✍ Leave me a letter instead →
                    </button>
                  </li>
                )}
              </ul>
            )}
          </form>

          {n === 0 ? (
            <p className="letters-hint">No letters yet.</p>
          ) : (
            <>
              <div
                className="carousel"
                onWheel={(e) => {
                  const now = performance.now();
                  if (now - wheelAt.current < 360 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 8) return;
                  wheelAt.current = now;
                  go((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1);
                }}
                onPointerDown={(e) => (drag.current = e.clientX)}
                onPointerUp={(e) => {
                  if (drag.current === null) return;
                  const dx = e.clientX - drag.current;
                  drag.current = null;
                  if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
                }}
              >
                {ENVELOPES.map((l, i) => {
                  const count = pagesOf(l).length;
                  let off = i - index;
                  if (off > n / 2) off -= n;
                  if (off < -n / 2) off += n;
                  const active = off === 0;
                  return (
                    <button
                      key={l.id}
                      className={`envelope ${active ? 'active' : ''} ${active && opening ? 'opening' : ''} ${l.locked ? 'locked' : ''} ${count > 1 ? 'many' : ''}`}
                      style={{
                        '--off': off,
                        '--abs': Math.abs(off),
                        '--seal': l.color,
                        zIndex: 10 - Math.abs(off),
                        opacity: Math.abs(off) > 2 ? 0 : 1,
                        pointerEvents: Math.abs(off) > 2 ? 'none' : 'auto',
                      }}
                      onClick={() => (active ? openLetter(l) : setIndex(i))}
                      aria-label={`Letter to ${l.to}${count > 1 ? `, ${count} pages` : ''}${l.locked ? ' (locked)' : ''}`}
                    >
                      {count > 1 && <span className="env-count">{count} letters</span>}
                      <span className="env-back" />
                      <span className="env-paper">
                        <span>{l.locked ? 'For your eyes only' : l.greeting}</span>
                      </span>
                      <span className="env-pocket">
                        <span className="env-to">To {l.to}</span>
                        <span className="env-rel">{l.relation}</span>
                      </span>
                      <span className="env-flap" />
                      <span className="env-seal">{l.locked ? '🔒' : '♥'}</span>
                    </button>
                  );
                })}
              </div>

              <div className="letters-controls">
                <button onClick={() => go(-1)} aria-label="Previous letter">←</button>
                <div className="letters-dots">
                  {ENVELOPES.map((l, i) => (
                    <span key={l.id} className={i === index ? 'on' : ''} onClick={() => setIndex(i)} />
                  ))}
                </div>
                <button onClick={() => go(1)} aria-label="Next letter">→</button>
              </div>
              <p className="letters-hint">
                {index + 1} of {n} · scroll or swipe to browse · tap the front envelope to open it
              </p>
            </>
          )}

          {asking && (
            <div className="lock-ask" role="dialog" aria-label={`Unlock the letter to ${asking.to}`}>
              <form key={wrong ? `w${answer}` : 'ok'} className={`lock-card ${wrong ? 'shake' : ''}`} onSubmit={tryAnswer}>
                <div className="lock-icon" style={{ '--seal': asking.color }}>
                  🔒
                </div>
                <p className="eyebrow">A letter for {asking.to}</p>
                <h3>{asking.question || 'Only you would know…'}</h3>
                <input
                  autoFocus
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                    setWrong(false);
                  }}
                  placeholder="Your answer"
                  aria-label="Your answer"
                />
                {asking.hint && <p className="lock-hint">Hint: {asking.hint}</p>}
                {wrong && <p className="lock-wrong">That’s not quite it. Try again.</p>}
                {broken && <p className="lock-wrong">This browser couldn’t open the lock. Please try another browser.</p>}
                <div className="lock-actions">
                  <button type="button" className="btn ghost" onClick={() => setAsking(null)}>
                    Back
                  </button>
                  <button type="submit" className="btn primary" disabled={!answer || checking}>
                    {checking ? 'Opening…' : 'Open the letter'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      ) : (
        <div className="letter-view">
          <PhotoStack photos={reading.photos || []} name={reading.to} />
          <article
            key={reading.id}
            className={`letter-paper ${pageDir > 0 ? 'turn-next' : pageDir < 0 ? 'turn-prev' : ''}`}
            style={{ '--seal': reading.color }}
          >
            {pagesOf(reading).length > 1 && (
              <span className="letter-page">
                Page {pagesOf(reading).findIndex((l) => l.id === reading.id) + 1} of {pagesOf(reading).length}
              </span>
            )}
            {reading.song?.src && (
              <button
                className={`letter-song ${songState}`}
                onClick={async () => {
                  if (songState === 'playing') {
                    stopLetterSong();
                    setSongState('blocked');
                  } else {
                    primeLetterAudio();
                    const ok = await playLetterSong(await openFile(reading.song));
                    setSongState(ok ? 'playing' : 'blocked');
                  }
                }}
              >
                <span className="bars" aria-hidden="true">
                  <i /><i /><i />
                </span>
                {songState === 'playing' ? '❚❚ ' : '▶ '}
                {reading.song.title || 'A song for you'}
              </button>
            )}
            <p className="letter-greeting">{reading.greeting}</p>
            {reading.voice && <VoiceNote item={reading.voice} label="Listen: a voice note for you" />}
            {(reading.body || []).map((p, i) => (
              <p key={i} className="letter-body">
                {p}
              </p>
            ))}
            <p className="letter-signoff">{reading.signoff},</p>
            <span className="letter-seal">♥</span>
          </article>
          <div className="letter-actions">
            <button className="btn ghost" onClick={() => setReading(null)}>
              ← All letters
            </button>
            <button
              type="button"
              className="btn ghost reply-cta"
              onClick={() => setComposing({ to: reading.to, replyToId: reading.id })}
            >
              ✍ Reply to this letter
            </button>
            {(() => {
              const pages = pagesOf(reading);
              const k = pages.findIndex((l) => l.id === reading.id);
              return (
                <>
                  {k > 0 && (
                    <button className="btn ghost" onClick={() => turnPage(-1)}>
                      ← Previous page
                    </button>
                  )}
                  {k < pages.length - 1 && (
                    <button className="btn primary" onClick={() => turnPage(1)}>
                      Next page →
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
      {composing && (
        <ComposeLetterModal
          initialTo={composing.to}
          replyToId={composing.replyToId}
          onClose={() => setComposing(null)}
        />
      )}
    </div>
  );
}

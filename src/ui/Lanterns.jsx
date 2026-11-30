import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchLanterns, sendLantern } from '../lib/visit';
import { isSpeechRecognitionSupported, createSpeechRecognizer } from '../lib/aiLetter';

/*
  THE GUESTBOOK: lanterns at the end. Visitors write a few words and let a
  lantern go; it rises into the dark above the heartbeat. Lanterns other
  people left (once you've approved them) drift up there too. Hover or tap
  one to read it.
*/

/** The lanterns in the scene show the messages in the 3D world. */
export function LanternSky() {
  return null;
}

/** "Leave a lantern": a few words, a name if you like, and let it go. */
export function LeaveLantern({ onOpenLetters }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | sent | error
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const recognizerRef = useRef(null);

  const toggleMic = () => {
    if (listening) {
      try {
        recognizerRef.current?.stop();
      } catch {
        /* ignore */
      }
      setListening(false);
      return;
    }
    const r = createSpeechRecognizer({
      lang: 'en-IN',
      onInterim: (text) => {
        setMessage(text.slice(0, 20));
      },
      onFinal: (accumulated) => {
        setMessage(accumulated.slice(0, 20));
      },
      onError: () => setListening(false),
      onStateChange: (active) => setListening(active),
    });
    recognizerRef.current = r;
    r?.start();
  };

  useEffect(() => {
    if (!open && recognizerRef.current) {
      try {
        recognizerRef.current.stop();
      } catch {
        /* ignore */
      }
      setListening(false);
    }
  }, [open]);

  const send = async (e) => {
    e.preventDefault();
    if (message.trim().length < 2 || state === 'sending') return;
    setState('sending');
    try {
      await sendLantern(name.trim(), message.trim());
      setState('sent');
      window.dispatchEvent(
        new CustomEvent('sb-new-lantern', {
          detail: { name: name.trim(), message: message.trim() },
        })
      );
    } catch (err) {
      setError(err instanceof TypeError ? 'Lanterns can’t be sent from this copy of the site yet.' : err.message);
      setState('error');
    }
  };
  if (!open)
    return (
      <button className="btn ghost lantern-cta" onClick={() => setOpen(true)}>
        🏮 Leave a lantern
      </button>
    );
  // the form opens on its own, centred over everything (it used to squeeze in beside the buttons and run off the screen)
  return createPortal(
    <div className="lantern-modal" onClick={(e) => e.target === e.currentTarget && state !== 'sending' && setOpen(false)}>
    <form className={`lantern-form ${state}`} onSubmit={send}>
      {state === 'sent' ? (
        <>
          <span className="lantern-rising" aria-hidden="true" />
          <p className="lantern-thanks">Your lantern is rising. Thank you for walking this with me.</p>
        </>
      ) : (
        <>
          <p className="eyebrow">A lantern for the sky</p>
          <div className="lantern-input-wrap">
            <textarea
              value={message}
              maxLength={20}
              rows={2}
              placeholder="A few words or a wish (max 20 chars)…"
              onChange={(e) => setMessage(e.target.value)}
              autoFocus
            />
            {isSpeechRecognitionSupported() && (
              <button
                type="button"
                className={`lantern-voice-btn ${listening ? 'listening' : ''}`}
                onClick={toggleMic}
                title="Speak in Hinglish or English"
              >
                {listening ? '⏹' : '🎙️'}
              </button>
            )}
            <span className={`lantern-count ${message.length >= 18 ? 'warn' : ''}`}>
              {message.length} / 20
            </span>
          </div>
          <input value={name} maxLength={40} placeholder="Your name (optional)" onChange={(e) => setName(e.target.value)} />
          {state === 'error' && <p className="lantern-error">{error}</p>}
          <div className="lantern-letter-cta">
            <span>Lanterns carry just a brief wish.</span>
            <button
              type="button"
              className="lantern-switch-btn"
              onClick={() => {
                setOpen(false);
                if (onOpenLetters) onOpenLetters();
                else window.dispatchEvent(new CustomEvent('sb-open-letters', { detail: { compose: true } }));
              }}
            >
              ✉ Want to write more? Leave me a letter instead →
            </button>
          </div>
          <div className="lantern-actions">
            <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
              Not now
            </button>
            <button className="btn primary" disabled={message.trim().length < 2 || state === 'sending'}>
              {state === 'sending' ? 'Letting go…' : 'Let it go'}
            </button>
          </div>
        </>
      )}
      {state === 'sent' && (
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
          Back
        </button>
      )}
    </form>
    </div>,
    document.body
  );
}

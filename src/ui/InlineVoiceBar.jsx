import React, { useEffect, useRef, useState } from 'react';
import {
  isSpeechRecognitionSupported,
  createSpeechRecognizer,
  startAudioRecording,
  rewriteLetterWithAI,
  getGeminiApiKey,
  saveGeminiApiKey,
  getRateLimitStatus,
  clearRateLimitCooldown,
} from '../lib/aiLetter';

/**
 * Inline Voice-to-Letter & AI Polish toolbar embedded directly inside Admin LetterEditor.
 * Dictates straight into the Letter textarea and rewrites Greeting, Body, and Sign-off in place.
 */
export function InlineVoiceBar({
  letterId = 'default',
  recipient = '',
  letterBodyText = '',
  greeting = '',
  signoff = '',
  onAppendText,
  onApplyPolished,
  onUndoPolished,
}) {
  const [lang, setLang] = useState('en-IN');
  const [tone, setTone] = useState('heartfelt');
  const [languageStyle, setLanguageStyle] = useState('hinglish');
  const [isListening, setIsListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [isPolishing, setIsPolishing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusKind, setStatusKind] = useState('info'); // info | warn | error | ok
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState(() => getGeminiApiKey());
  const [hasKey, setHasKey] = useState(() => Boolean(getGeminiApiKey()));
  const [rateStatus, setRateStatus] = useState(() => getRateLimitStatus());
  const [undoSnapshot, setUndoSnapshot] = useState(null);

  const recognizerRef = useRef(null);
  const recorderRef = useRef(null);
  const audioBlobRef = useRef(null);
  const onAppendTextRef = useRef(onAppendText);
  onAppendTextRef.current = onAppendText;
  const letterBodyRef = useRef(letterBodyText);
  letterBodyRef.current = letterBodyText;

  const backupKey = `sb_voice_backup_${letterId}`;
  const [backupDraft, setBackupDraft] = useState(() => {
    try {
      const raw = localStorage.getItem(`sb_voice_backup_${letterId}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const speechSupported = isSpeechRecognitionSupported();

  // Keep rate limiter status fresh
  useEffect(() => {
    const update = () => setRateStatus(getRateLimitStatus());
    const id = setInterval(update, 1000);
    window.addEventListener('sb-gemini-ratelimit-changed', update);
    return () => {
      clearInterval(id);
      window.removeEventListener('sb-gemini-ratelimit-changed', update);
    };
  }, []);

  // Clean up mic on unmount
  useEffect(() => () => stopAll(), []);

  const stopAll = async () => {
    if (recognizerRef.current) {
      try {
        recognizerRef.current.stop();
      } catch {
        /* ignore */
      }
      recognizerRef.current = null;
    }
    if (recorderRef.current) {
      try {
        audioBlobRef.current = await recorderRef.current.stop();
      } catch {
        /* ignore */
      }
      recorderRef.current = null;
    }
    setIsListening(false);
    setInterim('');
  };

  const toggleSpeak = async () => {
    if (isListening) {
      await stopAll();
      return;
    }

    setStatusMsg('');
    audioBlobRef.current = null;

    // Start parallel audio recording so Gemini can hear real pronunciation (e.g. Assalamu Alaikum)
    if (hasKey && navigator.mediaDevices?.getUserMedia) {
      try {
        recorderRef.current = await startAudioRecording();
      } catch {
        recorderRef.current = null;
      }
    }

    if (speechSupported) {
      const recognizer = createSpeechRecognizer({
        lang,
        onInterim: (text) => setInterim(text),
        onFinal: (_accumulated, chunk) => {
          if (chunk) {
            onAppendTextRef.current?.(chunk);
            try {
              const cur = letterBodyRef.current || '';
              const savedText = cur.trim() ? `${cur.trimEnd()} ${chunk}` : chunk;
              localStorage.setItem(backupKey, JSON.stringify({ text: savedText, at: Date.now() }));
              setBackupDraft(null);
            } catch {
              /* ignore */
            }
          }
          setInterim('');
        },
        onError: (err) => {
          if (err === 'not-allowed' || err === 'service-not-allowed') {
            setStatusKind('error');
            setStatusMsg('Microphone permission denied. Allow mic access in your browser.');
            setIsListening(false);
          } else if (err === 'audio-capture') {
            setStatusKind('error');
            setStatusMsg('No microphone detected. Check your mic connection.');
            setIsListening(false);
          }
          // Transient errors (no-speech, network, aborted) auto-recover via onend
        },
        onStateChange: (active) => setIsListening(active),
      });
      recognizerRef.current = recognizer;
      recognizer.start();
      setIsListening(true);
    } else if (recorderRef.current) {
      setIsListening(true);
      setStatusKind('info');
      setStatusMsg('Recording audio… click Stop then Polish with AI.');
    } else {
      setStatusKind('error');
      setStatusMsg('Microphone dictation is not supported in this browser.');
    }
  };

  const handlePolish = async () => {
    if (isListening) {
      await stopAll();
    }
    const text = letterBodyText.trim();
    const blob = audioBlobRef.current;

    if (!text && !blob) {
      setStatusKind('warn');
      setStatusMsg('Speak or type a few lines in the Letter box first.');
      return;
    }

    if (!hasKey) {
      setShowKeyBox(true);
      setStatusKind('warn');
      setStatusMsg('Connect your free Gemini API key below so AI can rewrite & elevate your letter (otherwise it only formats paragraphs).');
    }

    setIsPolishing(true);
    setStatusMsg('');

    try {
      const snapshot = { greeting, bodyText: letterBodyText, signoff };
      const res = await rewriteLetterWithAI({
        rawText: text,
        audioBlob: blob,
        recipient,
        tone,
        languageStyle,
        apiKey: apiKeyInput.trim(),
      });

      setUndoSnapshot(snapshot);
      onApplyPolished?.({
        greeting: res.greeting,
        body: res.body,
        signoff: res.signoff,
      });

      audioBlobRef.current = null;

      if (res.errorNotice) {
        setStatusKind('warn');
        setStatusMsg(res.errorNotice);
      } else {
        setStatusKind('ok');
        setStatusMsg(`✨ Rewritten in ${tone} tone using Gemini AI.`);
      }
    } catch (err) {
      setStatusKind('error');
      setStatusMsg(err.message || 'Could not polish letter.');
    } finally {
      setIsPolishing(false);
    }
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    onUndoPolished?.(undoSnapshot);
    setUndoSnapshot(null);
    setStatusKind('info');
    setStatusMsg('Restored your previous draft.');
  };

  const handleSaveKey = () => {
    const clean = apiKeyInput.trim();
    saveGeminiApiKey(clean);
    setHasKey(Boolean(clean));
    setShowKeyBox(false);
    setRateStatus(getRateLimitStatus());
    if (clean) {
      setStatusKind('ok');
      setStatusMsg('Gemini API key connected! Click "✨ Polish with AI" to rewrite your letter.');
    }
  };

  return (
    <div className="inline-voice-wrap">
      <div className="inline-voice-bar">
        <button
          type="button"
          className={`inline-mic-btn ${isListening ? 'listening' : ''}`}
          onClick={toggleSpeak}
          title={isListening ? 'Stop speaking' : 'Click & speak directly into the Letter box below'}
        >
          {isListening ? '⏹ Stop' : '🎙️ Speak'}
        </button>

        <select
          className="inline-voice-select"
          value={lang}
          onChange={(e) => {
            setLang(e.target.value);
            if (isListening) stopAll();
          }}
          title="Spoken language"
          aria-label="Spoken language"
        >
          <option value="en-IN">🇮🇳 Hinglish</option>
          <option value="hi-IN">🗣️ Hindi</option>
          <option value="en-US">🌐 English</option>
        </select>

        <select
          className="inline-voice-select"
          value={tone}
          onChange={(e) => setTone(e.target.value)}
          title="Rewrite tone"
          aria-label="Rewrite tone"
        >
          <option value="heartfelt">💖 Heartfelt</option>
          <option value="poetic">📜 Poetic</option>
          <option value="nostalgic">☕ Nostalgic</option>
          <option value="casual">🌸 Warm & Casual</option>
          <option value="short">⚡ Short & Sweet</option>
        </select>

        <select
          className="inline-voice-select"
          value={languageStyle}
          onChange={(e) => setLanguageStyle(e.target.value)}
          title="Output style"
          aria-label="Output style"
        >
          <option value="hinglish">Keep Hinglish</option>
          <option value="english">English</option>
          <option value="hindi">Hindi</option>
        </select>

        <button
          type="button"
          className="inline-polish-btn"
          disabled={isPolishing || (!letterBodyText.trim() && !isListening)}
          onClick={handlePolish}
          title="Rewrite and polish your draft in the selected tone"
        >
          {isPolishing
            ? '✨ Rewriting…'
            : hasKey && !rateStatus.available
            ? `⏳ Wait ${rateStatus.waitSeconds}s`
            : '✨ Polish with AI'}
        </button>

        {undoSnapshot && (
          <button type="button" className="inline-undo-btn" onClick={handleUndo} title="Revert to draft before AI polish">
            ↩ Undo
          </button>
        )}

        {backupDraft?.text && backupDraft.text.trim() !== letterBodyText.trim() && (
          <button
            type="button"
            className="inline-undo-btn"
            onClick={() => {
              onApplyPolished?.({ greeting, body: backupDraft.text.split(/\n\s*\n/), signoff });
              setBackupDraft(null);
              setStatusKind('ok');
              setStatusMsg('Recovered your previous unsaved voice draft!');
            }}
            title="Restore your last spoken draft from before a refresh/crash"
          >
            🛟 Recover Draft
          </button>
        )}

        <button
          type="button"
          className={`inline-rate-pill ${!hasKey ? 'nokey' : rateStatus.available ? 'ok' : 'busy'}`}
          onClick={() => setShowKeyBox((s) => !s)}
          title="Configure Gemini API key & view free rate limits"
        >
          <span className="dot" />
          {!hasKey
            ? '🔑 Connect AI Key'
            : rateStatus.available
            ? `AI ${rateStatus.rpmRemaining}/${rateStatus.rpmLimit} RPM`
            : `Busy ${rateStatus.waitSeconds}s`}
        </button>
      </div>

      {isListening && (
        <div className="inline-live-line">
          <span className="live-dot" />
          <span>
            {interim ? `Hearing: "${interim}"` : 'Listening… speak naturally; words appear directly in the Letter box below.'}
          </span>
        </div>
      )}

      {statusMsg && <div className={`inline-voice-status ${statusKind}`}>{statusMsg}</div>}

      {showKeyBox && (
        <div className="inline-key-drawer">
          <div className="inline-key-top">
            <strong>Gemini Free Tier (15 RPM · 1,500/day)</strong>
            <span>
              Used: {rateStatus.rpmUsed}/{rateStatus.rpmLimit} this min · {rateStatus.dailyCount}/{rateStatus.rpdLimit} today
            </span>
          </div>
          {rateStatus.isCoolingDown && (
            <div className="inline-key-cooldown">
              <span>Cooldown: {rateStatus.cooldownSecondsLeft}s left</span>
              <button
                type="button"
                className="voice-reset-cooldown"
                onClick={() => {
                  clearRateLimitCooldown();
                  setRateStatus(getRateLimitStatus());
                }}
              >
                Reset
              </button>
            </div>
          )}
          <div className="voice-api-input-row">
            <input
              type="password"
              placeholder="Paste Gemini API key (free at aistudio.google.com)…"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
            />
            <button type="button" className="btn primary small" onClick={handleSaveKey}>
              Save
            </button>
            {apiKeyInput && (
              <button
                type="button"
                className="btn ghost small"
                onClick={() => {
                  setApiKeyInput('');
                  saveGeminiApiKey('');
                  setHasKey(false);
                }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

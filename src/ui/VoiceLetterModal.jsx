import React, { useState, useEffect, useRef } from 'react';
import {
  isSpeechRecognitionSupported,
  createSpeechRecognizer,
  startAudioRecording,
  rewriteLetterWithAI,
  getGeminiApiKey,
  saveGeminiApiKey,
  getRateLimitStatus,
  clearRateLimitCooldown,
  GEMINI_LIMITS,
} from '../lib/aiLetter';

export function VoiceLetterModal({
  isOpen,
  onClose,
  onApply,
  initialRecipient = '',
  initialText = '',
  title = 'Voice to Letter AI',
}) {
  const [lang, setLang] = useState('en-IN'); // en-IN (Hinglish / Indian accent), hi-IN, en-US
  const [tone, setTone] = useState('heartfelt'); // heartfelt | poetic | nostalgic | casual | short
  const [languageStyle, setLanguageStyle] = useState('hinglish'); // hinglish | english | hindi
  const [recipient, setRecipient] = useState(initialRecipient || '');
  const [transcript, setTranscript] = useState(initialText || '');
  const [interim, setInterim] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [polished, setPolished] = useState(null); // { greeting, body, signoff, fullText, source, rateLimited, waitSeconds }
  const [view, setView] = useState('dictate'); // 'dictate' | 'result'
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [rateStatus, setRateStatus] = useState(getRateLimitStatus());

  // Audio recording fallback
  const [isRecordingFallback, setIsRecordingFallback] = useState(false);
  const [recordedAudioBlob, setRecordedAudioBlob] = useState(null);
  const audioRecorderRef = useRef(null);

  const recognizerRef = useRef(null);
  const speechSupported = isSpeechRecognitionSupported();

  // Reset and load key when opening
  useEffect(() => {
    if (isOpen) {
      const key = getGeminiApiKey();
      setApiKeyInput(key);
      setHasKey(Boolean(key));
      setRecipient(initialRecipient || '');
      setTranscript(initialText || '');
      setInterim('');
      setPolished(null);
      setView('dictate');
      setErrorMsg('');
      setRateStatus(getRateLimitStatus());
    } else {
      stopAllListening();
    }
  }, [isOpen, initialRecipient, initialText]);

  // Clean up when unmounting
  useEffect(() => {
    return () => {
      stopAllListening();
    };
  }, []);

  // Live 1-second ticker for rate limit window and cooldowns
  useEffect(() => {
    if (!isOpen) return;
    const update = () => setRateStatus(getRateLimitStatus());
    update();
    const interval = setInterval(update, 1000);
    const onRateChange = (e) => setRateStatus(e.detail || getRateLimitStatus());
    window.addEventListener('sb-gemini-ratelimit-changed', onRateChange);
    return () => {
      clearInterval(interval);
      window.removeEventListener('sb-gemini-ratelimit-changed', onRateChange);
    };
  }, [isOpen]);

  const stopAllListening = () => {
    if (recognizerRef.current) {
      try {
        recognizerRef.current.stop();
      } catch {
        /* ignore */
      }
      recognizerRef.current = null;
    }
    if (audioRecorderRef.current) {
      try {
        audioRecorderRef.current.stop();
      } catch {
        /* ignore */
      }
      audioRecorderRef.current = null;
    }
    setIsListening(false);
    setIsRecordingFallback(false);
    setInterim('');
  };

  // Toggle speech recognition
  const toggleListening = () => {
    if (isListening || isRecordingFallback) {
      stopAllListening();
      return;
    }

    setErrorMsg('');

    if (speechSupported) {
      try {
        const recognizer = createSpeechRecognizer({
          lang,
          onInterim: (text) => setInterim(text),
          onFinal: (accumulated) => {
            setTranscript((prev) => {
              const base = prev.trim();
              const addition = accumulated.trim();
              if (!base) return addition;
              if (base.endsWith(addition)) return base;
              return `${base} ${addition}`;
            });
            setInterim('');
          },
          onError: (err) => {
            if (err === 'not-allowed') {
              setErrorMsg('Microphone access was denied. Please allow microphone permissions in your browser.');
            } else if (err !== 'no-speech') {
              setErrorMsg(`Speech recognition status: ${err}`);
            }
            setIsListening(false);
          },
          onStateChange: (active) => setIsListening(active),
        });

        recognizerRef.current = recognizer;
        recognizer.start();
        setIsListening(true);
      } catch (err) {
        console.error('Error starting speech recognition:', err);
        setErrorMsg('Could not start Web Speech dictation. Switching to audio recording fallback.');
        startFallbackRecording();
      }
    } else {
      startFallbackRecording();
    }
  };

  const startFallbackRecording = async () => {
    try {
      setIsRecordingFallback(true);
      setErrorMsg('');
      const recorder = await startAudioRecording();
      audioRecorderRef.current = recorder;
    } catch (err) {
      console.error('Media recording error:', err);
      setIsRecordingFallback(false);
      setErrorMsg('Microphone access error: ' + (err.message || 'Unable to record audio.'));
    }
  };

  const stopFallbackRecording = async () => {
    if (audioRecorderRef.current) {
      try {
        const blob = await audioRecorderRef.current.stop();
        setRecordedAudioBlob(blob);
      } catch (err) {
        console.error('Stop recording error:', err);
      }
      audioRecorderRef.current = null;
    }
    setIsRecordingFallback(false);
  };

  const handleLangChange = (newLang) => {
    setLang(newLang);
    if (isListening && recognizerRef.current) {
      recognizerRef.current.stop();
      recognizerRef.current = null;
      setIsListening(false);
    }
  };

  // AI Polish execution
  const runAiPolish = async (forceLocal = false) => {
    const textToProcess = (transcript + (interim ? ' ' + interim : '')).trim();
    if (!textToProcess && !recordedAudioBlob) {
      setErrorMsg('Please speak or type a few thoughts before polishing.');
      return;
    }

    // Stop active listening before processing
    stopAllListening();
    setIsProcessing(true);
    setErrorMsg('');

    try {
      const res = await rewriteLetterWithAI({
        rawText: textToProcess,
        audioBlob: recordedAudioBlob,
        recipient,
        tone,
        languageStyle,
        apiKey: apiKeyInput.trim(),
        forceLocal,
      });

      setPolished(res);
      setView('result');
      setRateStatus(getRateLimitStatus());
    } catch (err) {
      console.error('AI polishing failed:', err);
      setErrorMsg(err.message || 'Failed to rewrite letter. Please try again.');
      setRateStatus(getRateLimitStatus());
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveApiKey = () => {
    saveGeminiApiKey(apiKeyInput.trim());
    setHasKey(Boolean(apiKeyInput.trim()));
    setShowKeyConfig(false);
    setRateStatus(getRateLimitStatus());
  };

  const loadHinglishSample = () => {
    setRecipient('Karan');
    setTranscript(
      'bhai sun tu hamesha sath raha hai jab bhi life me struggle hua tha... remember wo college ke time raat ko do baje tapri pe chai peene jaate the and kitni baatein karte the? i really miss those days yaar. thank you for always believing in me and being like a brother. hamesha khush reh and let us catch up soon!'
    );
  };

  if (!isOpen) return null;

  return (
    <div className="voice-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="voice-modal-card" role="dialog" aria-modal="true">
        {/* Header */}
        <header className="voice-modal-head">
          <div className="voice-head-info">
            <span className="voice-head-eyebrow">✨ AI Voice Letter Assistant · Admin Only</span>
            <h3>{title}</h3>
            <p className="voice-head-desc">
              Speak naturally in Hinglish or English — AI weaves your raw thoughts into an eloquent, structured letter.
            </p>
          </div>
          <div className="voice-head-actions">
            {/* Live Availability & Rate Limit Pill */}
            {hasKey ? (
              <div
                className={`voice-rate-pill ${rateStatus.available ? 'available' : 'busy'}`}
                title={
                  rateStatus.available
                    ? `${rateStatus.rpmRemaining}/${rateStatus.rpmLimit} requests left this minute · ${rateStatus.rpdRemaining}/${rateStatus.rpdLimit} today`
                    : `Gemini Free Tier limit active (${rateStatus.reason}). Ready in ${rateStatus.waitSeconds}s`
                }
                onClick={() => setShowKeyConfig((s) => !s)}
              >
                <span className={`status-dot ${rateStatus.available ? 'online' : 'cooldown'}`} />
                <span className="rate-text">
                  {rateStatus.available
                    ? `AI Ready (${rateStatus.rpmRemaining}/${rateStatus.rpmLimit} RPM)`
                    : `AI Busy (${rateStatus.waitSeconds}s)`}
                </span>
              </div>
            ) : (
              <div className="voice-rate-pill local" title="Using smart offline speech parser (no key needed)">
                <span className="status-dot offline" />
                <span className="rate-text">Local Parser</span>
              </div>
            )}

            <button
              type="button"
              className={`voice-key-btn ${hasKey ? 'active' : ''}`}
              title={hasKey ? 'Gemini API key & Rate Limiter settings' : 'Configure Gemini API Key'}
              onClick={() => setShowKeyConfig((s) => !s)}
            >
              ⚙️ {hasKey ? 'Limits & Key' : 'Connect Key'}
            </button>
            <button type="button" className="voice-modal-close" onClick={onClose} aria-label="Close modal">
              ✕
            </button>
          </div>
        </header>

        {/* API Key & Rate Limits Drawer */}
        {showKeyConfig && (
          <div className="voice-api-drawer">
            <div className="voice-api-head">
              <strong>Google Gemini Free Tier Rate Limiter</strong>
              <small>Free Limits: 15 RPM · 1,500 RPD</small>
            </div>

            {/* Live Meter Stats */}
            <div className="voice-rate-meters">
              <div className="meter-card">
                <div className="meter-info">
                  <span>Minute Window (RPM)</span>
                  <strong>{rateStatus.rpmUsed} / {rateStatus.rpmLimit} reqs</strong>
                </div>
                <div className="meter-bar-track">
                  <div
                    className={`meter-bar-fill ${rateStatus.rpmUsed >= 12 ? 'warn' : ''}`}
                    style={{ width: `${Math.min(100, (rateStatus.rpmUsed / rateStatus.rpmLimit) * 100)}%` }}
                  />
                </div>
                <span className="meter-sub">
                  {rateStatus.rpmRemaining > 0
                    ? `${rateStatus.rpmRemaining} requests remaining this minute`
                    : `Rate limit hit! Resets in ${rateStatus.waitSeconds}s`}
                </span>
              </div>

              <div className="meter-card">
                <div className="meter-info">
                  <span>Daily Quota (RPD)</span>
                  <strong>{rateStatus.dailyCount} / {rateStatus.rpdLimit} reqs</strong>
                </div>
                <div className="meter-bar-track">
                  <div
                    className="meter-bar-fill"
                    style={{ width: `${Math.min(100, (rateStatus.dailyCount / rateStatus.rpdLimit) * 100)}%` }}
                  />
                </div>
                <span className="meter-sub">{rateStatus.rpdRemaining} requests left today</span>
              </div>
            </div>

            {rateStatus.isCoolingDown && (
              <div className="voice-cooldown-box">
                <span>⏳ Active Cooldown: <strong>{rateStatus.cooldownSecondsLeft}s remaining</strong></span>
                <button
                  type="button"
                  className="voice-reset-cooldown"
                  onClick={() => {
                    clearRateLimitCooldown();
                    setRateStatus(getRateLimitStatus());
                  }}
                >
                  Clear Cooldown
                </button>
              </div>
            )}

            <div className="voice-api-key-section">
              <p className="voice-api-note">
                Connect your free key from <a href="https://aistudio.google.com" target="_blank" rel="noreferrer">aistudio.google.com</a>. If the 15 RPM free limit is reached, Antigravity gracefully falls back to the smart local parser so you are never blocked.
              </p>
              <div className="voice-api-input-row">
                <input
                  type="password"
                  placeholder="AIzaSy..."
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                />
                <button type="button" className="btn primary small" onClick={handleSaveApiKey}>
                  Save Key
                </button>
                {apiKeyInput && (
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => {
                      setApiKeyInput('');
                      saveGeminiApiKey('');
                      setHasKey(false);
                      setRateStatus(getRateLimitStatus());
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Error Banner */}
        {errorMsg && <div className="voice-error-banner">⚠️ {errorMsg}</div>}

        {/* Content Body */}
        {view === 'dictate' ? (
          <div className="voice-body">
            {/* Context Controls */}
            <div className="voice-params-grid">
              <label className="voice-field">
                <span>Who is this letter for?</span>
                <input
                  type="text"
                  placeholder="e.g. Karan, Mom, Ananya, A friend"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                />
              </label>

              <label className="voice-field">
                <span>Microphone Language</span>
                <select value={lang} onChange={(e) => handleLangChange(e.target.value)}>
                  <option value="en-IN">🇮🇳 Hinglish / Indian Accent</option>
                  <option value="hi-IN">🗣️ Hindi</option>
                  <option value="en-US">🌐 English</option>
                </select>
              </label>

              <label className="voice-field">
                <span>Emotional Tone</span>
                <select value={tone} onChange={(e) => setTone(e.target.value)}>
                  <option value="heartfelt">💖 Heartfelt & Sincere</option>
                  <option value="poetic">📜 Deep & Poetic</option>
                  <option value="nostalgic">☕ Nostalgic & Memories</option>
                  <option value="casual">🌸 Warm & Intimate</option>
                  <option value="short">⚡ Short & Sweet</option>
                </select>
              </label>

              <label className="voice-field">
                <span>Hinglish Expression</span>
                <select value={languageStyle} onChange={(e) => setLanguageStyle(e.target.value)}>
                  <option value="hinglish">✨ Keep Hinglish Soul (Natural blend)</option>
                  <option value="english">📖 Translate into Heartfelt English</option>
                  <option value="hindi">🇮🇳 Conversational Hindi</option>
                </select>
              </label>
            </div>

            {/* Mic Centerpiece */}
            <div className="voice-mic-container">
              <button
                type="button"
                className={`voice-mic-button ${isListening || isRecordingFallback ? 'listening' : ''}`}
                onClick={toggleListening}
                aria-label={isListening || isRecordingFallback ? 'Stop recording voice note' : 'Start speaking voice note'}
              >
                <span className="mic-icon">{isListening || isRecordingFallback ? '⏹' : '🎙️'}</span>
                <span className="mic-pulse-ring" />
                <span className="mic-pulse-ring delay" />
              </button>

              <div className="voice-mic-status">
                {isListening ? (
                  <div className="voice-active-indicator">
                    <span className="live-dot" />
                    <strong>Listening in {lang === 'en-IN' ? 'Hinglish' : lang}…</strong>
                    <span>Speak freely without worrying about punctuation or formatting</span>
                  </div>
                ) : isRecordingFallback ? (
                  <div className="voice-active-indicator">
                    <span className="live-dot" />
                    <strong>Recording voice audio…</strong>
                    <span>Tap stop when finished</span>
                  </div>
                ) : (
                  <div className="voice-idle-indicator">
                    <strong>Tap the microphone to speak</strong>
                    <span>Or type / paste your unstructured thoughts below</span>
                  </div>
                )}
              </div>
            </div>

            {/* Waveform Visualizer simulation */}
            {(isListening || isRecordingFallback) && (
              <div className="voice-soundwaves" aria-hidden="true">
                {Array.from({ length: 24 }, (_, i) => (
                  <span
                    key={i}
                    className="wave-bar"
                    style={{
                      animationDuration: `${0.4 + (i % 5) * 0.15}s`,
                      animationDelay: `${(i % 4) * 0.1}s`,
                    }}
                  />
                ))}
              </div>
            )}

            {/* Spoken Transcript Input & Live Preview */}
            <div className="voice-transcript-box">
              <div className="voice-transcript-header">
                <span>Raw Voice Note / Unstructured Words:</span>
                <div className="voice-transcript-quick">
                  {!transcript && (
                    <button type="button" className="voice-sample-btn" onClick={loadHinglishSample}>
                      Try Sample Hinglish Note
                    </button>
                  )}
                  {transcript && (
                    <button
                      type="button"
                      className="voice-clear-btn"
                      onClick={() => {
                        setTranscript('');
                        setInterim('');
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <textarea
                rows={5}
                value={transcript + (interim ? (transcript ? ' ' : '') + interim : '')}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Your spoken words will appear here in real time. Feel free to speak in a mix of Hindi and English…"
              />
            </div>

            {/* Bottom Actions */}
            <div className="voice-modal-foot">
              <button type="button" className="btn ghost" onClick={onClose}>
                Cancel
              </button>

              {/* Instant Smart Local button to bypass API quota */}
              {hasKey && (
                <button
                  type="button"
                  className="btn ghost small voice-local-quick-btn"
                  disabled={(!transcript.trim() && !interim) || isProcessing}
                  onClick={() => runAiPolish(true)}
                  title="Format instantly with smart local parser without consuming Gemini quota"
                >
                  🪄 Smart Local (No Quota)
                </button>
              )}

              <button
                type="button"
                className={`btn primary voice-polish-cta ${!rateStatus.available ? 'cooling' : ''}`}
                disabled={(!transcript.trim() && !interim && !recordedAudioBlob) || isProcessing}
                onClick={() => runAiPolish(false)}
              >
                {isProcessing
                  ? '✨ Weaving into Letter…'
                  : !rateStatus.available
                  ? `⏳ Wait ${rateStatus.waitSeconds}s (or Polish Locally)`
                  : '✨ Polish into Letter with AI'}
              </button>
            </div>
          </div>
        ) : (
          /* Polished Letter View */
          <div className="voice-result-body">
            <div className={`voice-result-banner ${polished?.rateLimited ? 'rate-limited' : ''}`}>
              <span className="voice-sparkle">{polished?.rateLimited ? '⏳' : '✨'}</span>
              <div>
                <strong>
                  {polished?.rateLimited
                    ? 'Gemini Rate Limit Active · Formatted using Smart Local Parser'
                    : 'Your letter has been structured and rewritten.'}
                </strong>
                <span className="voice-result-source">
                  {polished?.errorNotice ||
                    (polished?.source === 'gemini'
                      ? 'Polished using Gemini AI with heartfelt Hinglish phrasing'
                      : 'Structured with smart local speech parser')}
                </span>
              </div>
            </div>

            {/* Structured Letter Preview */}
            <div className="voice-letter-paper">
              <label className="voice-paper-field">
                <span className="field-tag">Greeting</span>
                <input
                  type="text"
                  value={polished?.greeting || ''}
                  onChange={(e) => setPolished({ ...polished, greeting: e.target.value })}
                />
              </label>

              <label className="voice-paper-field">
                <span className="field-tag">Letter Body (Paragraphs)</span>
                <textarea
                  rows={8}
                  value={(polished?.body || []).join('\n\n')}
                  onChange={(e) =>
                    setPolished({
                      ...polished,
                      body: e.target.value.split(/\n\s*\n/).filter(Boolean),
                    })
                  }
                />
              </label>

              <label className="voice-paper-field">
                <span className="field-tag">Sign-off</span>
                <input
                  type="text"
                  value={polished?.signoff || ''}
                  onChange={(e) => setPolished({ ...polished, signoff: e.target.value })}
                />
              </label>
            </div>

            {/* Action Bar */}
            <div className="voice-modal-foot">
              <button type="button" className="btn ghost" onClick={() => setView('dictate')}>
                ← Speak More / Adjust
              </button>
              <button
                type="button"
                className="btn primary voice-apply-cta"
                onClick={() => {
                  const finalGreeting = polished?.greeting || '';
                  const finalBody = polished?.body || [];
                  const finalSignoff = polished?.signoff || '';
                  const finalFullText = `${finalGreeting}\n\n${finalBody.join('\n\n')}\n\n${finalSignoff}`.trim();

                  onApply?.({
                    greeting: finalGreeting,
                    body: finalBody,
                    signoff: finalSignoff,
                    fullText: finalFullText,
                    recipient,
                  });
                  onClose();
                }}
              >
                💌 Insert into Letter
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

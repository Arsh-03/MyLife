import React, { useState, useEffect, useRef } from 'react';
import {
  isSpeechRecognitionSupported,
  createSpeechRecognizer,
  startAudioRecording,
  rewriteLetterWithAI,
  getGeminiApiKey,
  saveGeminiApiKey,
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
  const [polished, setPolished] = useState(null); // { greeting, body, signoff, fullText, source }
  const [view, setView] = useState('dictate'); // 'dictate' | 'result'
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hasKey, setHasKey] = useState(false);

  // Audio recording fallback
  const [isRecordingFallback, setIsRecordingFallback] = useState(false);
  const [recordedAudioBlob, setRecordedAudioBlob] = useState(null);
  const audioRecorderRef = useRef(null);

  const recognizerRef = useRef(null);
  const speechSupported = isSpeechRecognitionSupported();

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
    } else {
      // Stop when modal closes
      stopAllListening();
    }
  }, [isOpen, initialRecipient, initialText]);

  // Clean up when unmounting
  useEffect(() => {
    return () => {
      stopAllListening();
    };
  }, []);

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
  const runAiPolish = async () => {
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
      });

      setPolished(res);
      setView('result');
    } catch (err) {
      console.error('AI polishing failed:', err);
      setErrorMsg(err.message || 'Failed to rewrite letter. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveApiKey = () => {
    saveGeminiApiKey(apiKeyInput.trim());
    setHasKey(Boolean(apiKeyInput.trim()));
    setShowKeyConfig(false);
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
            <span className="voice-head-eyebrow">✨ AI Voice Letter Assistant</span>
            <h3>{title}</h3>
            <p className="voice-head-desc">
              Speak naturally in Hinglish or English — AI weaves your raw words into a moving, beautifully structured letter.
            </p>
          </div>
          <div className="voice-head-actions">
            <button
              type="button"
              className={`voice-key-btn ${hasKey ? 'active' : ''}`}
              title={hasKey ? 'Gemini API key configured' : 'Configure Gemini API Key'}
              onClick={() => setShowKeyConfig((s) => !s)}
            >
              🔑 {hasKey ? 'AI Connected' : 'Connect Key'}
            </button>
            <button type="button" className="voice-modal-close" onClick={onClose} aria-label="Close modal">
              ✕
            </button>
          </div>
        </header>

        {/* API Key Drawer */}
        {showKeyConfig && (
          <div className="voice-api-drawer">
            <div className="voice-api-head">
              <strong>Google Gemini API Key</strong>
              <small>Optional: Free tier available at aistudio.google.com</small>
            </div>
            <p className="voice-api-note">
              Connect your free Gemini key for full emotional AI writing and Hinglish voice translation. Without a key, our smart local structuring parser will still format your paragraphs cleanly.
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
                  }}
                >
                  Clear
                </button>
              )}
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
                    <span>Speak your heart out without worrying about formatting</span>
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
              <button
                type="button"
                className="btn primary voice-polish-cta"
                disabled={(!transcript.trim() && !interim && !recordedAudioBlob) || isProcessing}
                onClick={runAiPolish}
              >
                {isProcessing ? '✨ Weaving into Letter…' : '✨ Polish into Letter with AI'}
              </button>
            </div>
          </div>
        ) : (
          /* Polished Letter View */
          <div className="voice-result-body">
            <div className="voice-result-banner">
              <span className="voice-sparkle">✨</span>
              <div>
                <strong>Your letter has been structured and rewritten.</strong>
                <span className="voice-result-source">
                  {polished?.source === 'gemini'
                    ? 'Polished using Gemini AI with heartfelt Hinglish phrasing'
                    : 'Structured with smart local speech parser'}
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

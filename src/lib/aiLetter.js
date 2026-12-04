// Speech-to-Text (STT) and AI-powered Letter Structuring Engine
// Supports real-time speech transcription, Hinglish voice processing, and Gemini AI rewriting.

const GEMINI_KEY_STORAGE = 'sb_gemini_api_key';
const RATELIMIT_STORAGE = 'sb_gemini_ratelimit';

// Rate Limiter Configuration for Gemini Free Tier
export const GEMINI_LIMITS = {
  RPM: 15, // 15 requests per minute
  RPD: 1500, // 1,500 requests per day
  WINDOW_MS: 60 * 1000,
  DEFAULT_COOLDOWN_MS: 60 * 1000,
};

function getStoredRateData() {
  try {
    const raw = localStorage.getItem(RATELIMIT_STORAGE);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return {
    timestamps: [],
    dailyCount: 0,
    dailyDate: new Date().toISOString().slice(0, 10),
    cooldownUntil: 0,
    lastError: null,
  };
}

function saveStoredRateData(data) {
  try {
    localStorage.setItem(RATELIMIT_STORAGE, JSON.stringify(data));
  } catch {
    /* storage unavailable */
  }
}

export function getRateLimitStatus() {
  const data = getStoredRateData();
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);

  // Filter out timestamps older than 60 seconds
  const validTimestamps = (data.timestamps || []).filter((ts) => now - ts < GEMINI_LIMITS.WINDOW_MS);

  // Reset daily count if date has changed
  const dailyCount = data.dailyDate === today ? (data.dailyCount || 0) : 0;

  // Check active cooldown
  const cooldownUntil = data.cooldownUntil || 0;
  const isCoolingDown = cooldownUntil > now;
  const cooldownSecondsLeft = isCoolingDown ? Math.ceil((cooldownUntil - now) / 1000) : 0;

  const rpmUsed = validTimestamps.length;
  const rpmRemaining = Math.max(0, GEMINI_LIMITS.RPM - rpmUsed);
  const rpdRemaining = Math.max(0, GEMINI_LIMITS.RPD - dailyCount);

  let available = true;
  let waitSeconds = 0;
  let reason = 'OK';

  if (isCoolingDown) {
    available = false;
    waitSeconds = cooldownSecondsLeft;
    reason = 'RATE_LIMITED_429';
  } else if (rpmRemaining <= 0) {
    available = false;
    const oldest = Math.min(...validTimestamps);
    waitSeconds = Math.max(1, Math.ceil((oldest + GEMINI_LIMITS.WINDOW_MS - now) / 1000));
    reason = 'RPM_LIMIT_REACHED';
  } else if (rpdRemaining <= 0) {
    available = false;
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    waitSeconds = Math.max(1, Math.ceil((tomorrow.getTime() - now) / 1000));
    reason = 'RPD_LIMIT_REACHED';
  }

  return {
    available,
    rpmUsed,
    rpmRemaining,
    rpmLimit: GEMINI_LIMITS.RPM,
    dailyCount,
    rpdRemaining,
    rpdLimit: GEMINI_LIMITS.RPD,
    isCoolingDown,
    cooldownSecondsLeft,
    waitSeconds,
    reason,
    lastError: data.lastError,
  };
}

export function recordApiSuccess() {
  const data = getStoredRateData();
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);

  const validTimestamps = (data.timestamps || []).filter((ts) => now - ts < GEMINI_LIMITS.WINDOW_MS);
  validTimestamps.push(now);

  let dailyCount = data.dailyDate === today ? (data.dailyCount || 0) : 0;
  dailyCount += 1;

  data.timestamps = validTimestamps;
  data.dailyCount = dailyCount;
  data.dailyDate = today;
  data.lastError = null;

  saveStoredRateData(data);
  notifyRateStatusChange();
}

export function recordApiRateLimit(errorMsg = '') {
  const data = getStoredRateData();
  const now = Date.now();

  let waitMs = GEMINI_LIMITS.DEFAULT_COOLDOWN_MS;
  const matchSec = errorMsg.match(/(\d+)\s*(?:seconds?|s\b)/i);
  if (matchSec) {
    const parsedSec = parseInt(matchSec[1], 10);
    if (parsedSec > 0 && parsedSec <= 3600) {
      waitMs = parsedSec * 1000;
    }
  }

  data.cooldownUntil = now + waitMs;
  data.lastError = errorMsg;
  saveStoredRateData(data);
  notifyRateStatusChange();
}

export function clearRateLimitCooldown() {
  const data = getStoredRateData();
  data.cooldownUntil = 0;
  data.lastError = null;
  saveStoredRateData(data);
  notifyRateStatusChange();
}

function notifyRateStatusChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sb-gemini-ratelimit-changed', { detail: getRateLimitStatus() }));
  }
}

export function getGeminiApiKey() {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE) || import.meta.env.VITE_GEMINI_API_KEY || '';
  } catch {
    return import.meta.env.VITE_GEMINI_API_KEY || '';
  }
}

export function saveGeminiApiKey(key) {
  try {
    if (key) {
      localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
    } else {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    /* storage unavailable */
  }
}

export function isSpeechRecognitionSupported() {
  return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Creates a browser speech recognition session.
 * Handles continuous dictation, interim previews, and language options.
 */
export function createSpeechRecognizer({ lang = 'en-IN', onInterim, onFinal, onError, onStateChange }) {
  const SpeechRecognition = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  if (!SpeechRecognition) return null;

  const recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = lang;

  let isListening = false;
  let shouldKeepListening = false;
  let restartTimer = null;
  let finalAccumulated = '';

  recognition.onstart = () => {
    isListening = true;
    onStateChange?.(true);
  };

  recognition.onend = () => {
    isListening = false;
    if (shouldKeepListening) {
      clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        if (!shouldKeepListening) return;
        try {
          recognition.start();
        } catch (err) {
          console.warn('Auto-restart recognition failed:', err);
          shouldKeepListening = false;
          onStateChange?.(false);
        }
      }, 180);
      return;
    }
    onStateChange?.(false);
  };

  recognition.onerror = (event) => {
    console.warn('Speech recognition error:', event.error);
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed' || event.error === 'audio-capture') {
      shouldKeepListening = false;
      onError?.(event.error);
      onStateChange?.(false);
    } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
      // Non-fatal error: notify gently but allow onend auto-restart if still active
      onError?.(event.error);
    }
  };

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        const cleanedChunk = cleanHinglishTranscript(transcript.trim());
        finalAccumulated += (finalAccumulated ? ' ' : '') + cleanedChunk;
        onFinal?.(finalAccumulated, cleanedChunk);
      } else {
        interim += transcript;
      }
    }
    onInterim?.(interim ? cleanHinglishTranscript(interim) : '');
  };

  return {
    start: () => {
      try {
        clearTimeout(restartTimer);
        shouldKeepListening = true;
        finalAccumulated = '';
        recognition.start();
      } catch (err) {
        console.warn('Could not start recognition:', err);
      }
    },
    stop: () => {
      shouldKeepListening = false;
      clearTimeout(restartTimer);
      try {
        recognition.stop();
      } catch (err) {
        console.warn('Could not stop recognition:', err);
      }
      onStateChange?.(false);
    },
    setLang: (newLang) => {
      recognition.lang = newLang;
    },
    getIsListening: () => isListening,
    getAccumulated: () => finalAccumulated,
    setAccumulated: (text) => {
      finalAccumulated = text;
    },
  };
}

/**
 * Fallback MediaRecorder for devices or browsers needing raw audio capture.
 */
export async function startAudioRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mediaRecorder = new MediaRecorder(stream);
  const chunks = [];

  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  mediaRecorder.start(250);

  return {
    stop: () =>
      new Promise((resolve) => {
        mediaRecorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
          resolve(blob);
        };
        mediaRecorder.stop();
      }),
  };
}

async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = reader.result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Fixes common Indian-English Web Speech API phonetic misrecognitions for
 * Hinglish / Urdu / Hindi greetings and familial words.
 */
export function cleanHinglishTranscript(text) {
  if (!text) return '';
  let out = String(text);
  const replacements = [
    [/\b(?:is\s+malam\s+ko|is\s+salam\s+ko|aslam\s+o?\s*alaikum|asalam\s+o?\s*alaikum|assalam\s+o?\s*alaikum|assalam\s+walekum|asalam\s+walekum|salam\s+walekum|salam\s+alaikum|assalamualaikum|asalaam\s+alaikum|a\s+salam\s+walekum|islam\s+alekum|islam\s+walekum)\b/gi, 'Assalamu Alaikum'],
    [/\b(?:walekum\s+assalam|walaikum\s+assalam|valekum\s+assalam|walekum\s+salam|walaikum\s+salam|wa\s+alaikum\s+assalam)\b/gi, 'Wa Alaikum Assalam'],
    [/\b(?:in\s+sha\s+allah|inshallah|insha\s+allah)\b/gi, 'Inshallah'],
    [/\b(?:ma\s+sha\s+allah|mashallah|masha\s+allah)\b/gi, 'Mashallah'],
    [/\b(?:al\s*hamdulillah|alhumdulillah|alhamdu\s*lillah)\b/gi, 'Alhamdulillah'],
    [/\b(?:jazak\s*allah|jazakallah)\b/gi, 'JazakAllah'],
    [/\b(?:khuda\s+hafiz|khudahafiz)\b/gi, 'Khuda Hafiz'],
    [/\b(?:allah\s+hafiz|allahhafiz)\b/gi, 'Allah Hafiz'],
    [/\b(?:ammy|ammi\s+jaan|ami\s+jaan)\b/gi, (m) => (m.toLowerCase().includes('jaan') ? 'Ammi Jaan' : 'Ammi')],
    [/\b(?:abbu\s+jaan|abu\s+jaan)\b/gi, 'Abbu Jaan'],
    [/\b(?:shukria|shukriya)\b/gi, 'Shukriya'],
  ];
  for (const [pattern, rep] of replacements) {
    out = out.replace(pattern, rep);
  }
  return out;
}

/**
 * Intelligent local formatter fallback when no Gemini API key is configured.
 * Cleans speech fillers, fixes phonetic Hinglish greetings, groups into paragraphs, and adds greeting/signoff.
 */
export function formatLetterLocally(rawText, { recipient = '', tone = 'heartfelt', languageStyle = 'hinglish' } = {}) {
  let cleaned = cleanHinglishTranscript(rawText)
    .replace(/\b(um+|uh+|umm+|err+|you know|like honestly|basically|matlab ki|matlab|so yeah)\b/gi, '')
    .replace(/\bi\b/g, 'I')
    .replace(/\bim\b/gi, "I'm")
    .replace(/\bive\b/gi, "I've")
    .replace(/\bid\b/gi, "I'd")
    .replace(/\bdont\b/gi, "don't")
    .replace(/\bcant\b/gi, "can't")
    .replace(/\bwont\b/gi, "won't")
    .replace(/\bu\b/gi, 'you')
    .replace(/\bur\b/gi, 'your')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned) return null;

  // Split into sentences
  const sentenceRegex = /([.?!]+|\n+)\s*/g;
  let rawSentences = cleaned.split(sentenceRegex).filter((s) => s.trim().length > 0 && !/^[.?!]+$/.test(s));
  if (rawSentences.length === 0) rawSentences = [cleaned];

  // Capitalize each sentence
  const formattedSentences = rawSentences.map((s) => {
    const t = s.trim();
    return t.charAt(0).toUpperCase() + t.slice(1);
  });

  // Group into paragraphs (2-3 sentences per paragraph)
  const paragraphs = [];
  let currentPara = [];
  for (let i = 0; i < formattedSentences.length; i++) {
    currentPara.push(formattedSentences[i]);
    if (currentPara.length >= 2 || i === formattedSentences.length - 1) {
      paragraphs.push(currentPara.join('. ').replace(/\.\./g, '.') + '.');
      currentPara = [];
    }
  }

  const rec = recipient ? recipient.trim() : '';
  let greeting = rec ? `Dear ${rec},` : 'To someone special,';
  if (languageStyle === 'hinglish' && rec) {
    greeting = `Dearest ${rec},`;
  }

  let signoff = 'With all my heart,';
  if (tone === 'poetic') signoff = 'Forever in the quiet echoes of time,';
  else if (tone === 'casual') signoff = 'Always here for you,';
  else if (languageStyle === 'hinglish') signoff = 'Tere sath hamesha, with all my love,';

  return {
    greeting,
    body: paragraphs.length ? paragraphs : [cleaned],
    signoff,
    fullText: `${greeting}\n\n${paragraphs.join('\n\n')}\n\n${signoff}`,
    source: 'local',
  };
}

/**
 * Core AI transformation: Rewrites unstructured / Hinglish voice notes into beautifully structured letters.
 */
export async function rewriteLetterWithAI({
  rawText = '',
  audioBlob = null,
  recipient = '',
  tone = 'heartfelt', // 'heartfelt' | 'poetic' | 'nostalgic' | 'casual' | 'short'
  languageStyle = 'hinglish', // 'hinglish' | 'english' | 'hindi'
  apiKey = '',
  forceLocal = false,
}) {
  const key = apiKey || getGeminiApiKey();

  // If forceLocal or no Gemini API key provided, fall back to smart local formatter
  if (forceLocal || !key) {
    if (audioBlob && !rawText) {
      throw new Error('A Gemini API key is required to transcribe raw audio recordings. Please connect your free Gemini API key.');
    }
    const local = formatLetterLocally(rawText, { recipient, tone, languageStyle });
    if (!local) throw new Error('No spoken content detected to format.');
    if (!key) {
      local.needsApiKey = true;
      local.errorNotice = 'No Gemini API key connected yet — formatted paragraphs locally. Connect a free Gemini key to rewrite & elevate the prose with AI.';
    }
    return local;
  }

  // Check rate limit before hitting network
  const rateStatus = getRateLimitStatus();
  if (!rateStatus.available) {
    if (rawText) {
      console.warn(`Gemini API rate limited (${rateStatus.reason}). Waiting ${rateStatus.waitSeconds}s. Falling back to local parser.`);
      const local = formatLetterLocally(rawText, { recipient, tone, languageStyle });
      if (local) {
        local.rateLimited = true;
        local.waitSeconds = rateStatus.waitSeconds;
        local.source = 'local-fallback';
        local.errorNotice = `Gemini rate limit reached (available in ${rateStatus.waitSeconds}s). We used the smart local formatter so you're never blocked!`;
        return local;
      }
    }
    throw new Error(`Gemini API limit reached (${rateStatus.reason}). Available again in ${rateStatus.waitSeconds} seconds.`);
  }

  const systemInstructions = `
You are a deeply empathetic, poetically eloquent author and memoir ghostwriter.
The user is speaking an unstructured voice note into a microphone, often in a mix of Hindi, Urdu, and English (**Hinglish**) or conversational stream-of-consciousness (e.g. "bhai tu bohot yaad aata hai yaar... remember college tapri chai...", or a letter to their mother starting with "Assalamu Alaikum Ammi...").

CRITICAL REWRITING RULE:
- NEVER just copy-paste, split, or lightly punctuate the user's raw transcript! You MUST genuinely rewrite, rephrase, and elevate their rough spoken thoughts into cohesive, deeply moving, literary-quality prose that matches the requested Tone (${tone}).
- Fix any Speech-to-Text phonetic mishearings using context and the attached audio (if provided). For example, if STT wrote "Is Malam Ko" or "Aslam Walekum", recognize it as "Assalamu Alaikum"; fix "ami" -> "Ammi", "abbu" -> "Abbu", etc.
- Preserve their genuine personal memories, specific details, and emotional intent, while transforming the phrasing so it reads like a heartfelt, beautifully crafted letter.

LANGUAGE & HINGLISH GUIDANCE:
- When languageStyle is 'hinglish': Preserve the warmth and cultural soul of Hinglish/Urdu! Keep heartfelt words (such as 'Assalamu Alaikum', 'Ammi', 'Abbu', 'bhai', 'yaar', 'yaadein', 'dost', 'hamesha', 'dil se', 'shukriya', 'dua', 'apna khayal rakhna') in natural Roman script, gracefully woven into eloquent English prose.
- When languageStyle is 'english': Translate all Hindi/Urdu sentiments into evocative, warm English while keeping cultural greetings (like 'Assalamu Alaikum' or 'Ammi') intact if spoken.
- When languageStyle is 'hindi': Write in emotional conversational Hinglish/Hindi.

STRUCTURE:
- greeting: A warm opening addressed to "${recipient || 'them'}" (if the speaker started with a greeting like "Assalamu Alaikum" or "Assalamu Alaikum Ammi", weave it naturally into the greeting, e.g. "Assalamu Alaikum Ammi," or "Dearest ${recipient || 'Ammi'},").
- body: An array of 2 to 4 well-developed, flowing paragraphs (each paragraph 2–4 rich sentences, NOT one-sentence fragments).
- signoff: A poignant closing line (e.g. "With all my love and duas,", "Always yours,", "Hamesha aapka,").

TONE GUIDANCE:
- 'heartfelt': Warm, deeply sincere, emotional, and tender.
- 'poetic': Lyrical, evocative, atmospheric, gentle.
- 'nostalgic': Reminiscent of cherished memories, bittersweet, fond.
- 'casual': Relaxed, affectionate, intimate, conversational.
- 'short': Concise (1–2 tight, impactful paragraphs).

OUTPUT FORMAT:
Respond with ONLY a raw JSON object (no markdown code blocks, no backticks, no extra text) with these exact keys:
{
  "greeting": "...",
  "body": ["paragraph 1", "paragraph 2", "paragraph 3"],
  "signoff": "...",
  "fullText": "..."
}
`;

  // Build request body for Gemini API
  const parts = [];

  if (audioBlob) {
    const base64Audio = await blobToBase64(audioBlob);
    parts.push({
      inlineData: {
        mimeType: audioBlob.type || 'audio/webm',
        data: base64Audio,
      },
    });
  }

  const promptText = `
Tone: ${tone}
Language Style: ${languageStyle}
Recipient: ${recipient || 'Unspecified'}
Spoken Voice Note / Transcript:
"""
${rawText || '(Spoken voice note is attached in the audio)'}
"""

Please rewrite and structure this into a beautiful letter in JSON format.
`;

  parts.push({ text: promptText });

  const models = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-2.5-flash'];
  let response = null;

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        systemInstruction: { parts: [{ text: systemInstructions }] },
        generationConfig: {
          temperature: 0.75,
          topP: 0.95,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (response.ok || response.status !== 404) break;
  }

  if (!response.ok) {
    const errText = await response.text();
    let msg = `Gemini API error (${response.status})`;
    try {
      const errJson = JSON.parse(errText);
      if (errJson.error?.message) msg = errJson.error.message;
    } catch {
      /* ignore */
    }

    const isRateLimit = response.status === 429 || /quota|exhausted|rate\s*limit|too\s*many/i.test(msg);
    if (isRateLimit) {
      recordApiRateLimit(msg);
    }

    // If Gemini fails, fallback to smart local parser
    if (rawText) {
      console.warn('Gemini request failed, falling back to local formatter:', msg);
      const local = formatLetterLocally(rawText, { recipient, tone, languageStyle });
      if (local) {
        local.rateLimited = isRateLimit;
        local.source = isRateLimit ? 'local-fallback' : 'local';
        local.errorNotice = isRateLimit
          ? `Gemini 15 RPM rate limit reached. Formatted cleanly with smart local parser so your letter is ready immediately!`
          : `Gemini notice: ${msg}. Formatted with smart local parser.`;
        return local;
      }
    }
    throw new Error(msg);
  }

  // Record successful API request for rolling rate window
  recordApiSuccess();

  const data = await response.json();
  const textOutput = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!textOutput) {
    throw new Error('No output returned from AI model.');
  }

  try {
    // Clean any accidental markdown fence if present
    const cleanJson = textOutput.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleanJson);
    const bodyArray = Array.isArray(parsed.body)
      ? parsed.body
      : typeof parsed.body === 'string'
      ? parsed.body.split(/\n\s*\n/)
      : [String(parsed.body || '')];

    const greeting = parsed.greeting || (recipient ? `Dear ${recipient},` : 'Hello,');
    const signoff = parsed.signoff || 'With love,';
    const fullText = parsed.fullText || `${greeting}\n\n${bodyArray.join('\n\n')}\n\n${signoff}`;

    return {
      greeting,
      body: bodyArray,
      signoff,
      fullText,
      source: 'gemini',
    };
  } catch (parseErr) {
    console.error('Failed to parse AI JSON:', parseErr, textOutput);
    // Fallback: return raw text split into paragraphs
    return {
      greeting: recipient ? `Dear ${recipient},` : '',
      body: textOutput.split(/\n\s*\n/).filter(Boolean),
      signoff: 'With love,',
      fullText: textOutput,
      source: 'gemini-raw',
    };
  }
}

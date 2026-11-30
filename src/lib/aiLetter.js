// Speech-to-Text (STT) and AI-powered Letter Structuring Engine
// Supports real-time speech transcription, Hinglish voice processing, and Gemini AI rewriting.

const GEMINI_KEY_STORAGE = 'sb_gemini_api_key';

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
  let finalAccumulated = '';

  recognition.onstart = () => {
    isListening = true;
    onStateChange?.(true);
  };

  recognition.onend = () => {
    isListening = false;
    onStateChange?.(false);
  };

  recognition.onerror = (event) => {
    console.warn('Speech recognition error:', event.error);
    onError?.(event.error);
  };

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalAccumulated += (finalAccumulated ? ' ' : '') + transcript.trim();
        onFinal?.(finalAccumulated);
      } else {
        interim += transcript;
      }
    }
    if (interim) {
      onInterim?.(interim);
    }
  };

  return {
    start: () => {
      try {
        finalAccumulated = '';
        recognition.start();
      } catch (err) {
        console.warn('Could not start recognition:', err);
      }
    },
    stop: () => {
      try {
        recognition.stop();
      } catch (err) {
        console.warn('Could not stop recognition:', err);
      }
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
 * Intelligent local formatter fallback when no Gemini API key is configured.
 * Cleans speech fillers, detects sentences, groups into paragraphs, and adds greeting/signoff.
 */
export function formatLetterLocally(rawText, { recipient = '', tone = 'heartfelt', languageStyle = 'hinglish' } = {}) {
  let cleaned = rawText
    .replace(/\b(um+|uh+|umm+|err+|you know|like honestly|basically|matlab ki|matlab|so yeah)\b/gi, '')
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
}) {
  const key = apiKey || getGeminiApiKey();

  // If no Gemini API key provided, fall back to smart local formatter
  if (!key) {
    if (audioBlob && !rawText) {
      throw new Error('An API key is required to transcribe raw audio recordings. Please enter a Gemini API key or use browser voice dictation.');
    }
    const local = formatLetterLocally(rawText, { recipient, tone, languageStyle });
    if (!local) throw new Error('No spoken content detected to format.');
    return local;
  }

  const systemInstructions = `
You are a deeply empathetic, poetically eloquent author and memoir ghostwriter.
The user is speaking an unstructured voice note into a microphone, often in a mix of Hindi and English (**Hinglish**) or conversational stream-of-consciousness (e.g. "bhai tu bohot yaad aata hai yaar... remember college tapri chai... thank you so much for being with me in tough times").

YOUR GOAL:
Transform their spoken thoughts into an authentic, deeply moving, beautifully written letter that preserves their true sentiment, inside jokes, memories, and voice.

KEY INSTRUCTIONS:
1. Emotion & Intimacy: Elevate fragmented thoughts into coherent, touching prose. Never make it sound like a generic corporate AI letter; it must sound human, vulnerable, and personal.
2. Hinglish Tone:
   - When languageStyle is 'hinglish': Preserve the warmth and emotional cadence of Hinglish! Keep heartfelt Hindi words (such as 'bhai', 'yaar', 'yaadein', 'dost', 'hamesha', 'dil se', 'shukriya', 'masti', 'apna khayal rakhna') in natural Latin/English script, gracefully woven into evocative English prose. Do not sanitize or stiffen the colloquial warmth.
   - When languageStyle is 'english': Translate all Hindi sentiments into evocative, warm English while preserving the exact emotional weight.
   - When languageStyle is 'hindi': Write in emotional Hindi (using conversational Roman Hinglish or Devanagari based on the tone).
3. Structure:
   - greeting: A warm opening addressed to "${recipient || 'them'}" (e.g. "Dearest ${recipient || 'friend'},", "To my dearest ${recipient || 'bhai'},").
   - body: An array of 2 to 4 well-developed paragraphs. Leave a blank line feel between thoughts. Ensure smooth narrative progression:
     * Paragraph 1: Nostalgic opening / emotional acknowledgment.
     * Paragraph 2: Shared memories, gratitude, or specific moments mentioned.
     * Paragraph 3: Looking forward, blessings, reassurance of love/friendship.
   - signoff: A poignant closing line (e.g. "With all my love,", "Always in your corner,", "Tere sath hamesha,").
4. Tone Guidance:
   - 'heartfelt': Warm, authentic, deeply sincere.
   - 'poetic': Lyrical, evocative, atmospheric, gentle.
   - 'nostalgic': Reminiscent of the past, bittersweet, fond.
   - 'casual': Relaxed, affectionate, like a late-night letter between best friends.
   - 'short': Concise (1-2 tight, impactful paragraphs), great for concise notes.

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

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${key}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      systemInstruction: { parts: [{ text: systemInstructions }] },
      generationConfig: {
        temperature: 0.7,
        topP: 0.95,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    let msg = `Gemini API error (${response.status})`;
    try {
      const errJson = JSON.parse(errText);
      if (errJson.error?.message) msg = errJson.error.message;
    } catch {
      /* ignore */
    }
    // If Gemini fails, fallback to smart local parser
    if (rawText) {
      console.warn('Gemini request failed, falling back to local formatter:', msg);
      const local = formatLetterLocally(rawText, { recipient, tone, languageStyle });
      if (local) {
        local.errorNotice = `Gemini API notice: ${msg}. Formatted with smart local parser.`;
        return local;
      }
    }
    throw new Error(msg);
  }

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

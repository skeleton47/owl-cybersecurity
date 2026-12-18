/**
 * OWL Real Voice Intelligence Edge Function (Egyptian Arabic ASR + Fraud Analysis).
 *
 * Model: `gemini-3.5-flash-lite` via Gemini Interactions API (`v1beta/interactions`)
 *   with `thinking_level: 'minimal'` for fast low-latency Arabic ASR + fraud scoring.
 * Privacy: `store: false` — raw audio is processed in-memory only and NEVER written
 * to disk or storage buckets. `auto_deleted_at` is recorded on `public.audio_analysis`.
 *
 * Security:
 * - Requires authenticated Supabase JWT (verified via auth.getUser()).
 * - Strict 12 MB file cap + MIME allowlist + magic-byte signature inspection.
 * - Fails closed (`503`) if `GEMINI_API_KEY` secret is not configured (never fakes transcripts!).
 * - Persists transcript & structured verdict to PostgreSQL under caller JWT (RLS enforced).
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildCorsHeaders } from '../_shared/cors.ts';

const MODEL_ID = 'gemini-3.5-flash-lite';
const MAX_AUDIO_BYTES = 12 * 1024 * 1024; // 12 MB -> ~16 MB base64 (under Gemini 20 MB inline limit)

const ALLOWED_MIME_MAP: Record<string, string> = {
  'audio/mpeg': 'audio/mp3',
  'audio/mp3': 'audio/mp3',
  'audio/wav': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/mp4': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/ogg': 'audio/ogg',
  'audio/opus': 'audio/ogg',
  'audio/webm': 'audio/webm',
  'audio/aac': 'audio/aac',
  'audio/flac': 'audio/flac',
};

function detectAudioMimeByMagicBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  const b0 = bytes[0], b1 = bytes[1], b2 = bytes[2], b3 = bytes[3];
  // ID3 tag (MP3)
  if (b0 === 0x49 && b1 === 0x44 && b2 === 0x33) return 'audio/mp3';
  // MPEG frame sync (MP3 / AAC ADTS)
  if (b0 === 0xff && (b1 & 0xe0) === 0xe0) {
    return (b1 & 0xf6) === 0xf0 ? 'audio/aac' : 'audio/mp3';
  }
  // RIFF....WAVE
  if (b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) {
    return 'audio/wav';
  }
  // OggS
  if (b0 === 0x4f && b1 === 0x67 && b2 === 0x67 && b3 === 0x53) return 'audio/ogg';
  // fLaC
  if (b0 === 0x66 && b1 === 0x4c && b2 === 0x61 && b3 === 0x43) return 'audio/flac';
  // ISO BMFF (M4A / MP4): `ftyp` at offset 4
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return 'audio/mp4';
  // EBML (WebM / Matroska)
  if (b0 === 0x1a && b1 === 0x45 && b2 === 0xdf && b3 === 0xa3) return 'audio/webm';
  return null;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

interface VoiceVerdict {
  transcript: string;
  suspicious_phrases: string[];
  risk_level: 'safe' | 'warn' | 'high';
  risk_score: number;
  badge_text: string;
  indicators: Array<{ label: string; value: string; tone: 'primary' | 'secondary' | 'tertiary-container' }>;
  deepfake_score: number;
  deepfake_confidence: string;
  deepfake_note: string;
  limits: string[];
  conclusion: string;
}

const RESPONSE_SCHEMA = {
  type: 'object',
  required: [
    'transcript',
    'suspicious_phrases',
    'risk_level',
    'risk_score',
    'badge_text',
    'indicators',
    'deepfake_score',
    'deepfake_confidence',
    'deepfake_note',
    'limits',
    'conclusion',
  ],
  properties: {
    transcript: { type: 'string' },
    suspicious_phrases: { type: 'array', items: { type: 'string' } },
    risk_level: { type: 'string', enum: ['safe', 'warn', 'high'] },
    risk_score: { type: 'integer' },
    badge_text: { type: 'string' },
    indicators: {
      type: 'array',
      items: {
        type: 'object',
        required: ['label', 'value', 'tone'],
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
          tone: { type: 'string', enum: ['primary', 'secondary', 'tertiary-container'] },
        },
      },
    },
    deepfake_score: { type: 'integer' },
    deepfake_confidence: { type: 'string' },
    deepfake_note: { type: 'string' },
    limits: { type: 'array', items: { type: 'string' } },
    conclusion: { type: 'string' },
  },
};

function extractInteractionText(payload: Record<string, unknown>): string {
  if (typeof payload?.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }
  const steps = Array.isArray(payload?.steps) ? payload.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as Record<string, unknown>;
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const texts = step.content
        .filter((c) => (c as Record<string, unknown>)?.type === 'text' && typeof (c as Record<string, unknown>)?.text === 'string')
        .map((c) => String((c as Record<string, unknown>).text));
      if (texts.length) return texts.join('').trim();
    }
  }
  const outputs = Array.isArray(payload?.outputs) ? payload.outputs : [];
  for (let i = outputs.length - 1; i >= 0; i--) {
    const o = outputs[i] as Record<string, unknown>;
    if (typeof o?.text === 'string' && o.text.trim()) return o.text.trim();
  }
  return '';
}

Deno.serve(async (req: Request) => {
  const cors = buildCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('Authorization') || '';
  if (!supabaseUrl || !anonKey || !authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'لازم تسجل دخولك الأول.' }), {
      status: 401,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) {
    return new Response(JSON.stringify({ error: 'انتهت جلسة تسجيل الدخول. سجل دخولك تاني.' }), {
      status: 401,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiKey) {
    return new Response(JSON.stringify({
      error: 'محرك التفريغ الصوتي الحقيقي (Gemini API) لسه مش متوصل بمفتاح API على السيرفر. ضيف GEMINI_API_KEY في Supabase Secrets عشان يشتغل فعلياً.',
      unconfigured: true,
    }), {
      status: 503,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  let file: File | null = null;
  let saveToHistory = true;
  try {
    const form = await req.formData();
    const candidate = form.get('audio');
    if (candidate instanceof File) file = candidate;
    saveToHistory = String(form.get('saveToHistory') ?? 'true') !== 'false';
  } catch {
    return new Response(JSON.stringify({ error: 'صيغة رفع الملف غير صالحة.' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  if (!file) {
    return new Response(JSON.stringify({ error: 'اختار ملف صوتي الأول قبل ما تدوس تحليل.' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  if (file.size === 0 || file.size > MAX_AUDIO_BYTES) {
    return new Response(JSON.stringify({ error: 'حجم التسجيل لازم يكون بين 1 بايت و 12MB.' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const magicMime = detectAudioMimeByMagicBytes(bytes);
  const declaredMime = ALLOWED_MIME_MAP[(file.type || '').toLowerCase()] || null;
  const effectiveMime = magicMime || declaredMime;

  if (!effectiveMime || (!magicMime && !declaredMime)) {
    return new Response(JSON.stringify({ error: 'الملف المرفوع مش تسجيل صوتي مدعوم (MP3, WAV, M4A, OGG, WebM, AAC, FLAC).' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  if (magicMime === null) {
    return new Response(JSON.stringify({ error: 'فحص توقيع الملف (Magic Bytes) أثبت إنه مش ملف صوتي سليم.' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const safeFilename = String(file.name || 'recording').replace(/[^\w\u0600-\u06FF.\- ]+/g, '_').slice(0, 120);

  const prompt = [
    'أنت محلل أمن سيبراني مصري داخل منصة OWL (بومه) لكشف الاحتيال الصوتي والهندسة الاجتماعية.',
    'مهمتك:',
    '1. فرّغ الكلام اللي في التسجيل الصوتي حرفياً بدقة (بالعامية المصرية لو الكلام مصري، أو باللغة الأصلية للتسجيل). لو التسجيل صامت أو غير مفهوم، اكتب ذلك بوضوح.',
    '2. استخرج أي عبارات مشبوهة حرفياً داخل suspicious_phrases (مثل طلب OTP أو تحويل فودافون كاش أو انستاباي أو تهديد بإيقاف الحساب أو استعجال).',
    '3. قيّم مستوى الاحتيال (risk_level: safe/warn/high، risk_score من 5 إلى 98).',
    '4. اكتب 4 مؤشرات دقيقة في indicators بالعامية المصرية المهنية (طلبات تحويل أموال/أكواد، علامات الاستعجال والضغط، مؤشرات انتحال الشخصية، تقييم المحتوى الكلامي).',
    '5. بخصوص التزييف الصوتي (Deepfake): كن أميناً تماماً ولا تدّعي دقة مطلقة؛ وضّح إن الفحص الصوتي عبر نموذج لغوي لا يُغني عن كاشف صوتي جنائي متخصص، خاصة مع ملفات واتساب المضغوطة. ضع deepfake_score كنسبة تقديرية حذرة من 0 إلى 100 (استخدم 15–45 مع "غير حاسم" لو الصوت مضغوط أو عادي).',
    '6. اكتب conclusion بنصيحة عملية قصيرة بالعامية المصرية.',
  ].join('\n');

  let parsed: VoiceVerdict;
  try {
    const aiRes = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'x-goog-api-key': geminiKey,
        'Content-Type': 'application/json',
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify({
        model: MODEL_ID,
        store: false,
        generation_config: {
          thinking_level: 'minimal',
        },
        input: [
          { type: 'text', text: prompt },
          {
            type: 'audio',
            data: uint8ToBase64(bytes),
            mime_type: effectiveMime,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_SCHEMA,
        },
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!aiRes.ok) {
      const errStatus = aiRes.status;
      console.error('[analyze-voice] Gemini API error status:', errStatus);
      return new Response(JSON.stringify({
        error: errStatus === 429
          ? 'تم الوصول للحد المؤقت لاستخدام Gemini API. استنى دقيقة وحاول تاني.'
          : 'تعذر تحليل التسجيل الصوتي عبر محرك الذكاء الاصطناعي حالياً.',
      }), {
        status: errStatus === 429 ? 429 : 502,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    const aiJson = await aiRes.json() as Record<string, unknown>;
    const rawText = extractInteractionText(aiJson);
    if (!rawText) throw new Error('Empty model response');
    parsed = JSON.parse(rawText) as VoiceVerdict;
  } catch (err) {
    console.error('[analyze-voice] inference error:', (err as Error)?.name || 'UnknownError');
    return new Response(JSON.stringify({ error: 'حصل خطأ أثناء تفريغ وتحليل التسجيل الصوتي. جرّب ملف أقصر أو أوضح.' }), {
      status: 502,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const level = ['safe', 'warn', 'high'].includes(parsed.risk_level) ? parsed.risk_level : 'warn';
  const score = Math.max(5, Math.min(98, Math.round(Number(parsed.risk_score || 50))));
  const deepfakeNum = Math.max(0, Math.min(100, Math.round(Number(parsed.deepfake_score || 30))));
  const indicators = Array.isArray(parsed.indicators) ? parsed.indicators.slice(0, 6) : [];
  const limits = Array.isArray(parsed.limits) ? parsed.limits.slice(0, 5) : [
    `الفحص تم عبر نموذج متعدد الوسائط (${MODEL_ID}) وليس بديلاً عن تحليل جنائي صوتي متخصص للـ Deepfake.`,
  ];
  const suspiciousPhrases = Array.isArray(parsed.suspicious_phrases) ? parsed.suspicious_phrases.slice(0, 12) : [];

  const result = {
    filename: safeFilename,
    meta: `${(file.size / 1024).toFixed(1)} KB • ${effectiveMime} • تحليل خادم فعلي (${MODEL_ID})`,
    level,
    score,
    badgeText: String(parsed.badge_text || 'تم التحليل الصوتي').slice(0, 60),
    transcript: String(parsed.transcript || '').slice(0, 18000),
    suspiciousPhrases,
    indicators: indicators.map((i) => ({
      label: String(i.label || '').slice(0, 80),
      value: String(i.value || '').slice(0, 200),
      tone: ['primary', 'secondary', 'tertiary-container'].includes(i.tone) ? i.tone : 'primary',
    })),
    deepfakeScore: `${deepfakeNum}% — ${String(parsed.deepfake_confidence || 'تقدير غير حاسم').slice(0, 60)}`,
    deepfakeNote: String(parsed.deepfake_note || '').slice(0, 800),
    limits: limits.map((l) => String(l).slice(0, 400)),
    conclusion: String(parsed.conclusion || '').slice(0, 600),
    engine: MODEL_ID,
  };

  let scanId: string | null = null;
  if (saveToHistory) {
    const { data: membership } = await userClient
      .from('organization_members')
      .select('organization_id')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .limit(1)
      .maybeSingle();

    const { data: scanRow } = await userClient
      .from('scan_history')
      .insert({
        user_id: user.id,
        organization_id: membership?.organization_id || null,
        scan_type: 'audio',
        type_label: 'تسجيل صوتي',
        target_summary: safeFilename,
        snippet: result.transcript.slice(0, 2000),
        risk_level: level,
        risk_score: score,
        headline: result.conclusion,
        advice: result.conclusion,
        analysis_engine: MODEL_ID,
        is_demo_sample: false,
      })
      .select('id')
      .single();

    if (scanRow?.id) {
      scanId = scanRow.id;
      await userClient.from('audio_analysis').insert({
        scan_id: scanId,
        user_id: user.id,
        filename: safeFilename,
        mime_type: effectiveMime,
        file_size_bytes: file.size,
        duration_seconds: null,
        transcript: result.transcript,
        indicators: result.indicators,
        deepfake_score: deepfakeNum,
        deepfake_confidence: String(parsed.deepfake_confidence || '').slice(0, 100),
        deepfake_note: result.deepfakeNote,
        auto_deleted_at: new Date().toISOString(), // Audio processed strictly in memory and discarded immediately
      });
    }
  }

  return new Response(JSON.stringify({ ok: true, scanId, result }), {
    status: 200,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
});

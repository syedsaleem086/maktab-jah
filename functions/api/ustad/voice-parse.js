/**
 * POST /api/ustad/voice-parse
 * Zero-dependency deterministic Urdu / Roman-Urdu / English Voice-to-Sabaq NLP parser.
 * Wing-scoped active student fuzzy matcher extracting Para, Sabaq, Sabqi, Manzil, mistakes, grade, and Anjuman tags.
 */

import { ROLE_GROUPS, requireAuth } from '../../_lib/auth.js';
import { getWingScope } from '../../_lib/admin_helpers.js';
import {
  errorResponse,
  handleOptions,
  jsonResponse,
  readJsonBody,
  sanitizeText
} from '../../_lib/http.js';

const VOICE_ROLES = Array.from(new Set([...ROLE_GROUPS.USTAD, ...ROLE_GROUPS.ADMIN]));

const DIGIT_MAP = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9'
};

const WORD_NUMBER_REPLACEMENTS = [
  ['two and a half', '2.5'], ['two and half', '2.5'],
  ['one and a half', '1.5'], ['one and half', '1.5'],
  ['three and a half', '3.5'], ['three and half', '3.5'],
  ['ساڑھے تین', '3.5'], ['ساڑھے دو', '2.5'], ['ڈھائی', '2.5'], ['ڈیڑھ', '1.5'], ['آدھا', '0.5'],
  ['saadhe teen', '3.5'], ['dhai', '2.5'], ['dedh', '1.5'], ['aadha', '0.5'],
  ['صفر', '0'], ['انتیس', '29'], ['تیس', '30'], ['اٹھائیس', '28'], ['ستائیس', '27'],
  ['چھبیس', '26'], ['پچیس', '25'], ['چوبیس', '24'], ['تیئیس', '23'], ['بائیس', '22'],
  ['اکیس', '21'], ['بیس', '20'], ['انیس', '19'], ['اٹھارہ', '18'], ['سترہ', '17'],
  ['سولہ', '16'], ['پندرہ', '15'], ['چودہ', '14'], ['تیرہ', '13'], ['بارہ', '12'],
  ['گیارہ', '11'], ['دس', '10'], ['نو', '9'], ['آٹھ', '8'], ['سات', '7'],
  ['چھ', '6'], ['پانچ', '5'], ['چار', '4'], ['تین', '3'], ['دو', '2'], ['ایک', '1'],
  ['twenty nine', '29'], ['twenty-nine', '29'], ['twenty eight', '28'], ['twenty-eight', '28'],
  ['twenty seven', '27'], ['twenty-seven', '27'], ['twenty six', '26'], ['twenty-six', '26'],
  ['twenty five', '25'], ['twenty-five', '25'], ['twenty four', '24'], ['twenty-four', '24'],
  ['twenty three', '23'], ['twenty-three', '23'], ['twenty two', '22'], ['twenty-two', '22'],
  ['twenty one', '21'], ['twenty-one', '21'],
  ['thirty', '30'], ['twenty', '20'], ['nineteen', '19'], ['eighteen', '18'],
  ['seventeen', '17'], ['sixteen', '16'], ['fifteen', '15'], ['fourteen', '14'],
  ['thirteen', '13'], ['twelve', '12'], ['eleven', '11'], ['ten', '10'],
  ['nine', '9'], ['eight', '8'], ['seven', '7'], ['six', '6'],
  ['five', '5'], ['four', '4'], ['three', '3'], ['two', '2'], ['one', '1'], ['zero', '0'],
  ['untees', '29'], ['tees', '30'], ['atthais', '28'], ['sattais', '27'],
  ['chhabbees', '26'], ['pachchees', '25'], ['chaubees', '24'], ['teyees', '23'],
  ['bayees', '22'], ['ikkees', '21'], ['bees', '20'], ['unnees', '19'],
  ['attharah', '18'], ['satrah', '17'], ['solah', '16'], ['pandrah', '15'],
  ['chaudah', '14'], ['terah', '13'], ['barah', '12'], ['gyarah', '11'],
  ['das', '10'], ['nau', '9'], ['aath', '8'], ['saat', '7'],
  ['chhe', '6'], ['paanch', '5'], ['chaar', '4'], ['teen', '3'], ['do', '2'], ['ek', '1']
];

const GENERIC_NAME_TOKENS = new Set([
  'muhammad', 'mohammad', 'mohammed', 'syed', 'sayyid', 'hafiz', 'qari', 'bin', 'abdul', 'abdur',
  'ahmad', 'ahmed', 'khan', 'shaikh', 'qasmi', 'nadwi',
  'محمد', 'سید', 'حافظ', 'قاری', 'بن', 'عبد', 'احمد', 'خان', 'شیخ', 'قاسمی', 'ندوی'
]);

function normalizeUrduChars(str) {
  return String(str || '')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[يیئۍ]/g, 'ی')
    .replace(/[كک]/g, 'ک')
    .replace(/[ةهہھ]/g, 'ہ')
    .replace(/[ؤو]/g, 'و');
}

function normalizeDigitsAndWords(raw) {
  let text = String(raw || '').replace(/[۰-۹٠-٩]/g, (ch) => DIGIT_MAP[ch] || ch);
  for (const [word, num] of WORD_NUMBER_REPLACEMENTS) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (/[^\x00-\x7F]/.test(word)) {
      const re = new RegExp(`(^|[\\s،,.:؛!?])${escaped}(?=$|[\\s،,.:؛!?])`, 'g');
      text = text.replace(re, `$1${num}`);
    } else {
      const re = new RegExp(`\\b${escaped}\\b`, 'gi');
      text = text.replace(re, num);
    }
  }
  return text;
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) dp[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function tokenizeLatin(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((t) => t.length >= 2);
}

function tokenizeUrdu(str) {
  return normalizeUrduChars(str).replace(/[^\u0600-\u06FF\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 2);
}

function hasFuzzyToken(targetToken, candidateTokens, maxDist) {
  for (const cand of candidateTokens) {
    if (Math.abs(cand.length - targetToken.length) <= maxDist && levenshtein(cand, targetToken) <= maxDist) {
      return true;
    }
  }
  return false;
}

function scoreTokenOverlap(studentTokens, transcriptTokens, minLen, primaryWeight, secondaryWeight, fuzzyFactor) {
  let score = 0;
  for (let i = 0; i < studentTokens.length; i++) {
    const token = studentTokens[i];
    if (token.length < minLen) continue;
    const isGeneric = GENERIC_NAME_TOKENS.has(token);
    const weight = isGeneric ? 18 : i === 0 ? primaryWeight : secondaryWeight;
    if (transcriptTokens.includes(token)) {
      score += weight;
      continue;
    }
    if (!isGeneric && token.length >= 3) {
      const maxDist = minLen === 3 && token.length >= 6 ? 2 : 1;
      if (hasFuzzyToken(token, transcriptTokens, maxDist)) {
        score += Math.round(weight * fuzzyFactor);
      }
    }
  }
  return score;
}

function matchStudent(transcript, students) {
  const lower = transcript.toLowerCase();
  const normUr = normalizeUrduChars(transcript);
  const latinTokens = tokenizeLatin(transcript);
  const urduTokens = tokenizeUrdu(transcript);

  let bestStudent = null;
  let bestScore = 0;

  for (const stu of students) {
    const enFull = String(stu.full_name_en || '').toLowerCase();
    const urFull = normalizeUrduChars(stu.full_name_ur || '');
    const gr = String(stu.gr_number || '').toLowerCase();

    let score = 0;
    if (gr && lower.includes(gr)) score += 110;
    if (enFull && lower.includes(enFull)) score += 100;
    if (urFull && normUr.includes(urFull)) score += 100;
    score += scoreTokenOverlap(tokenizeLatin(enFull), latinTokens, 3, 68, 42, 0.78);
    score += scoreTokenOverlap(tokenizeUrdu(urFull), urduTokens, 2, 70, 44, 0.8);

    if (score > bestScore) {
      bestScore = score;
      bestStudent = stu;
    }
  }

  return bestScore >= 45 ? { student: bestStudent, score: bestScore } : { student: null, score: 0 };
}

function clampInt(val, min, max) {
  const n = Math.trunc(Number(val));
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

function detectAnjuman(text) {
  const lower = text.toLowerCase();
  const ur = normalizeUrduChars(text);
  if (/\bnaat\b/i.test(lower) || ur.includes('نعت')) return { detected: true, category: 'naat' };
  if (/\b(taqreer|takreer|speech|bayan)\b/i.test(lower) || ur.includes('تقریر') || ur.includes('بیان')) return { detected: true, category: 'taqreer' };
  if (/\b(qiraat|qirat|tilawat)\b/i.test(lower) || ur.includes('قرات') || ur.includes('قراءت') || ur.includes('تلاوت')) return { detected: true, category: 'qiraat' };
  if (/\bhamd\b/i.test(lower) || ur.includes('حمد')) return { detected: true, category: 'hamd' };
  if (/\banjuman\b/i.test(lower) || ur.includes('انجمن')) return { detected: true, category: 'weekly_anjuman' };
  return { detected: false, category: null };
}

function detectGrade(text, mistakesCount) {
  const lower = text.toLowerCase();
  const ur = normalizeUrduChars(text);
  if (/\b(mumtaz|excellent|perfect|flawless|behtareen|shandar|mashallah|bohot acha|bahut acha)\b/i.test(lower) || ur.includes('ممتاز') || ur.includes('بہترین') || ur.includes('شاندار') || ur.includes('بہت عمدہ')) {
    return { grade: 5, label: 'Mumtaz', explicit: true };
  }
  if (/\b(jayyid\s+jiddan|jayyad\s+jiddan|very\s+good|umda|khoob|khub)\b/i.test(lower) || ur.includes('جید جدا') || ur.includes('عمدہ') || ur.includes('خوب')) {
    return { grade: 4, label: 'Jayyid Jiddan', explicit: true };
  }
  if (/\b(needs\s+review|dobara|duhra|kamzor|weak|repeat|mushkil|hard|kacha)\b/i.test(lower) || ur.includes('دوبارہ') || ur.includes('کمزور') || ur.includes('دہرا') || ur.includes('توجہ درکار') || ur.includes('کچا')) {
    return { grade: 2, label: 'Needs Review', explicit: true };
  }
  if (/\b(jayyid|jayyad|good|acha|accha|theek|thik|satisfactory)\b/i.test(lower) || ur.includes('جید') || ur.includes('اچھا') || ur.includes('ٹھیک')) {
    return { grade: 3, label: 'Jayyid', explicit: true };
  }
  if (mistakesCount !== null) {
    if (mistakesCount === 0) return { grade: 5, label: 'Mumtaz', explicit: false };
    if (mistakesCount <= 2) return { grade: 4, label: 'Jayyid Jiddan', explicit: false };
    if (mistakesCount === 3) return { grade: 3, label: 'Jayyid', explicit: false };
    return { grade: 2, label: 'Needs Review', explicit: false };
  }
  return { grade: 4, label: 'Jayyid Jiddan', explicit: false };
}

function extractRecitationFields(normalized, matchedStudent) {
  const manzilMatch = normalized.match(/(?:manzil|منزل)\s*(?:para|parah|juz|juzz|sipara|پارہ|سپارہ|جزء)?\s*(?:no\.?|number|#)?\s*(\d{1,2})/i);
  const manzilPara = manzilMatch ? clampInt(manzilMatch[1], 1, 30) : null;
  const withoutManzil = manzilMatch ? normalized.replace(manzilMatch[0], ' ') : normalized;

  const paraMatch = withoutManzil.match(/(?:para|parah|juz|juzz|sipara|پارہ|سپارہ|جزء)\s*(?:no\.?|number|#)?\s*(\d{1,2})/i);
  const paraNo = paraMatch ? clampInt(paraMatch[1], 1, 30) : matchedStudent ? Number(matchedStudent.current_para || 1) : null;

  const sabaqMatch =
    normalized.match(/(?:sabaq|سبق)?\s*(\d{1,3})\s*(?:lines?|line|satar|satr|satrein|satren|سطر|سطریں|لائن|لائنیں)/i) ||
    normalized.match(/(?:sabaq|سبق)\s*(?:of|:)?\s*(\d{1,2})(?!\s*(?:para|parah|juz|pages?|page|safha|پارہ|صفحہ))/i);
  const sabaqLines = sabaqMatch ? clampInt(sabaqMatch[1], 0, 120) : null;

  const sabqiMatch =
    normalized.match(/(?:sabqi|سبقی)\s*(?:of|:)?\s*(\d+(?:\.\d+)?)\s*(?:pages?|page|safha|safhat|صفحہ|صفحات)?/i) ||
    normalized.match(/(\d+(?:\.\d+)?)\s*(?:pages?|page|safha|safhat|صفحہ|صفحات)(?:\s*(?:sabqi|سبقی))?/i);
  let sabqiPages = null;
  if (sabqiMatch && Number.isFinite(Number(sabqiMatch[1]))) {
    sabqiPages = Math.min(40, Math.max(0, Math.round(Number(sabqiMatch[1]) * 10) / 10));
  }

  let mistakesCount = null;
  if (/(?:no\s+mistakes?|zero\s+mistakes?|without\s+mistakes?|bina\s+ghalti|baghair\s+ghalti|koi\s+ghalti\s+nahi|کوئی\s*غلطی\s*نہیں|بغیر\s*غلطی|بغیر\s*لقمہ|0\s*(?:ghalti|mistakes?|غلطی))/i.test(normalized)) {
    mistakesCount = 0;
  } else {
    const mMatch =
      normalized.match(/(\d{1,2})\s*(?:mistakes?|mistake|errors?|error|ghalti|ghaltiyan|ghaltian|luqma|luqme|غلطی|غلطیاں|لقمہ|لقمے)/i) ||
      normalized.match(/(?:mistakes?|ghalti|غلطی)\s*(?::|=|count)?\s*(\d{1,2})/i);
    if (mMatch) mistakesCount = clampInt(mMatch[1], 0, 50);
  }

  return { paraNo, hasExplicitPara: Boolean(paraMatch), sabaqLines, sabqiPages, manzilPara, mistakesCount };
}

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAuth(request, env, VOICE_ROLES, true);
  if (!auth.ok) return auth.response;
  const { session, db } = auth;

  const parsed = await readJsonBody(request, 16384);
  if (!parsed.ok) return errorResponse(parsed.error, 400, 'INVALID_BODY', null, request, env);

  const rawTranscript = sanitizeText(parsed.data?.transcript || '', 1500);
  if (!rawTranscript) return errorResponse('Voice transcript cannot be empty', 400, 'EMPTY_TRANSCRIPT', null, request, env);

  const wingScope = getWingScope(session);
  const studentsRes = await db
    .prepare(
      `SELECT id, gr_number, full_name_en, full_name_ur, program_track, current_para, current_surah, current_ayah
       FROM students_enrollment
       WHERE tenant_id = ? AND status = 'active' AND (? = 'shared_admin' OR gender_wing = ?)`
    )
    .bind(session.tenantId, wingScope, wingScope)
    .all();

  const normalized = normalizeDigitsAndWords(rawTranscript);
  const { student: matchedStudent, score: studentScore } = matchStudent(rawTranscript, studentsRes?.results || []);
  const fields = extractRecitationFields(normalized, matchedStudent);
  const gradeInfo = detectGrade(normalized, fields.mistakesCount);
  const anjumanInfo = detectAnjuman(normalized);

  let confidence = 22;
  if (matchedStudent) confidence += studentScore >= 85 ? 34 : 26;
  if (fields.hasExplicitPara) confidence += 14;
  if (fields.sabaqLines !== null) confidence += 14;
  if (fields.sabqiPages !== null) confidence += 9;
  if (fields.manzilPara !== null) confidence += 8;
  if (fields.mistakesCount !== null) confidence += 5;
  if (gradeInfo.explicit) confidence += 5;
  if (anjumanInfo.detected) confidence += 6;

  const notesUr = /[\u0600-\u06FF]/.test(rawTranscript)
    ? rawTranscript.slice(0, 400)
    : `وائس ریکارڈ: ${rawTranscript.slice(0, 350)}`;

  return jsonResponse(
    {
      ok: true,
      parsed: {
        studentId: matchedStudent ? matchedStudent.id : null,
        studentNameEn: matchedStudent ? matchedStudent.full_name_en : null,
        studentNameUr: matchedStudent ? matchedStudent.full_name_ur : null,
        paraNo: fields.paraNo,
        sabaqLines: fields.sabaqLines,
        sabqiPages: fields.sabqiPages,
        manzilPara: fields.manzilPara,
        mistakesCount: fields.mistakesCount,
        qualityGrade: gradeInfo.grade,
        gradeLabel: gradeInfo.label,
        anjumanDetected: anjumanInfo.detected,
        anjumanCategory: anjumanInfo.category,
        notesUr,
        confidencePct: Math.min(99, Math.max(20, confidence))
      },
      rawTranscript
    },
    200,
    null,
    request,
    env
  );
}

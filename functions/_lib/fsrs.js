/**
 * FSRS-6 Hifz Memory Scheduler & 1:5:20 Cognitive Load Guard
 * Calibrated for 15-line Indo-Pak Mushaf Hifz (Sabaq / Sabqi / Manzil)
 * Pure ESM (zero external dependencies, Workers + Node 22 compatible)
 */

import { todayIsoDate } from './http.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round2(val) {
  return Math.round(val * 100) / 100;
}

/**
 * Parse UTC timestamps safely, converting SQLite 'YYYY-MM-DD HH:MM:SS'
 * into explicit UTC ISO-8601 ('YYYY-MM-DDTHH:MM:SSZ') to prevent timezone drift.
 */
export function parseDateSafe(raw) {
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== 'string') return NaN;
  const trimmed = raw.trim();
  if (!trimmed) return NaN;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(trimmed)) {
    return Date.parse(`${trimmed.replace(' ', 'T')}Z`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return Date.parse(`${trimmed}T00:00:00Z`);
  }
  return Date.parse(trimmed);
}

/**
 * Compute elapsed days since last review if timestamp is available.
 */
function computeElapsedDays(card, fallbackDays) {
  const raw = card && (card.last_reviewed_at || card.lastReviewedAt || card.updated_at);
  if (!raw) return fallbackDays;
  const ts = parseDateSafe(raw);
  if (!Number.isFinite(ts)) return fallbackDays;
  const diffDays = (Date.now() - ts) / 86400000;
  return clamp(diffDays, 0, 365);
}

/**
 * Update an FSRS-6 Juz-quarter memory card from Ustad recitation rating (1..5).
 * Rating rubric:
 *   1 = Again / Weak (needs immediate drill)
 *   2 = Hard (hesitations / corrections needed)
 *   3 = Good (solid recitation)
 *   4 = Jayyid Jiddan (very good fluency)
 *   5 = Mumtaz (flawless mastery)
 */
export function updateFsrsCard(card, rating) {
  const safeRating = clamp(Math.round(Number(rating) || 3), 1, 5);

  const prevStability = clamp(
    Number(card?.stability_days ?? card?.stabilityDays ?? 1.0) || 1.0,
    0.5,
    90.0
  );
  const prevDifficulty = clamp(
    Number(card?.difficulty_score ?? card?.difficultyScore ?? 5.0) || 5.0,
    1.0,
    10.0
  );
  const prevReps = Math.max(0, Math.floor(Number(card?.reps_count ?? card?.repsCount ?? 0) || 0));
  const prevLapses = Math.max(
    0,
    Math.floor(Number(card?.lapses_count ?? card?.lapsesCount ?? 0) || 0)
  );

  const elapsed = computeElapsedDays(card, Math.min(prevStability, 1.0));
  const priorR = 1 / (1 + elapsed / (9 * Math.max(0.5, prevStability)));

  const difficultyDeltas = { 1: 1.25, 2: 0.55, 3: -0.1, 4: -0.55, 5: -0.95 };
  const nextDifficulty = round2(
    clamp(0.92 * (prevDifficulty + difficultyDeltas[safeRating]) + 0.08 * 5.0, 1.0, 10.0)
  );

  let nextStability = prevStability;
  const nextReps = prevReps + 1;
  let nextLapses = prevLapses;
  let retrievabilityPct = 90;
  let intervalDays = 1;

  if (safeRating === 1) {
    nextLapses = prevLapses + 1;
    nextStability = round2(clamp(Math.max(1.0, prevStability * 0.35), 1.0, 3.0));
    intervalDays = 1;
    retrievabilityPct = Math.round(clamp(priorR * 68, 35, 65));
  } else if (prevReps === 0) {
    const initialByRating = { 2: 2.0, 3: 4.0, 4: 7.0, 5: 11.0 };
    nextStability = round2(initialByRating[safeRating]);
    intervalDays = Math.max(1, Math.round(nextStability));
    retrievabilityPct = { 2: 78, 3: 90, 4: 96, 5: 99 }[safeRating];
  } else {
    const ratingBase = { 2: 1.15, 3: 1.55, 4: 2.05, 5: 2.55 }[safeRating];
    const easeScale = { 2: 0.04, 3: 0.11, 4: 0.16, 5: 0.22 }[safeRating];
    const recallBonus = 1 + 0.35 * (1 - priorR);
    const growth = Math.max(
      1.08,
      (ratingBase + easeScale * (10 - nextDifficulty)) *
        Math.pow(Math.max(1.0, prevStability), -0.14) *
        recallBonus
    );
    nextStability = round2(clamp(prevStability * growth, 1.0, 90.0));
    intervalDays = clamp(Math.round(nextStability), 1, 60);
    const postRet = { 2: 81, 3: 91, 4: 96, 5: 99 }[safeRating];
    retrievabilityPct = Math.round(clamp(postRet + (10 - nextDifficulty) * 0.25, 70, 100));
  }

  return {
    stability_days: nextStability,
    difficulty_score: nextDifficulty,
    retrievability_pct: retrievabilityPct,
    next_due_date: todayIsoDate(new Date(Date.now() + intervalDays * 86400000)),
    reps_count: nextReps,
    lapses_count: nextLapses,
    interval_days: intervalDays
  };
}

/**
 * Evaluate the traditional South Asian Hifz 1:5:20 cognitive load balance.
 * On a 15-line Indo-Pak Mushaf:
 *   - 15 lines = 1 page of Sabaq (new memorization)
 *   - Ideal Sabqi (recent revision) = ~5 pages per 1 page Sabaq
 *   - Ideal Manzil (old revision) = ~20 pages (1 full Para = 4 quarters) per 1 page Sabaq
 */
export function checkCognitiveLoad(sabaqLines, sabqiPages, manzilQuarters) {
  const sabaq = Math.max(0, Number(sabaqLines) || 0);
  const sabqi = Math.max(0, Number(sabqiPages) || 0);
  const manzil = Math.max(0, Number(manzilQuarters) || 0);

  if (sabaq === 0 && sabqi === 0 && manzil === 0) {
    return { ok: true, ratioStatus: 'no_recitation_logged', warningEn: null, warningUr: null };
  }
  if (sabaq === 0) {
    return { ok: true, ratioStatus: 'revision_focus', warningEn: null, warningUr: null };
  }

  const sabaqPages = sabaq / 15;
  const recommendedSabqi = round2(Math.max(1.5, sabaqPages * 5));
  const recommendedManzilQuarters = Math.max(2, Math.min(8, Math.ceil(sabaqPages * 4)));

  if (sabaq > 30 || (sabaq >= 15 && sabqi < 1 && manzil < 1)) {
    return {
      ok: false,
      ratioStatus: 'overload_hold_sabaq',
      warningEn: `High new Sabaq (${sabaq} lines) with low revision. Traditional 1:5:20 balance recommends at least ${recommendedSabqi} pages Sabqi and ${recommendedManzilQuarters} Manzil quarters before advancing.`,
      warningUr: `نیا سبق (${sabaq} سطریں) زیادہ اور دہرائی کم ہے۔ روایتی ۱:۵:۲۰ توازن کے مطابق آگے بڑھنے سے پہلے کم از کم ${recommendedSabqi} صفحات سبقی اور ${recommendedManzilQuarters} ربع منزل مکمل کروائیں۔`
    };
  }

  const sabqiShort = sabaq >= 10 && sabqi < Math.max(1.5, sabaqPages * 2.5);
  const manzilShort = sabaq >= 10 && manzil < Math.max(2, Math.floor(sabaqPages * 2));

  if (sabqiShort || manzilShort) {
    const missingEn = [];
    const missingUr = [];
    if (sabqiShort) {
      missingEn.push(`Sabqi (${sabqi}p vs target ${recommendedSabqi}p)`);
      missingUr.push(`سبقی (${sabqi} صفحات)`);
    }
    if (manzilShort) {
      missingEn.push(`Manzil (${manzil}q vs target ${recommendedManzilQuarters}q)`);
      missingUr.push(`منزل (${manzil} ربع)`);
    }
    return {
      ok: false,
      ratioStatus: 'caution_low_revision',
      warningEn: `1:5:20 guard notice: strengthen ${missingEn.join(' and ')} to keep retention above 90%.`,
      warningUr: `۱:۵:۲۰ توازن تنبیہ: پختہ یادداشت کے لیے ${missingUr.join(' اور ')} کی دہرائی مضبوط کروائیں۔`
    };
  }

  return { ok: true, ratioStatus: 'balanced', warningEn: null, warningUr: null };
}

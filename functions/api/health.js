/**
 * GET /api/health
 * Liveness and D1 SQLite readiness probe for Madrasa Markazul Quran Was Sunnah.
 */

import { getDb } from '../_lib/auth.js';
import { handleOptions, jsonResponse, toSqliteUtc } from '../_lib/http.js';

export function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestGet({ request, env }) {
  const timestamp = toSqliteUtc();
  const db = getDb(env);

  if (!db) {
    return jsonResponse(
      {
        ok: false,
        status: 'unhealthy',
        service: 'maktab-jah',
        db: 'disconnected',
        timestamp
      },
      503,
      null,
      request,
      env
    );
  }

  try {
    const row = await db.prepare('SELECT 1 AS ok').first();
    if (!row || Number(row.ok) !== 1) {
      return jsonResponse(
        {
          ok: false,
          status: 'unhealthy',
          service: 'maktab-jah',
          db: 'disconnected',
          timestamp
        },
        503,
        null,
        request,
        env
      );
    }

    return jsonResponse(
      {
        ok: true,
        status: 'healthy',
        service: 'maktab-jah',
        db: 'connected',
        timestamp
      },
      200,
      null,
      request,
      env
    );
  } catch {
    return jsonResponse(
      {
        ok: false,
        status: 'unhealthy',
        service: 'maktab-jah',
        db: 'disconnected',
        timestamp
      },
      503,
      null,
      request,
      env
    );
  }
}

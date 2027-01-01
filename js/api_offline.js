/* Madrasa Markazul Quran Was Sunnah - Offline-First API Client & IndexedDB Sync Queue */
(function initMQWSAPI(global) {
  'use strict';

  const DB_NAME = 'mqws_offline_db';
  const DB_VERSION = 1;
  const STORE_QUEUE = 'sync_queue';
  const STORE_CACHE = 'read_cache';

  const LS_QUEUE_KEY = 'mqws_fallback_sync_queue';
  const LS_CACHE_PREFIX = 'mqws_fallback_read_cache:';
  const SS_CSRF_KEY = 'mqws_csrf_token';

  let csrfToken = '';
  let currentUser = null;
  let idbPromise = null;
  let useLocalStorageFallback = false;
  let syncInFlight = false;

  try {
    if (global.sessionStorage) {
      csrfToken = global.sessionStorage.getItem(SS_CSRF_KEY) || '';
    }
  } catch (_err) {
    csrfToken = '';
  }

  function generateMutationId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return 'mut_' + global.crypto.randomUUID();
    }
    const rand = Math.random().toString(36).slice(2, 10);
    return 'mut_' + Date.now().toString(36) + '_' + rand;
  }

  function isOnline() {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine !== false;
  }

  function emitEvent(name, detail) {
    if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      global.dispatchEvent(new CustomEvent(name, { detail }));
    }
  }

  /* ------------------ STORAGE LAYER (IndexedDB + localStorage Fallback) ------------------ */

  function openDB() {
    if (useLocalStorageFallback) {
      return Promise.resolve(null);
    }
    if (idbPromise) {
      return idbPromise;
    }
    if (typeof indexedDB === 'undefined') {
      useLocalStorageFallback = true;
      return Promise.resolve(null);
    }

    idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(STORE_QUEUE)) {
            const qStore = db.createObjectStore(STORE_QUEUE, { keyPath: 'clientMutationId' });
            qStore.createIndex('by_createdAt', 'createdAt', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_CACHE)) {
            db.createObjectStore(STORE_CACHE, { keyPath: 'cacheKey' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          useLocalStorageFallback = true;
          resolve(null);
        };
      } catch (_err) {
        useLocalStorageFallback = true;
        resolve(null);
      }
    });

    return idbPromise;
  }

  function lsReadQueue() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(LS_QUEUE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }

  function lsWriteQueue(items) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(items));
      }
    } catch (_err) {
      /* ignore quota errors */
    }
  }

  async function cachePut(cacheKey, data) {
    const record = { cacheKey: String(cacheKey), data, savedAt: Date.now() };
    const db = await openDB();
    if (!db) {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(LS_CACHE_PREFIX + record.cacheKey, JSON.stringify(record));
        }
      } catch (_err) {
        /* ignore quota errors */
      }
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_CACHE, 'readwrite');
        tx.objectStore(STORE_CACHE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (_err) {
        resolve();
      }
    });
  }

  async function cacheGet(cacheKey) {
    const key = String(cacheKey);
    const db = await openDB();
    if (!db) {
      try {
        const raw = global.localStorage && global.localStorage.getItem(LS_CACHE_PREFIX + key);
        return raw ? JSON.parse(raw) : null;
      } catch (_err) {
        return null;
      }
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_CACHE, 'readonly');
        const req = tx.objectStore(STORE_CACHE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_err) {
        resolve(null);
      }
    });
  }

  async function queueAdd(item) {
    const db = await openDB();
    if (!db) {
      const list = lsReadQueue().filter((x) => x.clientMutationId !== item.clientMutationId);
      list.push(item);
      lsWriteQueue(list);
      return;
    }

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
      } catch (err) {
        const list = lsReadQueue().filter((x) => x.clientMutationId !== item.clientMutationId);
        list.push(item);
        lsWriteQueue(list);
        resolve(err);
      }
    });
  }

  async function queueGetAll() {
    const db = await openDB();
    if (!db) {
      return lsReadQueue().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_QUEUE, 'readonly');
        const req = tx.objectStore(STORE_QUEUE).getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? req.result : [];
          rows.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
          resolve(rows);
        };
        req.onerror = () => resolve(lsReadQueue());
      } catch (_err) {
        resolve(lsReadQueue());
      }
    });
  }

  async function queueDeleteMany(ids) {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);
    const db = await openDB();
    if (!db) {
      const remaining = lsReadQueue().filter((item) => !idSet.has(item.clientMutationId));
      lsWriteQueue(remaining);
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        const store = tx.objectStore(STORE_QUEUE);
        for (const id of idSet) {
          store.delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (_err) {
        resolve();
      }
    });
  }

  /* ------------------ SESSION & RESPONSE HELPERS ------------------ */

  function setSession(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (typeof payload.csrfToken === 'string' && payload.csrfToken.length > 0) {
      csrfToken = payload.csrfToken;
      try {
        if (global.sessionStorage) {
          global.sessionStorage.setItem(SS_CSRF_KEY, csrfToken);
        }
      } catch (_err) {
        /* ignore */
      }
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'user')) {
      currentUser = payload.user || null;
      emitEvent('mqws:session-updated', { user: currentUser, csrfToken });
    }
  }

  function clearSession() {
    currentUser = null;
    csrfToken = '';
    try {
      if (global.sessionStorage) {
        global.sessionStorage.removeItem(SS_CSRF_KEY);
      }
    } catch (_err) {
      /* ignore */
    }
    emitEvent('mqws:session-updated', { user: null, csrfToken: '' });
  }

  async function safeParseJson(response) {
    const text = await response.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch (_err) {
      return { ok: response.ok, raw: text };
    }
  }

  function normalizeResponse(response, data) {
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      if (typeof data.csrfToken === 'string' && data.csrfToken) {
        setSession({ csrfToken: data.csrfToken });
      }
      if (data.ok === undefined) {
        return Object.assign({ ok: response.ok, status: response.status }, data);
      }
      if (data.status === undefined) {
        return Object.assign({ status: response.status }, data);
      }
      return data;
    }
    return data;
  }

  function isOfflineResponse(response, data) {
    return response.status === 503 && data && data.offline === true;
  }

  function buildHeaders(includeJson) {
    const headers = { Accept: 'application/json' };
    if (includeJson) {
      headers['Content-Type'] = 'application/json';
    }
    if (csrfToken) {
      headers['X-MQWS-CSRF'] = csrfToken;
    }
    return headers;
  }

  /* ------------------ CORE HTTP + OFFLINE METHODS ------------------ */

  async function get(path, opts) {
    const options = opts || {};
    const cacheKey = options.cacheKey || path;

    try {
      const response = await fetch(path, {
        method: 'GET',
        credentials: 'include',
        headers: buildHeaders(false)
      });
      const data = await safeParseJson(response);

      if (isOfflineResponse(response, data)) {
        const cached = await cacheGet(cacheKey);
        if (cached && cached.data !== undefined) {
          if (cached.data && typeof cached.data === 'object' && !Array.isArray(cached.data)) {
            return Object.assign({}, cached.data, {
              _fromOfflineCache: true,
              _cachedAt: cached.savedAt
            });
          }
          return { ok: true, data: cached.data, _fromOfflineCache: true, _cachedAt: cached.savedAt };
        }
        return { ok: false, offline: true, status: 503, error: 'Offline and no cached copy available yet.' };
      }

      const normalized = normalizeResponse(response, data);
      if (response.ok) {
        if (path.indexOf('/api/auth/me') === 0 && normalized && typeof normalized === 'object') {
          setSession({ user: normalized.user || null, csrfToken: normalized.csrfToken });
        }
        await cachePut(cacheKey, normalized);
      }
      return normalized;
    } catch (_networkErr) {
      const cached = await cacheGet(cacheKey);
      if (cached && cached.data !== undefined) {
        if (cached.data && typeof cached.data === 'object' && !Array.isArray(cached.data)) {
          return Object.assign({}, cached.data, {
            _fromOfflineCache: true,
            _cachedAt: cached.savedAt
          });
        }
        return { ok: true, data: cached.data, _fromOfflineCache: true, _cachedAt: cached.savedAt };
      }
      return { ok: false, offline: true, status: 0, error: 'Network unreachable and no offline cache found.' };
    }
  }

  async function enqueueOfflineMutation(path, body, options) {
    const clientMutationId = options.clientMutationId || generateMutationId();
    const record = {
      clientMutationId,
      type: options.offlineType,
      path,
      payload: options.offlinePayload !== undefined ? options.offlinePayload : body,
      createdAt: new Date().toISOString()
    };
    await queueAdd(record);
    const pendingCount = await getPendingCount();
    emitEvent('mqws:sync-updated', {
      queuedOffline: true,
      clientMutationId,
      pendingCount,
      remaining: pendingCount
    });
    return {
      ok: true,
      queuedOffline: true,
      clientMutationId,
      pendingCount
    };
  }

  async function post(path, body, opts) {
    const options = opts || {};
    const payload = body !== undefined ? body : {};

    if (!isOnline() && options.offlineType) {
      return enqueueOfflineMutation(path, payload, options);
    }

    try {
      const response = await fetch(path, {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders(true),
        body: JSON.stringify(payload)
      });
      const data = await safeParseJson(response);

      if (isOfflineResponse(response, data)) {
        if (options.offlineType) {
          return enqueueOfflineMutation(path, payload, options);
        }
        return { ok: false, offline: true, status: 503, error: 'Offline: action requires internet connection.' };
      }

      const normalized = normalizeResponse(response, data);
      if (response.ok && normalized && typeof normalized === 'object') {
        if (path.indexOf('/api/auth/logout') === 0) {
          clearSession();
        } else if (path.indexOf('/api/auth/') === 0 && normalized.user) {
          setSession({ user: normalized.user, csrfToken: normalized.csrfToken });
        }
      }
      return normalized;
    } catch (_networkErr) {
      if (options.offlineType) {
        return enqueueOfflineMutation(path, payload, options);
      }
      return { ok: false, offline: true, status: 0, error: 'Network unreachable. Please retry when online.' };
    }
  }

  async function patch(path, body, opts) {
    const options = opts || {};
    const payload = body !== undefined ? body : {};

    if (!isOnline() && options.offlineType) {
      return enqueueOfflineMutation(path, payload, options);
    }

    try {
      const response = await fetch(path, {
        method: 'PATCH',
        credentials: 'include',
        headers: buildHeaders(true),
        body: JSON.stringify(payload)
      });
      const data = await safeParseJson(response);

      if (isOfflineResponse(response, data)) {
        if (options.offlineType) {
          return enqueueOfflineMutation(path, payload, options);
        }
        return { ok: false, offline: true, status: 503, error: 'Offline: update requires internet connection.' };
      }

      return normalizeResponse(response, data);
    } catch (_networkErr) {
      if (options.offlineType) {
        return enqueueOfflineMutation(path, payload, options);
      }
      return { ok: false, offline: true, status: 0, error: 'Network unreachable. Update could not be sent.' };
    }
  }

  async function del(path) {
    try {
      const response = await fetch(path, {
        method: 'DELETE',
        credentials: 'include',
        headers: buildHeaders(false)
      });
      const data = await safeParseJson(response);
      if (isOfflineResponse(response, data)) {
        return { ok: false, offline: true, status: 503, error: 'Offline: delete requires internet connection.' };
      }
      return normalizeResponse(response, data);
    } catch (_networkErr) {
      return { ok: false, offline: true, status: 0, error: 'Network unreachable.' };
    }
  }

  /* ------------------ OFFLINE SYNC ENGINE ------------------ */

  async function getPendingItems() {
    return queueGetAll();
  }

  async function getPendingCount() {
    const items = await queueGetAll();
    return items.length;
  }

  async function removePendingItem(clientMutationId) {
    await queueDeleteMany([clientMutationId]);
    const remaining = await getPendingCount();
    emitEvent('mqws:sync-updated', { remaining, pendingCount: remaining });
    return remaining;
  }

  async function refreshSession() {
    const res = await get('/api/auth/me', { cacheKey: 'auth_me' });
    if (res && res.user) {
      setSession({ user: res.user, csrfToken: res.csrfToken });
    }
    return res;
  }

  async function syncNow() {
    if (syncInFlight) {
      const pending = await getPendingCount();
      return { ok: true, busy: true, synced: 0, duplicates: 0, failed: 0, remaining: pending };
    }

    const items = await queueGetAll();
    if (items.length === 0) {
      emitEvent('mqws:sync-updated', { synced: 0, duplicates: 0, failed: 0, remaining: 0, pendingCount: 0 });
      return { ok: true, synced: 0, duplicates: 0, failed: 0, remaining: 0 };
    }

    if (!isOnline()) {
      return { ok: false, offline: true, synced: 0, duplicates: 0, failed: 0, remaining: items.length };
    }

    syncInFlight = true;
    emitEvent('mqws:sync-started', { count: items.length });

    try {
      if (!csrfToken) {
        await refreshSession().catch(() => null);
      }

      const batchPayload = {
        mutations: items.map((item) => ({
          clientMutationId: item.clientMutationId,
          type: item.type,
          payload: item.payload,
          createdAt: item.createdAt
        }))
      };

      const response = await fetch('/api/sync/batch', {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders(true),
        body: JSON.stringify(batchPayload)
      });

      const data = await safeParseJson(response);
      if (isOfflineResponse(response, data)) {
        return { ok: false, offline: true, synced: 0, duplicates: 0, failed: 0, remaining: items.length };
      }

      if (!response.ok && !(data && Array.isArray(data.results))) {
        const errMsg = (data && data.error) || ('Sync failed (HTTP ' + response.status + ')');
        emitEvent('mqws:sync-updated', {
          ok: false,
          error: errMsg,
          remaining: items.length,
          pendingCount: items.length
        });
        return { ok: false, error: errMsg, status: response.status, synced: 0, duplicates: 0, failed: items.length, remaining: items.length };
      }

      const clearIds = [];
      let synced = 0;
      let duplicates = 0;
      let failed = 0;

      if (data && Array.isArray(data.results)) {
        for (let i = 0; i < data.results.length; i += 1) {
          const r = data.results[i];
          const mid = r && (r.clientMutationId || r.id);
          if (!mid) continue;
          const st = String(r.status || '').toLowerCase();
          if (st === 'duplicate' || st === 'already_applied' || r.duplicate === true) {
            clearIds.push(mid);
            duplicates += 1;
          } else if (r.ok === true || st === 'ok' || st === 'applied' || st === 'synced' || st === 'created') {
            clearIds.push(mid);
            synced += 1;
          } else {
            failed += 1;
          }
        }
      } else {
        if (data && Array.isArray(data.appliedIds)) {
          data.appliedIds.forEach((id) => {
            clearIds.push(id);
            synced += 1;
          });
        }
        if (data && Array.isArray(data.duplicateIds)) {
          data.duplicateIds.forEach((id) => {
            clearIds.push(id);
            duplicates += 1;
          });
        }
        if (clearIds.length === 0 && response.ok && (!data || data.ok !== false)) {
          items.forEach((item) => {
            clearIds.push(item.clientMutationId);
            synced += 1;
          });
        }
      }

      await queueDeleteMany(clearIds);
      const remaining = await getPendingCount();
      const summary = {
        ok: failed === 0,
        synced,
        duplicates,
        failed,
        remaining,
        pendingCount: remaining,
        results: (data && data.results) || []
      };

      emitEvent('mqws:sync-updated', summary);
      return summary;
    } catch (_networkErr) {
      const remaining = await getPendingCount();
      emitEvent('mqws:sync-updated', { ok: false, offline: true, remaining, pendingCount: remaining });
      return { ok: false, offline: true, synced: 0, duplicates: 0, failed: 0, remaining };
    } finally {
      syncInFlight = false;
    }
  }

  /* Auto-sync whenever Sulibele mobile signal reconnects */
  if (typeof global.addEventListener === 'function') {
    global.addEventListener('online', () => {
      emitEvent('mqws:network-change', { online: true });
      syncNow().catch(() => null);
    });
    global.addEventListener('offline', () => {
      emitEvent('mqws:network-change', { online: false });
    });
  }

  const api = {
    get csrfToken() {
      return csrfToken;
    },
    set csrfToken(val) {
      setSession({ csrfToken: val ? String(val) : '' });
    },
    get user() {
      return currentUser;
    },
    set user(val) {
      setSession({ user: val || null });
    },
    isOnline,
    setSession,
    clearSession,
    refreshSession,
    get,
    post,
    patch,
    del,
    getPendingCount,
    getPendingItems,
    removePendingItem,
    syncNow
  };

  global.MQWS_API = api;
})(typeof window !== 'undefined' ? window : globalThis);

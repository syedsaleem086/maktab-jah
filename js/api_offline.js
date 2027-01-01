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

  const MAX_BATCH_SIZE = 50;
  const MAX_RETRY_ATTEMPTS = 5;
  const MAX_MEM_CACHE = 60;

  let csrfToken = '';
  let currentUser = null;
  let idbPromise = null;
  let useLocalStorageFallback = false;
  let syncInFlight = false;
  let storageWarning = false;
  let memQueue = [];
  const memCache = new Map();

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

  function markStorageWarning(reason) {
    if (storageWarning) return;
    storageWarning = true;
    emitEvent('mqws:storage-warning', {
      storageWarning: true,
      reason: String(reason || 'Browser storage restricted')
    });
  }

  function sortQueueRows(rows) {
    return rows.slice().sort((a, b) =>
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );
  }

  /* ------------------ STORAGE LAYER (IDB -> localStorage -> Volatile Memory) ------------------ */

  function ensureObjectStores(db) {
    if (!db.objectStoreNames.contains(STORE_QUEUE)) {
      const qStore = db.createObjectStore(STORE_QUEUE, { keyPath: 'clientMutationId' });
      qStore.createIndex('by_createdAt', 'createdAt', { unique: false });
    }
    if (!db.objectStoreNames.contains(STORE_CACHE)) {
      db.createObjectStore(STORE_CACHE, { keyPath: 'cacheKey' });
    }
  }

  function attachOpenHandlers(req, resolve) {
    const fallback = () => {
      useLocalStorageFallback = true;
      resolve(null);
    };
    req.onupgradeneeded = (event) => ensureObjectStores(event.target.result);
    req.onsuccess = () => resolve(req.result);
    req.onerror = fallback;
    req.onblocked = fallback;
  }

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
        attachOpenHandlers(indexedDB.open(DB_NAME, DB_VERSION), resolve);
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
      if (!raw) return memQueue.slice();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : memQueue.slice();
    } catch (_err) {
      return memQueue.slice();
    }
  }

  function lsWriteQueue(items) {
    memQueue = items.slice();
    try {
      if (global.localStorage) {
        global.localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(items));
        return true;
      }
    } catch (err) {
      markStorageWarning((err && err.name) || 'localStorage quota/private mode');
      return false;
    }
    markStorageWarning('localStorage unavailable');
    return false;
  }

  function memCacheSet(key, record) {
    memCache.delete(key);
    memCache.set(key, record);
    if (memCache.size > MAX_MEM_CACHE) {
      const oldest = memCache.keys().next().value;
      memCache.delete(oldest);
    }
  }

  function lsCachePut(key, record) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(LS_CACHE_PREFIX + key, JSON.stringify(record));
        return true;
      }
    } catch (err) {
      markStorageWarning((err && err.name) || 'Cache storage full');
    }
    return false;
  }

  function lsCacheGet(key) {
    try {
      const raw = global.localStorage && global.localStorage.getItem(LS_CACHE_PREFIX + key);
      if (raw) return JSON.parse(raw);
    } catch (_err) {
      /* fallback to memory cache */
    }
    return memCache.get(key) || null;
  }

  async function cachePut(cacheKey, data) {
    const key = String(cacheKey);
    const record = { cacheKey: key, data, savedAt: Date.now() };
    memCacheSet(key, record);

    const db = await openDB();
    if (!db) {
      lsCachePut(key, record);
      return;
    }

    return new Promise((resolve) => {
      const fallback = () => {
        lsCachePut(key, record);
        resolve();
      };
      try {
        const tx = db.transaction(STORE_CACHE, 'readwrite');
        tx.objectStore(STORE_CACHE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = fallback;
        tx.onabort = fallback;
      } catch (_err) {
        fallback();
      }
    });
  }

  async function cacheGet(cacheKey) {
    const key = String(cacheKey);
    const db = await openDB();
    if (!db) {
      return lsCacheGet(key);
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_CACHE, 'readonly');
        const req = tx.objectStore(STORE_CACHE).get(key);
        req.onsuccess = () => resolve(req.result || lsCacheGet(key));
        req.onerror = () => resolve(lsCacheGet(key));
        tx.onabort = () => resolve(lsCacheGet(key));
      } catch (_err) {
        resolve(lsCacheGet(key));
      }
    });
  }

  function queuePutFallback(item) {
    const list = lsReadQueue().filter((x) => x.clientMutationId !== item.clientMutationId);
    list.push(item);
    lsWriteQueue(list);
  }

  async function queueAdd(item) {
    const db = await openDB();
    if (!db) {
      queuePutFallback(item);
      return;
    }

    return new Promise((resolve) => {
      const fallback = () => {
        queuePutFallback(item);
        resolve();
      };
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = fallback;
        tx.onabort = fallback;
      } catch (_err) {
        fallback();
      }
    });
  }

  async function queueUpdateMany(items) {
    if (!items || items.length === 0) return;
    const db = await openDB();
    if (!db) {
      const map = new Map(lsReadQueue().map((x) => [x.clientMutationId, x]));
      items.forEach((it) => map.set(it.clientMutationId, it));
      lsWriteQueue(Array.from(map.values()));
      return;
    }

    return new Promise((resolve) => {
      const fallback = () => {
        const map = new Map(lsReadQueue().map((x) => [x.clientMutationId, x]));
        items.forEach((it) => map.set(it.clientMutationId, it));
        lsWriteQueue(Array.from(map.values()));
        resolve();
      };
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        const store = tx.objectStore(STORE_QUEUE);
        items.forEach((it) => store.put(it));
        tx.oncomplete = () => resolve();
        tx.onerror = fallback;
        tx.onabort = fallback;
      } catch (_err) {
        fallback();
      }
    });
  }

  async function queueGetAll() {
    const db = await openDB();
    if (!db) {
      return sortQueueRows(lsReadQueue());
    }

    return new Promise((resolve) => {
      const fallback = () => resolve(sortQueueRows(lsReadQueue()));
      try {
        const tx = db.transaction(STORE_QUEUE, 'readonly');
        const req = tx.objectStore(STORE_QUEUE).getAll();
        req.onsuccess = () => resolve(sortQueueRows(Array.isArray(req.result) ? req.result : []));
        req.onerror = fallback;
        tx.onabort = fallback;
      } catch (_err) {
        fallback();
      }
    });
  }

  async function queueDeleteMany(ids) {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);
    const db = await openDB();
    if (!db) {
      lsWriteQueue(lsReadQueue().filter((item) => !idSet.has(item.clientMutationId)));
      return;
    }

    return new Promise((resolve) => {
      const fallback = () => {
        lsWriteQueue(lsReadQueue().filter((item) => !idSet.has(item.clientMutationId)));
        resolve();
      };
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        const store = tx.objectStore(STORE_QUEUE);
        idSet.forEach((id) => store.delete(id));
        tx.oncomplete = () => resolve();
        tx.onerror = fallback;
        tx.onabort = fallback;
      } catch (_err) {
        fallback();
      }
    });
  }

  /* ------------------ SESSION & CAPTIVE-PORTAL SAFE RESPONSE HELPERS ------------------ */

  function persistCsrfToken(token) {
    try {
      if (global.sessionStorage) global.sessionStorage.setItem(SS_CSRF_KEY, token);
    } catch (_err) {
      /* ignore */
    }
  }

  function setSession(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (typeof payload.csrfToken === 'string' && payload.csrfToken.length > 0) {
      csrfToken = payload.csrfToken;
      persistCsrfToken(csrfToken);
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

  function isCaptivePortalResponse(response) {
    if (!response || response.status === 204) return false;
    const ct = (response.headers && response.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/xhtml')) {
      return true;
    }
    return ct !== '' && !ct.includes('application/json') && !ct.includes('+json');
  }

  async function safeParseJson(response) {
    if (isCaptivePortalResponse(response)) {
      return {
        ok: false,
        offline: true,
        _captivePortal: true,
        status: 503,
        error: 'Captive portal or non-JSON response detected on API route.'
      };
    }
    if (response.status === 204) {
      return { ok: true, status: 204 };
    }
    const text = await response.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch (_err) {
      return {
        ok: false,
        offline: true,
        _invalidJson: true,
        status: response.status,
        error: 'Unexpected non-JSON response from network.'
      };
    }
  }

  function normalizeResponse(response, data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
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

  function isOfflineOrCaptive(response, data) {
    if (data && (data._captivePortal || data._invalidJson)) return true;
    return response.status === 503 && Boolean(data && data.offline === true);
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

  function wrapCachedData(cached, captivePortal) {
    const meta = { _fromOfflineCache: true, _cachedAt: cached.savedAt };
    if (captivePortal) meta._captivePortal = true;
    if (cached.data && typeof cached.data === 'object' && !Array.isArray(cached.data)) {
      return Object.assign({}, cached.data, meta);
    }
    return Object.assign({ ok: true, data: cached.data }, meta);
  }

  async function readOfflineCache(cacheKey, captivePortal) {
    const cached = await cacheGet(cacheKey);
    if (cached && cached.data !== undefined) {
      return wrapCachedData(cached, captivePortal);
    }
    return {
      ok: false,
      offline: true,
      captivePortal: Boolean(captivePortal),
      status: captivePortal ? 503 : 0,
      error: captivePortal
        ? 'Wi-Fi captive portal detected and no cached copy is available yet.'
        : 'Offline and no cached copy available yet.'
    };
  }

  /* ------------------ INSTANT ZERO-TIMEOUT OFFLINE ENQUEUE & CORE HTTP ------------------ */

  async function enqueueOffline(path, body, opts) {
    const options = opts || {};
    const clientMutationId = options.clientMutationId || generateMutationId();
    const record = {
      clientMutationId,
      type: options.offlineType || options.type || 'generic',
      path: String(path || ''),
      payload: options.offlinePayload !== undefined ? options.offlinePayload : (body !== undefined ? body : {}),
      label: String(options.label || ''),
      createdAt: new Date().toISOString(),
      attempts: 0,
      lastError: '',
      quarantined: false
    };
    await queueAdd(record);
    const pendingCount = await getPendingCount();
    emitEvent('mqws:sync-updated', {
      queuedOffline: true,
      clientMutationId,
      pendingCount,
      remaining: pendingCount,
      storageWarning
    });
    return {
      ok: true,
      queuedOffline: true,
      clientMutationId,
      pendingCount,
      storageWarning
    };
  }

  function syncAuthFromGet(path, normalized) {
    if (path.indexOf('/api/auth/me') !== 0 || !normalized || typeof normalized !== 'object') return;
    setSession({ user: normalized.user || null, csrfToken: normalized.csrfToken });
  }

  function syncAuthFromPost(method, path, normalized) {
    if (method !== 'POST' || !normalized || typeof normalized !== 'object') return;
    if (path.indexOf('/api/auth/logout') === 0) {
      clearSession();
    } else if (path.indexOf('/api/auth/') === 0 && normalized.user) {
      setSession({ user: normalized.user, csrfToken: normalized.csrfToken });
    }
  }

  function buildOfflineError(data, fallbackMsg, includeCaptive) {
    const err = {
      ok: false,
      offline: true,
      status: 503,
      error: (data && data.error) || fallbackMsg
    };
    if (includeCaptive) err.captivePortal = Boolean(data && data._captivePortal);
    return err;
  }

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

      if (isOfflineOrCaptive(response, data)) {
        return readOfflineCache(cacheKey, Boolean(data && data._captivePortal));
      }

      const normalized = normalizeResponse(response, data);
      if (response.ok) {
        syncAuthFromGet(path, normalized);
        await cachePut(cacheKey, normalized);
      }
      return normalized;
    } catch (_networkErr) {
      return readOfflineCache(cacheKey, false);
    }
  }

  async function sendWrite(method, path, body, opts) {
    const options = opts || {};
    const payload = body !== undefined ? body : {};

    if (!isOnline() && options.offlineType) {
      return enqueueOffline(path, payload, options);
    }

    try {
      const response = await fetch(path, {
        method,
        credentials: 'include',
        headers: buildHeaders(true),
        body: JSON.stringify(payload)
      });
      const data = await safeParseJson(response);

      if (isOfflineOrCaptive(response, data)) {
        return options.offlineType
          ? enqueueOffline(path, payload, options)
          : buildOfflineError(data, 'Offline: action requires internet connection.', true);
      }

      const normalized = normalizeResponse(response, data);
      if (response.ok) syncAuthFromPost(method, path, normalized);
      return normalized;
    } catch (_networkErr) {
      if (options.offlineType) {
        return enqueueOffline(path, payload, options);
      }
      return { ok: false, offline: true, status: 0, error: 'Network unreachable. Please retry when online.' };
    }
  }

  function post(path, body, opts) {
    return sendWrite('POST', path, body, opts);
  }

  function patch(path, body, opts) {
    return sendWrite('PATCH', path, body, opts);
  }

  async function del(path) {
    try {
      const response = await fetch(path, {
        method: 'DELETE',
        credentials: 'include',
        headers: buildHeaders(false)
      });
      const data = await safeParseJson(response);
      if (isOfflineOrCaptive(response, data)) {
        return buildOfflineError(data, 'Offline: delete requires internet connection.', false);
      }
      return normalizeResponse(response, data);
    } catch (_networkErr) {
      return { ok: false, offline: true, status: 0, error: 'Network unreachable.' };
    }
  }

  /* ------------------ QUEUE INSPECTION & CHUNKED SYNC ENGINE ------------------ */

  async function getPendingItems() {
    return queueGetAll();
  }

  async function getPendingCount() {
    const items = await queueGetAll();
    return items.length;
  }

  async function getQueueStats() {
    const items = await queueGetAll();
    const quarantined = items.filter((it) => Boolean(it.quarantined)).length;
    return {
      total: items.length,
      active: items.length - quarantined,
      quarantined
    };
  }

  async function removePendingItem(clientMutationId) {
    await queueDeleteMany([clientMutationId]);
    const remaining = await getPendingCount();
    emitEvent('mqws:sync-updated', { remaining, pendingCount: remaining });
    return remaining;
  }

  async function retryQuarantinedItem(clientMutationId) {
    const items = await queueGetAll();
    const target = items.find((it) => it.clientMutationId === clientMutationId);
    if (!target) return false;
    await queueUpdateMany([
      Object.assign({}, target, { quarantined: false, attempts: 0, lastError: '' })
    ]);
    emitEvent('mqws:sync-updated', { remaining: items.length, pendingCount: items.length });
    return true;
  }

  async function clearQuarantined() {
    const items = await queueGetAll();
    const qIds = items.filter((it) => Boolean(it.quarantined)).map((it) => it.clientMutationId);
    await queueDeleteMany(qIds);
    const remaining = await getPendingCount();
    emitEvent('mqws:sync-updated', { remaining, pendingCount: remaining });
    return qIds.length;
  }

  async function refreshSession() {
    const res = await get('/api/auth/me', { cacheKey: 'auth_me' });
    if (res && res.user) {
      setSession({ user: res.user, csrfToken: res.csrfToken });
    }
    return res;
  }

  function classifySyncResult(resultItem) {
    const st = String((resultItem && resultItem.status) || '').toLowerCase();
    if (
      st === 'duplicate' ||
      st === 'duplicate_ok' ||
      st === 'already_applied' ||
      Boolean(resultItem && resultItem.duplicate === true)
    ) {
      return 'duplicate';
    }
    if (
      Boolean(resultItem && resultItem.ok === true) ||
      st === 'ok' ||
      st === 'applied' ||
      st === 'synced' ||
      st === 'created'
    ) {
      return 'synced';
    }
    return 'failed';
  }

  function isPermanentItemError(resultItem, nextAttempts) {
    if (nextAttempts >= MAX_RETRY_ATTEMPTS) return true;
    if (!resultItem) return false;
    if (resultItem.permanent === true) return true;
    const st = String(resultItem.status || '').toLowerCase();
    if (st === 'forbidden' || st === 'invalid' || st === 'rejected') return true;
    const code = Number(resultItem.statusCode || resultItem.httpStatus || 0);
    if (code >= 400 && code < 500 && code !== 408 && code !== 429) return true;
    const errText = String(resultItem.error || '');
    return /(required|invalid|must be|not found|unsupported|not authorized|cannot sync|shariah)/i.test(errText);
  }

  function buildFailedQueueRecord(prev, resultItem) {
    const nextAttempts = (Number(prev.attempts) || 0) + 1;
    const shouldQuarantine = isPermanentItemError(resultItem, nextAttempts);
    return {
      quarantined: shouldQuarantine,
      record: Object.assign({}, prev, {
        attempts: nextAttempts,
        lastError: String((resultItem && (resultItem.error || resultItem.status)) || 'Sync rejected'),
        quarantined: shouldQuarantine
      })
    };
  }

  function applyBatchResults(batchItems, data, responseOk) {
    const itemById = new Map(batchItems.map((it) => [it.clientMutationId, it]));
    const clearIds = [];
    const updatedItems = [];
    let synced = 0;
    let duplicates = 0;
    let failed = 0;
    let quarantined = 0;

    if (!data || !Array.isArray(data.results)) {
      if (responseOk && (!data || data.ok !== false)) {
        batchItems.forEach((it) => clearIds.push(it.clientMutationId));
        synced = clearIds.length;
      }
      return { clearIds, updatedItems, synced, duplicates, failed, quarantined };
    }

    for (let i = 0; i < data.results.length; i += 1) {
      const r = data.results[i];
      const mid = r && (r.clientMutationId || r.id);
      if (!mid) continue;
      const kind = classifySyncResult(r);
      if (kind === 'duplicate') {
        clearIds.push(mid);
        duplicates += 1;
        continue;
      }
      if (kind === 'synced') {
        clearIds.push(mid);
        synced += 1;
        continue;
      }
      failed += 1;
      const prev = itemById.get(mid);
      if (!prev) continue;
      const failedInfo = buildFailedQueueRecord(prev, r);
      if (failedInfo.quarantined) quarantined += 1;
      updatedItems.push(failedInfo.record);
    }

    return { clearIds, updatedItems, synced, duplicates, failed, quarantined };
  }

  async function processSyncBatch(batchItems) {
    const batchPayload = {
      mutations: batchItems.map((item) => ({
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

    if (isOfflineOrCaptive(response, data)) {
      return { abort: 'offline', error: (data && data.error) || 'Offline during sync' };
    }
    if (!response.ok && !(data && Array.isArray(data.results))) {
      const errMsg = (data && data.error) || ('Sync failed (HTTP ' + response.status + ')');
      return { abort: 'http', status: response.status, error: errMsg };
    }

    const outcome = applyBatchResults(batchItems, data, response.ok);
    await queueDeleteMany(outcome.clearIds);
    await queueUpdateMany(outcome.updatedItems);
    return Object.assign({ abort: null, results: (data && data.results) || [] }, outcome);
  }

  async function runSyncChunks(activeItems) {
    const totals = { synced: 0, duplicates: 0, failed: 0, quarantined: 0, lastError: '', offlineAborted: false, results: [] };
    for (let offset = 0; offset < activeItems.length; offset += MAX_BATCH_SIZE) {
      const chunk = activeItems.slice(offset, offset + MAX_BATCH_SIZE);
      const batchOutcome = await processSyncBatch(chunk);
      if (batchOutcome.abort === 'offline') {
        totals.offlineAborted = true;
        totals.lastError = batchOutcome.error;
        break;
      }
      if (batchOutcome.abort === 'http') {
        totals.lastError = batchOutcome.error;
        totals.failed += chunk.length;
        break;
      }
      totals.synced += batchOutcome.synced;
      totals.duplicates += batchOutcome.duplicates;
      totals.failed += batchOutcome.failed;
      totals.quarantined += batchOutcome.quarantined;
      if (Array.isArray(batchOutcome.results)) totals.results.push(...batchOutcome.results);
    }
    return totals;
  }

  async function syncNow(opts) {
    if (syncInFlight) {
      const pending = await getPendingCount();
      return { ok: true, busy: true, synced: 0, duplicates: 0, failed: 0, remaining: pending };
    }

    const allItems = await queueGetAll();
    const includeQ = Boolean(opts && opts.includeQuarantined);
    const activeItems = includeQ ? allItems : allItems.filter((it) => !it.quarantined);

    if (activeItems.length === 0) {
      emitEvent('mqws:sync-updated', {
        synced: 0,
        duplicates: 0,
        failed: 0,
        remaining: allItems.length,
        pendingCount: allItems.length
      });
      return { ok: true, synced: 0, duplicates: 0, failed: 0, remaining: allItems.length };
    }

    if (!isOnline()) {
      return { ok: false, offline: true, synced: 0, duplicates: 0, failed: 0, remaining: allItems.length };
    }

    syncInFlight = true;
    emitEvent('mqws:sync-started', { count: activeItems.length });

    try {
      if (!csrfToken) {
        await refreshSession().catch(() => null);
      }
      const totals = await runSyncChunks(activeItems);
      const remaining = await getPendingCount();
      const summary = {
        ok: !totals.offlineAborted && totals.failed === 0,
        offline: totals.offlineAborted,
        error: totals.lastError || undefined,
        synced: totals.synced,
        duplicates: totals.duplicates,
        failed: totals.failed,
        quarantined: totals.quarantined,
        remaining,
        pendingCount: remaining,
        results: totals.results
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
    get storageWarning() {
      return storageWarning;
    },
    isOnline,
    setSession,
    clearSession,
    refreshSession,
    get,
    post,
    patch,
    del,
    enqueueOffline,
    getPendingCount,
    getPendingItems,
    getQueueStats,
    removePendingItem,
    retryQuarantinedItem,
    clearQuarantined,
    syncNow
  };

  global.MQWS_API = api;
})(typeof window !== 'undefined' ? window : globalThis);

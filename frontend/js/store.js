/**
 * Pure logic: data shaping, search, local cache and the background sync queue.
 * No DOM / React in here so it stays small and testable.
 */
(function (root) {
  'use strict';

  var K = {
    cache: 'cm_cache_v1',
    status: 'cm_status_v1',
    queue: 'cm_queue_v1',
    key: 'cm_key_v1',
    size: 'cm_pagesize_v1'
  };

  function ls() { try { return root.localStorage; } catch (e) { return null; } }
  function read(s, k, fb) {
    try { var v = s && s.getItem(k); return v ? JSON.parse(v) : fb; } catch (e) { return fb; }
  }
  function write(s, k, v) {
    try { if (s) s.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }

  /* ---------- normalisation (must match Code.gs) ---------- */
  function norm(v) { return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function makeKey(name, mobile) { return norm(name) + '|' + norm(mobile); }
  function normStatus(s) {
    var t = String(s || '').trim().toLowerCase();
    return t === 'present' ? 'Present' : t === 'absent' ? 'Absent' : '';
  }

  /* ---------- shape server payload ---------- */
  function buildCandidates(p) {
    var meta = p.meta || {}, rows = p.rows || [];
    var list = new Array(rows.length), statuses = {};
    for (var i = 0; i < rows.length; i++) {
      var id = rows[i][0], v = rows[i][1];
      var rawName = meta.name >= 0 ? v[meta.name] : '';
      var mobile = meta.mobile >= 0 ? v[meta.mobile] : '';
      var hay = [];
      for (var c = 0; c < v.length; c++) {
        if (c !== meta.internal && v[c] !== '') hay.push(v[c]);
      }
      list[i] = {
        id: id,
        v: v,
        name: rawName || (meta.name >= 0 ? '' : v[0]) || '',
        mobile: mobile || '',
        district: meta.district >= 0 ? v[meta.district] : '',
        key: makeKey(rawName, mobile),
        hay: hay.join(' ').toLowerCase(),
        digits: String(mobile || '').replace(/\D/g, '')
      };
      statuses[id] = meta.internal >= 0 ? normStatus(v[meta.internal]) : '';
    }
    return { headers: p.headers || [], meta: meta, list: list, statuses: statuses };
  }

  /* ---------- search: every word must match somewhere ---------- */
  function tokenize(q) {
    var t = String(q || '').trim().toLowerCase();
    return t ? t.split(/\s+/) : [];
  }
  function matches(c, tokens) {
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (c.hay.indexOf(t) > -1) continue;
      if (c.digits && /^\d+$/.test(t) && c.digits.indexOf(t) > -1) continue;
      return false;
    }
    return true;
  }
  function search(list, tokens) {
    if (!tokens.length) return list;
    var out = [];
    for (var i = 0; i < list.length; i++) if (matches(list[i], tokens)) out.push(list[i]);
    return out;
  }

  /* ---------- local cache (instant paint on repeat visits) ---------- */
  function saveCache(payload, statuses) {
    var s = ls();
    write(s, K.cache, { headers: payload.headers, meta: payload.meta, rows: payload.rows, ts: payload.ts || Date.now() });
    write(s, K.status, statuses || {});
  }
  function saveStatuses(statuses) { write(ls(), K.status, statuses); }

  function loadLocal() {
    var s = ls();
    var cache = read(s, K.cache, null);
    if (!cache || !cache.rows) return null;
    var built = buildCandidates(cache);
    var saved = read(s, K.status, {});
    var statuses = {};
    for (var i = 0; i < built.list.length; i++) {
      var id = built.list[i].id;
      statuses[id] = saved[id] !== undefined ? saved[id] : built.statuses[id];
    }
    var q = read(s, K.queue, []);
    for (var j = 0; j < q.length; j++) if (statuses[q[j].row] !== undefined) statuses[q[j].row] = q[j].status;
    return {
      data: { headers: built.headers, meta: built.meta, list: built.list },
      statuses: statuses,
      server: built.statuses,
      ts: cache.ts
    };
  }

  /* ---------- access key / prefs ---------- */
  function getKey() { return read(ls(), K.key, '') || ''; }
  function setKey(k) { write(ls(), K.key, k); }
  function getPageSize(def) { var n = read(ls(), K.size, def); return [25, 50, 100].indexOf(n) > -1 ? n : def; }
  function setPageSize(n) { write(ls(), K.size, n); }

  /* ---------- background sync queue ----------
   * - Click is applied to the UI instantly (optimistic) and queued.
   * - One request in flight at a time; everything queued meanwhile goes in the
   *   next batch, so rapid taps never pile up parallel requests on Apps Script.
   * - Survives reloads (localStorage) and retries with back-off when offline.
   */
  function createQueue(o) {
    var storage = o.storage || ls();
    var q = {}, seq = 0, inflight = false, retries = 0, timer = null, failing = false, authBlocked = false;

    var saved = read(storage, K.queue, []);
    for (var i = 0; i < saved.length; i++) { saved[i].seq = ++seq; q[saved[i].row] = saved[i]; }

    function size() { return Object.keys(q).length; }
    function persist() { write(storage, K.queue, Object.keys(q).map(function (k) { return q[k]; })); }
    function emit() { o.onChange({ pending: size(), syncing: inflight, failing: failing }); }

    function schedule(ms) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { timer = null; flush(); }, ms);
    }

    function flush() {
      if (inflight || authBlocked || !size()) return;
      if (o.isOnline && !o.isOnline()) { failing = true; emit(); return; }
      inflight = true; failing = false; emit();

      var batch = Object.keys(q).slice(0, 100).map(function (k) { return q[k]; });
      var payload = batch.map(function (b) { return { row: b.row, key: b.key, status: b.status }; });

      o.send(payload).then(function (res) {
        retries = 0;
        var byId = {};
        batch.forEach(function (b) { byId[b.row] = b; });
        (res.results || []).forEach(function (r) {
          var sent = byId[r.id], cur = q[r.id];
          if (!sent || !cur || cur.seq !== sent.seq) return; // user changed it again meanwhile
          delete q[r.id];
          if (!r.ok && o.onReject) o.onReject(r.id, r.error, sent);
        });
        inflight = false; persist(); emit();
        if (size()) flush();
      }, function (err) {
        inflight = false; failing = true;
        if (err && err.code === 'UNAUTHORIZED') {
          authBlocked = true;
          if (o.onAuth) o.onAuth();
        } else {
          retries++;
          schedule(Math.min(1000 * Math.pow(2, retries - 1), 15000));
        }
        persist(); emit();
      });
    }

    return {
      add: function (item) {
        item.seq = ++seq; q[item.row] = item;
        persist();
        if (timer) { clearTimeout(timer); timer = null; } // user action: try right now
        emit(); flush();
      },
      has: function (row) { return !!q[row]; },
      size: size,
      flush: flush,
      resume: function () { authBlocked = false; retries = 0; flush(); },
      snapshot: function () { return { pending: size(), syncing: inflight, failing: failing }; }
    };
  }

  var CM = {
    K: K, norm: norm, makeKey: makeKey, normStatus: normStatus,
    buildCandidates: buildCandidates, tokenize: tokenize, matches: matches, search: search,
    saveCache: saveCache, saveStatuses: saveStatuses, loadLocal: loadLocal,
    getKey: getKey, setKey: setKey, getPageSize: getPageSize, setPageSize: setPageSize,
    createQueue: createQueue
  };
  root.CM = CM;
  if (typeof module !== 'undefined' && module.exports) module.exports = CM;
})(typeof window !== 'undefined' ? window : globalThis);

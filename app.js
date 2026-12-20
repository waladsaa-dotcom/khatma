/* ختمة — group Quran khatma. Vanilla JS, no build step. */
(function () {
  'use strict';
  var CFG = window.KHATMA_CONFIG || { projectId: '', apiKey: '' };
  var Q = window.QURAN;
  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');

  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  var state = {
    device: LS.get('kh_device', null),
    name: LS.get('kh_name', ''),
    rooms: LS.get('kh_rooms', []),
    code: LS.get('kh_active', ''),
    room: null,
    view: 'home',
    loading: false,
    error: '',
    timer: null,
    offline: !CFG.projectId
  };

  function save() {
    LS.set('kh_name', state.name);
    LS.set('kh_rooms', state.rooms);
    LS.set('kh_active', state.code);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ar(n) {
    return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; });
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.hidden = true; }, 2600);
  }
  function initials(name) { return (name || '؟').trim().charAt(0); }
  function svgFlame(on) {
    var c = on ? '#c9a227' : '#8fa39a';
    return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<path d="M12 3c2.6 3.1 4 5.3 4 7.6 0 1.2-.5 2.2-1.3 2.9.2-1.6-.6-2.9-1.9-3.9.5 2.4-.4 3.7-1.7 4.9-1 .9-1.6 1.9-1.6 3.1 0 1.5 1.1 2.6 2.5 2.9-2.6.6-5-1.2-5-4.1 0-1.7.8-3 1.9-4.3C10.9 10.2 12 7.2 12 3z" fill="' + c + '"/>' +
      '</svg>';
  }

  /* ---------- Firestore REST (no auth; rules allow the khatma collections) ---------- */
  function fsUrl(path) {
    return 'https://firestore.googleapis.com/v1/projects/' + CFG.projectId +
      '/databases/(default)/documents' + path +
      (path.indexOf('?') >= 0 ? '&' : '?') + 'key=' + CFG.apiKey;
  }
  function toValue(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'string') return { stringValue: v };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (v instanceof Date) return { timestampValue: v.toISOString() };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
    var f = {};
    Object.keys(v).forEach(function (k) { f[k] = toValue(v[k]); });
    return { mapValue: { fields: f } };
  }
  function fromValue(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('integerValue' in v) return parseInt(v.integerValue, 10);
    if ('doubleValue' in v) return v.doubleValue;
    if ('timestampValue' in v) return v.timestampValue;
    if ('nullValue' in v) return null;
    if ('mapValue' in v) {
      var o = {}, f = (v.mapValue.fields || {});
      Object.keys(f).forEach(function (k) { o[k] = fromValue(f[k]); });
      return o;
    }
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
    return null;
  }
  function fromDoc(doc) {
    if (!doc || !doc.fields) return null;
    var o = { _id: (doc.name || '').split('/').pop() };
    Object.keys(doc.fields).forEach(function (k) { o[k] = fromValue(doc.fields[k]); });
    return o;
  }

  var Store = {
    ready: function () { return !!(CFG.projectId && CFG.apiKey); },
    getRoom: function (code) {
      if (!Store.ready()) return Promise.resolve(localStore.get(code));
      return fetch(fsUrl('/khatma/' + code), { cache: 'no-store' }).then(function (r) {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error('net');
        return r.json().then(fromDoc);
      });
    },
    createRoom: function (code, doc) {
      if (!Store.ready()) { localStore.set(code, doc); return Promise.resolve(doc); }
      var fields = {};
      Object.keys(doc).forEach(function (k) { fields[k] = toValue(doc[k]); });
      return fetch(fsUrl('/khatma?documentId=' + encodeURIComponent(code)), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fields })
      }).then(function (r) {
        if (!r.ok) throw new Error('net');
        return r.json().then(fromDoc);
      });
    },
    patch: function (code, paths, values) {
      if (!Store.ready()) { var d = localStore.get(code) || {}; paths.forEach(function (p, i) { setPath(d, p, values[i]); }); localStore.set(code, d); return Promise.resolve(d); }
      var fields = {};
      paths.forEach(function (p, i) { mergeFields(fields, pathFragment(p, toValue(values[i]))); });
      var mask = paths.map(function (p) { return 'updateMask.fieldPaths=' + encodeURIComponent(maskPath(p)); }).join('&');
      return fetch(fsUrl('/khatma/' + code + '?' + mask), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fields })
      }).then(function (r) {
        if (!r.ok) throw new Error('net');
        return r.json().then(fromDoc);
      });
    },
    countDevices: function () {
      if (!Store.ready()) return Promise.resolve(null);
      var body = {
        structuredAggregationQuery: {
          structuredQuery: {
            from: [{ collectionId: 'visits' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'at' },
                op: 'GREATER_THAN_OR_EQUAL',
                value: { timestampValue: CFG.countFrom || '2026-12-20T12:10:00Z' }
              }
            }
          },
          aggregations: [{ alias: 'total', count: {} }]
        }
      };
      return fetch('https://firestore.googleapis.com/v1/projects/' + CFG.projectId +
        '/databases/(default)/documents:runAggregationQuery?key=' + CFG.apiKey, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j) return null;
        var row = (j[0] && j[0].result) || {};
        return row.aggregateFields && row.aggregateFields.total ? parseInt(row.aggregateFields.total.integerValue, 10) : null;
      }).catch(function () { return null; });
    },
    registerVisit: function () {
      if (!Store.ready() || LS.get('kh_visit_sent', false)) return Promise.resolve();
      LS.set('kh_visit_sent', true);
      var fields = { at: toValue(new Date()) };
      return fetch(fsUrl('/visits?documentId=' + encodeURIComponent(state.device)), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: fields })
      }).catch(function () {});
    }
  };

  function pathFragment(path, value) {
    var parts = path.split('.'), node = value;
    for (var i = parts.length - 1; i >= 0; i--) {
      var f = {}; f[parts[i]] = node;
      node = { mapValue: { fields: f } };
    }
    return node.mapValue.fields;
  }
  function mergeFields(dst, src) {
    Object.keys(src).forEach(function (k) {
      if (!dst[k]) { dst[k] = src[k]; return; }
      var a = dst[k].mapValue && dst[k].mapValue.fields;
      var b = src[k].mapValue && src[k].mapValue.fields;
      if (a && b) mergeFields(a, b); else dst[k] = src[k];
    });
  }
  function maskPath(path) {
    return path.split('.').map(function (seg) {
      return /^[A-Za-z_][A-Za-z0-9_]*$/.test(seg) ? seg : '`' + seg + '`';
    }).join('.');
  }
  function setPath(obj, path, val) {
    var parts = path.split('.'), cur = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    if (val === null) delete cur[parts[parts.length - 1]];
    else cur[parts[parts.length - 1]] = val;
  }

  var localStore = {
    all: function () { return LS.get('kh_db', {}); },
    get: function (code) { return this.all()[code] || null; },
    set: function (code, doc) { var d = this.all(); d[code] = doc; LS.set('kh_db', d); }
  };

  /* ---------- helpers ---------- */
  function code6() {
    var A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', s = '';
    var buf = new Uint32Array(6);
    (window.crypto || window.msCrypto).getRandomValues(buf);
    for (var i = 0; i < 6; i++) s += A[buf[i] % A.length];
    return s;
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function dayDiff(a, b) { return Math.round((b - a) / 86400000); }
  function juzOf(n) { return Q.juz[n - 1]; }
  function shareLink(code) {
    var base = location.origin + location.pathname.replace(/index\.html$/, '');
    return base + '#k=' + code;
  }
  function wurdeFor(room) {
    var pace = room.pace || 30;
    var start = new Date(room.start || room.created || Date.now());
    var s = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    var n = new Date(); var t = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    var day = Math.max(0, dayDiff(s, t));
    var per = 30 / pace;
    var first = Math.floor(day * per) + 1;
    var last = Math.min(30, Math.floor((day + 1) * per));
    if (first > 30) return { done: true, day: day, first: 30, last: 30 };
    return { done: false, day: day, first: first, last: Math.max(first, last) };
  }
  function wirdKey(code) { return 'kh_wird_' + code; }
  function wirdState(code) { return LS.get(wirdKey(code), { days: {}, streak: 0 }); }
  function checkWird(code) {
    var w = wirdState(code);
    w.days[today()] = true;
    var streak = 0, d = new Date();
    for (;;) {
      var k = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      if (w.days[k]) { streak++; d.setDate(d.getDate() - 1); } else break;
    }
    w.streak = streak;
    LS.set(wirdKey(code), w);
    return w;
  }

  /* ---------- rendering ---------- */
  function render() {
    if (!state.name) return viewOnboarding();
    if (state.view === 'create') return viewCreate();
    if (state.view === 'join') return viewJoin();
    if (state.view === 'room' && state.room) return viewRoom();
    return viewHome();
  }

  function viewOnboarding() {
    app.innerHTML =
      '<section class="card hero">' +
        '<div class="eyebrow">ختمة جماعية</div>' +
        '<h1>اقرأ القرآن مع أهلك وأصحابك</h1>' +
        '<p class="sub">وزّعوا الأجزاء الثلاثين بينكم، وشوفوا الختمة بتكبر مع بعض. ورد يومي وسلسلة أيام تحفّزك.</p>' +
      '</section>' +
      '<section class="card">' +
        '<div class="field"><label for="nm">اسمك (يظهر لأعضاء الختمة)</label>' +
        '<input id="nm" type="text" maxlength="24" placeholder="مثال: زياد" value="' + esc(state.name) + '"></div>' +
        '<button class="btn btn-primary btn-wide" id="go">ابدأ</button>' +
        '<p class="small muted" style="margin:12px 0 0">بلا حساب، بلا رقم، بلا إعلانات. اسمك وتقدمك محفوظان على جهازك.</p>' +
      '</section>';
    var inp = document.getElementById('nm');
    var go = function () {
      var v = (inp.value || '').trim();
      if (v.length < 2) { inp.focus(); toast('اكتب اسمك'); return; }
      state.name = v; save();
      if (state.pendingCode) { var c = state.pendingCode; state.pendingCode = ''; openRoom(c, true); return; }
      state.view = 'home'; render();
    };
    document.getElementById('go').addEventListener('click', go);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    inp.focus();
  }

  function viewHome() {
    var rooms = state.rooms || [];
    var active = state.code && state.room;
    var html = '';
    if (active) {
      var room = state.room;
      var done = countDone(room);
      var w = wurdeFor(room);
      var ws = wirdState(state.code);
      var todayDone = !!ws.days[today()];
      html += '<section class="card gold">' +
        '<div class="bar-top"><div><div class="small muted">الختمة الحالية</div><h2 style="margin:2px 0 0">' + esc(room.name || 'ختمة') + '</h2></div>' +
        '<div class="chip gold">' + ar(done) + ' / ٣٠ جزء</div></div>' +
        '<div class="bar gold"><i style="width:' + Math.round(done / 30 * 100) + '%"></i></div>' +
        '<div class="sep"></div>' +
        '<div class="bar-top"><div><div class="small muted">ورد اليوم</div><h3 style="margin:2px 0 0">' +
          (w.done ? 'خلصت الختمة' : (w.first === w.last ? 'الجزء ' + ar(w.first) : 'الأجزاء ' + ar(w.first) + '–' + ar(w.last))) +
        '</h3><div class="small muted">' + (w.done ? '' : 'صفحات ' + ar(juzOf(w.first).page) + '–' + ar(juzOf(w.last).pageEnd)) + '</div></div>' +
        '<div class="streak"><div class="flame">' + svgFlame(ws.streak > 0) + '</div><div class="center"><div class="big-num" style="font-size:22px">' + ar(ws.streak) + '</div><div class="small muted">يوم متتابع</div></div></div></div>' +
        '<div class="row" style="margin-top:14px">' +
          (todayDone
            ? '<button class="btn btn-ghost btn-wide" disabled>تم ورد اليوم ✓</button>'
            : '<button class="btn btn-primary btn-wide" id="wird-done">خلصت ورد النهارده</button>') +
        '</div>' +
        '<div class="row" style="margin-top:10px"><button class="btn btn-ghost btn-wide" id="open-room">افتح الختمة</button></div>' +
      '</section>';
    } else {
      html += '<section class="card hero"><div class="eyebrow">ختمة جماعية</div><h1>ابدأ ختمة مع أهلك وأصحابك</h1>' +
        '<p class="sub">اختاروا الأجزاء اللي هتقرأوها، وتابعوا التقدم كله في مكان واحد.</p></section>';
    }
    html += '<div class="row" style="margin:0 0 10px">' +
      '<button class="btn btn-primary" id="new">ختمة جديدة</button>' +
      '<button class="btn btn-ghost" id="join">انضم بكود</button></div>' +
      '<div class="row" style="margin:0 0 14px"><button class="btn btn-ghost btn-wide" id="open-k">انضم للختمة المفتوحة — أي حد يقرأ جزء</button></div>';

    if (rooms.length) {
      html += '<section class="card flat"><h3>ختماتي</h3><div class="list">';
      rooms.forEach(function (c) {
        var r = (state.room && state.room._id === c) ? state.room : null;
        html += '<div class="item" data-open="' + esc(c) + '"><div><div class="t">' + (r ? esc(r.name || 'ختمة') : 'ختمة ' + esc(c)) + '</div>' +
          '<div class="s">' + (r ? ar(countDone(r)) + ' من ٣٠ جزء' : 'اضغط للفتح') + '</div></div><div class="chip">' + esc(c) + '</div></div>';
      });
      html += '</div></section>';
    }
    html += '<section class="card flat"><h3>إزاي بتشتغل؟</h3>' +
      '<p class="small muted" style="margin:0">١. اعمل ختمة واختار المدة (شهر، أسبوعين، ١٠ أيام، أو شهرين).<br>' +
      '٢. ابعت الكود لأصحابك، وكل واحد يختار جزء أو أكتر.<br>' +
      '٣. لما تخلص جزء علّم عليه، والتقدم بيظهر للكل.<br>' +
      '٤. التطبيق بيقولك ورد اليوم وسلسلة أيامك.</p></section>';
    app.innerHTML = html;

    var bind = function (id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    bind('new', function () { state.view = 'create'; render(); });
    bind('open-k', function () { openOpen(); });
    bind('join', function () { state.view = 'join'; render(); });
    bind('open-room', function () { state.view = 'room'; render(); });
    bind('wird-done', function () {
      var w = checkWird(state.code);
      toast('بارك الله فيك — ' + ar(w.streak) + ' يوم متتابع');
      render();
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-open]'), function (el) {
      el.addEventListener('click', function () { openRoom(el.getAttribute('data-open')); });
    });
  }

  function viewCreate() {
    app.innerHTML =
      '<section class="card"><h2>ختمة جديدة</h2>' +
      '<p class="small muted">اختار اسم الختمة والمدة، وهنطلعلك كود تبعته لأصحابك.</p>' +
      '<div class="field"><label for="rn">اسم الختمة</label><input id="rn" type="text" maxlength="40" placeholder="مثال: ختمة العيلة" value="ختمة ' + esc(state.name) + '"></div>' +
      '<div class="field"><label for="pc">المدة</label><select id="pc">' +
        '<option value="30">شهر — جزء كل يوم</option>' +
        '<option value="15">أسبوعين — جزئين كل يوم</option>' +
        '<option value="10">١٠ أيام — ٣ أجزاء كل يوم</option>' +
        '<option value="60">شهرين — نص جزء كل يوم</option>' +
      '</select></div>' +
      '<div class="row"><button class="btn btn-primary" id="mk">اعمل الختمة</button><button class="btn btn-ghost" id="back">رجوع</button></div>' +
      '</section>';
    document.getElementById('back').addEventListener('click', function () { state.view = 'home'; render(); });
    document.getElementById('mk').addEventListener('click', function () {
      var name = (document.getElementById('rn').value || '').trim() || 'ختمة';
      var pace = parseInt(document.getElementById('pc').value, 10) || 30;
      var code = code6();
      var now = new Date();
      var doc = {
        name: name, pace: pace, created: now, start: now, closed: false,
        members: {}, juz: {}
      };
      doc.members[state.device] = { name: state.name, at: now };
      state.loading = true;
      Store.createRoom(code, doc).then(function (r) {
        state.loading = false;
        state.code = code; state.room = r || doc; state.room._id = code;
        if (state.rooms.indexOf(code) < 0) state.rooms.unshift(code);
        save(); state.view = 'room'; render();
        toast('اتعملت الختمة — الكود ' + code);
      }).catch(function () {
        state.loading = false;
        doc._id = code; doc.local = true;
        localStore.set(code, doc);
        state.code = code; state.room = doc;
        if (state.rooms.indexOf(code) < 0) state.rooms.unshift(code);
        save(); state.view = 'room'; render();
        toast('اتعملت على جهازك — المزامنة مش متاحة دلوقتي');
      });
    });
  }

  function viewJoin() {
    app.innerHTML =
      '<section class="card"><h2>انضم لختمة</h2>' +
      '<p class="small muted">اكتب الكود اللي وصلك من صاحب الختمة.</p>' +
      '<div class="field"><label for="cd">كود الختمة</label><input id="cd" type="text" maxlength="8" placeholder="ABC123" style="letter-spacing:.3em;text-align:center;direction:ltr;font-size:22px"></div>' +
      '<div class="row"><button class="btn btn-primary" id="jn">انضم</button><button class="btn btn-ghost" id="back">رجوع</button></div></section>';
    document.getElementById('back').addEventListener('click', function () { state.view = 'home'; render(); });
    var inp = document.getElementById('cd');
    inp.focus();
    var go = function () {
      var code = (inp.value || '').trim().toUpperCase();
      if (code.length < 4) { toast('الكود ناقص'); return; }
      openRoom(code, true);
    };
    document.getElementById('jn').addEventListener('click', go);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  }

  function openOpen() {
    var code = 'OPEN01';
    Store.getRoom(code).then(function (room) {
      if (room) {
        room._id = code; state.room = room; state.code = code;
        if (state.rooms.indexOf(code) < 0) state.rooms.unshift(code);
        save(); state.view = 'room'; render();
        if (!(room.members && room.members[state.device])) {
          Store.patch(code, ['members.' + state.device], [{ name: state.name, at: new Date() }]).catch(function () {});
        }
        return;
      }
      var now = new Date();
      var doc = { name: 'الختمة المفتوحة', pace: 30, created: now, start: now, closed: false, members: {}, juz: {} };
      doc.members[state.device] = { name: state.name, at: now };
      Store.createRoom(code, doc).then(function (r) {
        state.code = code; state.room = r || doc; state.room._id = code;
        if (state.rooms.indexOf(code) < 0) state.rooms.unshift(code);
        save(); state.view = 'room'; render();
      }).catch(function () {
        Store.getRoom(code).then(function (r2) {
          if (r2) {
            r2._id = code; state.room = r2; state.code = code;
            if (state.rooms.indexOf(code) < 0) state.rooms.unshift(code);
            save(); state.view = 'room'; render();
            Store.patch(code, ['members.' + state.device], [{ name: state.name, at: new Date() }]).catch(function () {});
            return;
          }
          doc._id = code; doc.local = true; localStore.set(code, doc);
          state.code = code; state.room = doc;
          if (state.rooms.indexOf(code) < 0) state.rooms.unshift(code);
          save(); state.view = 'room'; render();
          toast('الختمة دي على جهازك بس — المزامنة مش متاحة دلوقتي');
        }).catch(function () {
          doc._id = code; doc.local = true; localStore.set(code, doc);
          state.code = code; state.room = doc;
          if (state.rooms.indexOf(code) < 0) state.rooms.unshift(code);
          save(); state.view = 'room'; render();
        });
      });
    }).catch(function () { toast('مش قادر أفتح الختمة دلوقتي'); });
  }
  function openRoom(code, joining) {
    state.loading = true;
    Store.getRoom(code).then(function (room) {
      state.loading = false;
      if (!room) { toast('مفيش ختمة بالكود ده'); state.view = 'home'; render(); return; }
      room._id = code;
      state.room = room; state.code = code;
      if (state.rooms.indexOf(code) < 0) state.rooms.unshift(code);
      save();
      state.view = 'room'; render();
      if (joining && !(room.members && room.members[state.device])) {
        Store.patch(code, ['members.' + state.device], [{ name: state.name, at: new Date() }]).catch(function () {});
      }
    }).catch(function () {
      state.loading = false;
      toast('مش قادر أفتح الختمة — اتأكد من النت');
    });
  }

  function countDone(room) {
    var j = room.juz || {}, n = 0;
    Object.keys(j).forEach(function (k) { if (j[k] && j[k].done) n++; });
    return n;
  }
  function countFor(room, device) {
    var j = room.juz || {}, n = 0;
    Object.keys(j).forEach(function (k) { if (j[k] && j[k].d === device && j[k].done) n++; });
    return n;
  }

  function viewRoom() {
    var room = state.room, code = state.code;
    var juz = room.juz || {};
    var done = countDone(room);
    var w = wurdeFor(room);
    var html = '<section class="card">' +
      '<div class="bar-top"><div><div class="small muted">كود الختمة</div><h2 style="margin:2px 0 0">' + esc(room.name || 'ختمة') + '</h2></div>' +
      '<div class="chip">' + esc(code) + '</div></div>' +
      (room.local ? '<p class="note" style="margin:10px 0 0">الختمة دي على جهازك بس — المزامنة مع الأعضاء مش متاحة دلوقتي.</p>' : '') +
      '<div class="bar-top" style="margin-top:12px"><span class="small muted">' + ar(done) + ' من ٣٠ جزء خلصوا</span><span class="small muted">' + ar(Math.round(done / 30 * 100)) + '٪</span></div>' +
      '<div class="bar"><i style="width:' + Math.round(done / 30 * 100) + '%"></i></div>' +
      '<div class="tiles" id="tiles">';
    for (var i = 1; i <= 30; i++) {
      var cell = juz[i];
      var cls = 'tile', who = '';
      if (cell && cell.done) { cls += ' done'; who = cell.n || ''; }
      else if (cell && cell.d) { cls += (cell.d === state.device ? ' mine' : ' other'); who = cell.n || ''; }
      else { cls += ' free'; }
      var label = cell && cell.d && cell.d !== state.device ? initials(cell.n) : ar(i);
      html += '<button class="' + cls + '" data-j="' + i + '" title="الجزء ' + ar(i) + (cell && cell.n ? ' — ' + esc(cell.n) : '') + '">' + label + (who ? '<span class="who">' + esc(who.slice(0, 8)) + '</span>' : '') + '</button>';
    }
    html += '</div>' +
      '<p class="small muted" style="margin:6px 0 0">اضغط على جزء فاضي تحجزه، واضغط تاني لما تخلصه.</p>' +
      '<div class="sep"></div>' +
      '<div class="row"><button class="btn btn-primary btn-sm" id="share">ابعت الكود</button>' +
      '<button class="btn btn-ghost btn-sm" id="copy">انسخ الكود</button>' +
      '<button class="btn btn-ghost btn-sm" id="back">رجوع</button></div>' +
      '</section>';

    var mem = room.members || {};
    var keys = Object.keys(mem);
    html += '<section class="card flat"><h3>الأعضاء (' + ar(keys.length) + ')</h3><div class="members">';
    if (!keys.length) html += '<p class="small muted" style="margin:0">لسه محدش انضم — ابعت الكود لأصحابك.</p>';
    keys.forEach(function (k) {
      var m = mem[k] || {};
      html += '<div class="member"><div class="nm"><div class="avatar">' + esc(initials(m.name)) + '</div><div>' + esc(m.name || 'عضو') + (k === state.device ? ' <span class="small muted">(أنت)</span>' : '') + '</div></div>' +
        '<div class="cnt">' + ar(countFor(room, k)) + ' جزء</div></div>';
    });
    html += '</div></section>';

    if (done >= 30) {
      html += '<section class="card gold done-burst"><h2>تمت الختمة</h2><p>تقبّل الله منكم جميعًا. اللهم اجعله في ميزان حسناتكم.</p>' +
        '<div class="row" style="justify-content:center"><button class="btn btn-gold" id="newk">ختمة جديدة</button></div></section>';
    }
    app.innerHTML = html;

    var bind = function (id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    bind('back', function () { state.view = 'home'; render(); });
    bind('newk', function () { state.view = 'create'; render(); });
    bind('copy', function () {
      if (navigator.clipboard) navigator.clipboard.writeText(code).then(function () { toast('اتنسخ'); });
      else toast('الكود: ' + code);
    });
    bind('share', function () {
      var text = 'تعالى نعمل ختمة قرآن مع بعض: «' + (room.name || 'ختمة') + '»\nكود الختمة: ' + code + '\n' + shareLink(code);
      if (navigator.share) navigator.share({ title: 'ختمة', text: text }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('اتنسخ الكلام'); });
      else toast(code);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-j]'), function (el) {
      el.addEventListener('click', function () { toggleJuz(parseInt(el.getAttribute('data-j'), 10)); });
    });
  }

  function toggleJuz(n) {
    var room = state.room, code = state.code;
    var cell = (room.juz || {})[n];
    var path = 'juz.' + n;
    if (!cell || !cell.d) {
      var val = { d: state.device, n: state.name, at: new Date().toISOString(), done: false };
      Store.patch(code, [path], [val]).then(function (r) { if (r) { state.room = r; } else { state.room.juz = state.room.juz || {}; state.room.juz[n] = val; } render(); })
        .catch(function () { state.room.juz = state.room.juz || {}; state.room.juz[n] = val; state.room.local = true; toast('اتحفظ على جهازك — مفيش اتصال'); render(); });
    } else if (cell.d === state.device) {
      if (!cell.done) {
        var v2 = { d: state.device, n: state.name, at: cell.at, done: true };
        Store.patch(code, [path], [v2]).then(function (r) { if (r) state.room = r; else { state.room.juz[n] = v2; } toast('بارك الله فيك'); render(); })
          .catch(function () { state.room.juz[n] = v2; state.room.local = true; toast('بارك الله فيك — اتحفظ على جهازك'); render(); });
      } else {
        Store.patch(code, [path], [null]).then(function (r) { if (r) state.room = r; else { delete state.room.juz[n]; } render(); })
          .catch(function () { toast('مش قادر أحفظ'); });
      }
    } else {
      toast('الجزء ده محجوز لـ ' + (cell.n || 'عضو تاني'));
    }
  }

  /* ---------- settings ---------- */
  function openSettings() {
    var m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = '<div class="sheet"><h3>إعدادات</h3>' +
      '<div class="field"><label for="sn">اسمك</label><input id="sn" type="text" maxlength="24" value="' + esc(state.name) + '"></div>' +
      '<div class="row"><button class="btn btn-primary btn-sm" id="sv">حفظ</button><button class="btn btn-ghost btn-sm" id="cl">إغلاق</button></div>' +
      '<div class="sep"></div>' +
      '<p class="small muted" style="margin:0">ختمة مجاني بالكامل: بلا إعلانات، بلا مشتريات، بلا أصوات، وبلا حساب. اسمك وتقدّمك في الورد محفوظان على جهازك، وتقدّم الختمة المشترك محفوظ على سيرفر مجاني عشان الأعضاء يشوفوه.</p>' +
      '<p class="small muted" style="margin:10px 0 0">آيات وأجزاء القرآن في التطبيق من بيانات موثقة (Tanzil / Quran.com) — بدون أي تعديل.</p>' +
      '</div>';
    document.body.appendChild(m);
    var close = function () { m.remove(); };
    m.addEventListener('click', function (e) { if (e.target === m) close(); });
    m.querySelector('#cl').addEventListener('click', close);
    m.querySelector('#sv').addEventListener('click', function () {
      var v = (m.querySelector('#sn').value || '').trim();
      if (v.length >= 2) { state.name = v; save(); }
      close(); render();
    });
  }

  /* ---------- boot ---------- */
  document.getElementById('nav-settings').addEventListener('click', openSettings);
  var shareApp = document.getElementById('share-app');
  if (shareApp) shareApp.addEventListener('click', function (e) {
    e.preventDefault();
    var url = 'https://waladsaa-dotcom.github.io/khatma/';
    var text = 'جرّب «ختمة» — اقرأ القرآن مع أهلك وأصحابك، وزّعوا الأجزاء وتابعوا الختمة مع بعض:\n' + url;
    if (navigator.share) navigator.share({ title: 'ختمة', text: text }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('اتنسخ الرابط'); });
    else toast(url);
  });

  (function route() {
    var h = location.hash || '';
    var m = h.match(/#k=([A-Z0-9]{4,8})/i);
    if (m) {
      var c = m[1].toUpperCase();
      if (!state.name) { state.pendingCode = c; }
      else { openRoom(c, true); }
    }
  })();

  if (!state.device) {
    state.device = 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    LS.set('kh_device', state.device);
  }
  Store.registerVisit();
  Store.countDevices().then(function (n) {
    var el = document.getElementById('devcount');
    if (n && el) { el.hidden = false; el.textContent = 'فتحوا التطبيق: ' + ar(n); }
  });

  if (state.code && state.name) {
    Store.getRoom(state.code).then(function (r) {
      if (r) { r._id = state.code; state.room = r; }
      render();
    }).catch(render);
  } else {
    render();
  }

  // gentle refresh while a room is open
  setInterval(function () {
    if (state.view === 'room' && state.code && document.visibilityState === 'visible') {
      Store.getRoom(state.code).then(function (r) { if (r) { r._id = state.code; state.room = r; render(); } }).catch(function () {});
    }
  }, 15000);
})();

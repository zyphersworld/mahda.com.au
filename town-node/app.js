/* town-node front end. Plain script, no build step, no libraries.
   Works on old phones: no modules, no optional chaining in hot paths. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var SVG = 'http://www.w3.org/2000/svg';
  var state = { town: null, messages: [], notices: [], es: null, connected: false };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(tag, attrs) {
    var e = document.createElementNS(SVG, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function timeText(t) {
    var d = new Date(t);
    var today = new Date().toDateString() === d.toDateString();
    var hm = d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
    return today ? hm : d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + hm;
  }
  function telHref(ph) { return 'tel:' + String(ph).replace(/[^0-9+]/g, ''); }
  function deviceId() {
    var id = localStorage.getItem('tn-device');
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('tn-device', id);
    }
    return id;
  }

  /* ---------- tabs ---------- */
  function showTab(name) {
    var buttons = document.querySelectorAll('.tabs button');
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute('data-tab') === name;
      buttons[i].setAttribute('aria-selected', on ? 'true' : 'false');
      $('tab-' + buttons[i].getAttribute('data-tab')).hidden = !on;
    }
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  }

  /* ---------- connection status ---------- */
  function setStatus(kind, text) {
    var s = $('link-status');
    s.className = 'status status-' + kind;
    s.textContent = text;
  }

  /* ---------- chat ---------- */
  function renderMessage(m) {
    var li = el('li', 'msg');
    li.id = 'm-' + m.id;
    var head = el('p', 'msg-head');
    head.appendChild(el('strong', null, m.name));
    head.appendChild(el('time', null, timeText(m.t)));
    li.appendChild(head);
    li.appendChild(el('p', 'msg-text', m.text));
    return li;
  }
  function renderMessages() {
    var list = $('messages');
    list.textContent = '';
    if (!state.messages.length) list.appendChild(el('li', 'empty', 'No messages yet. Say hello.'));
    for (var i = 0; i < state.messages.length; i++) list.appendChild(renderMessage(state.messages[i]));
    list.scrollTop = list.scrollHeight;
  }
  function renderNotices() {
    var list = $('notices');
    list.textContent = '';
    if (!state.notices.length) { list.appendChild(el('li', 'empty', 'No notices.')); return; }
    var items = state.notices.slice().reverse();
    for (var i = 0; i < items.length; i++) {
      var n = items[i];
      var li = el('li', 'notice');
      li.id = 'm-' + n.id;
      li.appendChild(el('p', 'notice-text', n.text));
      li.appendChild(el('p', 'notice-meta', 'Verified moderator ' + String(n.key).slice(0, 8) + ' · ' + timeText(n.t)));
      list.appendChild(li);
    }
  }

  function connect() {
    if (!window.EventSource) { setStatus('off', 'This browser cannot show live chat'); return; }
    var es = new EventSource('/api/chat/stream');
    state.es = es;
    es.addEventListener('hello', function (e) {
      var d = JSON.parse(e.data);
      state.messages = d.messages || [];
      state.notices = d.notices || [];
      renderMessages(); renderNotices();
      state.connected = true;
      setStatus('on', 'Connected to the town node');
    });
    es.addEventListener('message', function (e) {
      state.messages.push(JSON.parse(e.data));
      if (state.messages.length > 300) state.messages.shift();
      renderMessages();
    });
    es.addEventListener('notice', function (e) {
      state.notices.push(JSON.parse(e.data));
      renderNotices();
    });
    es.addEventListener('remove', function (e) {
      var id = JSON.parse(e.data).id;
      state.messages = state.messages.filter(function (m) { return m.id !== id; });
      state.notices = state.notices.filter(function (m) { return m.id !== id; });
      renderMessages(); renderNotices();
    });
    es.onerror = function () {
      state.connected = false;
      setStatus('off', 'Not connected. Retrying…');
    };
  }

  function setupForm() {
    var name = $('chat-name');
    name.value = localStorage.getItem('tn-name') || '';
    $('chat-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var text = $('chat-text').value.trim();
      if (!text) return;
      localStorage.setItem('tn-name', name.value.trim());
      var btn = ev.target.querySelector('button');
      btn.disabled = true;
      $('chat-error').textContent = '';
      fetch('/api/chat/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.value, text: text, device: deviceId() }),
      }).then(function (r) {
        return r.json().then(function (body) {
          if (!r.ok) throw new Error(body.error || 'Not sent');
          $('chat-text').value = '';
        });
      }).catch(function (e) {
        $('chat-error').textContent = e.message === 'Failed to fetch'
          ? 'Not sent: the town node can\'t be reached.' : e.message;
      }).then(function () { btn.disabled = false; });
    });
  }

  /* ---------- help nearby ---------- */
  function renderResources(town) {
    var box = $('resources');
    box.textContent = '';
    var groups = {};
    var order = [];
    town.resources.forEach(function (r) {
      if (!groups[r.category]) { groups[r.category] = []; order.push(r.category); }
      groups[r.category].push(r);
    });
    order.forEach(function (cat) {
      var sec = el('section', 'group');
      sec.appendChild(el('h3', null, cat));
      var ul = el('ul', 'res');
      groups[cat].forEach(function (r) {
        var li = el('li');
        li.appendChild(el('p', 'res-name', r.name + (r.town ? ' (' + r.town + ')' : '')));
        if (r.what) li.appendChild(el('p', 'res-what', r.what));
        var links = el('p', 'res-links');
        if (r.phone) {
          var a = el('a', 'call', 'Call ' + r.phone);
          a.href = telHref(r.phone);
          links.appendChild(a);
        }
        if (r.url) {
          var w = el('a', null, 'Website');
          w.href = r.url; w.rel = 'noopener'; w.target = '_blank';
          links.appendChild(w);
        }
        li.appendChild(links);
        ul.appendChild(li);
      });
      sec.appendChild(ul);
      box.appendChild(sec);
    });
  }

  /* ---------- map ---------- */
  var ROAD_CLASS = { 1: 'r1', 2: 'r2', 3: 'r3', 4: 'r4', 5: 'r5', 6: 'r6', 7: 'r7', 8: 'r8' };
  var PIN_LABELS = {
    emergency: 'Police, fire, ambulance', defib: 'Defibrillator', health: 'Health', pharmacy: 'Pharmacy',
    doctor: 'Doctor', supermarket: 'Supermarket', 'food-shop': 'Food shop', fuel: 'Fuel', atm: 'ATM',
    toilets: 'Toilets', water: 'Drinking water', post: 'Post office', library: 'Library', school: 'School',
    transport: 'Bus stop', shelter: 'Shelter', eat: 'Food and drink', shop: 'Shop', stay: 'Accommodation',
    info: 'Information', park: 'Park', playground: 'Playground', picnic: 'Picnic area', sport: 'Sport',
    worship: 'Place of worship',
  };
  function renderMap(town) {
    var r = town.centre.radius_m || 1500;
    var m = svg('svg', { viewBox: [-r, -r, 2 * r, 2 * r].join(' '), role: 'img', 'aria-label': 'Street map of ' + town.town });
    var roads = svg('g', { 'class': 'roads' });
    town.map.ways.forEach(function (w) {
      var pts = w[2], d = 'M' + pts[0] + ' ' + pts[1];
      for (var i = 2; i < pts.length; i += 2) d += 'L' + pts[i] + ' ' + pts[i + 1];
      var p = svg('path', { d: d, 'class': 'road ' + (ROAD_CLASS[w[0]] || 'r7') });
      if (w[1]) p.appendChild(svg('title', {})).textContent = w[1];
      roads.appendChild(p);
    });
    m.appendChild(roads);
    var pins = svg('g', { 'class': 'pins' });
    var seen = {};
    town.map.pois.forEach(function (p) {
      seen[p.c] = true;
      var g = svg('g', { 'class': 'pin pin-' + p.c, tabindex: '0', role: 'button', 'aria-label': p.n || PIN_LABELS[p.c] || p.c });
      g.appendChild(svg('circle', { cx: p.x, cy: p.y, r: 90, 'class': 'hit' }));
      g.appendChild(svg('circle', { cx: p.x, cy: p.y, r: 38, 'class': 'dot' }));
      var open = function () { showPlace(p); };
      g.addEventListener('click', open);
      g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      pins.appendChild(g);
    });
    m.appendChild(pins);
    $('map').textContent = '';
    $('map').appendChild(m);

    var legend = $('legend');
    legend.textContent = '';
    Object.keys(seen).sort().forEach(function (c) {
      var li = el('li', 'pin-' + c);
      li.appendChild(el('span', 'swatch'));
      li.appendChild(document.createTextNode(PIN_LABELS[c] || c));
      legend.appendChild(li);
    });
  }
  function showPlace(p) {
    var box = $('place');
    box.textContent = '';
    box.appendChild(el('p', 'res-name', p.n || PIN_LABELS[p.c] || p.c));
    box.appendChild(el('p', 'res-what', [PIN_LABELS[p.c], p.a, p.h ? 'Hours: ' + p.h : '', p.l || ''].filter(Boolean).join(' · ')));
    if (p.ph) {
      var a = el('a', 'call', 'Call ' + p.ph);
      a.href = telHref(p.ph);
      box.appendChild(a);
    }
    box.hidden = false;
  }

  /* ---------- about ---------- */
  function renderAbout(town, status) {
    var ul = $('credits');
    ul.textContent = '';
    town.credits.forEach(function (c) {
      ul.appendChild(el('li', null, c.what + ': ' + c.text + (c.updated ? ' (updated ' + String(c.updated).slice(0, 10) + ')' : '')));
    });
    if (status) {
      $('retention').textContent = status.retentionDays;
      $('retention2').textContent = status.retentionDays;
      $('node-info').textContent = 'Node software ' + status.version +
        (status.bundle ? ' · site bundle ' + status.bundle.version : '') +
        ' · town data built ' + String(town.built).slice(0, 10);
    }
  }

  /* ---------- online demo (no node behind the page) ---------- */
  // On a plain web host such as GitHub Pages there is no server for chat or
  // notices, so the page shows the site and map and explains the rest.
  function demoMode() {
    setStatus('wait', 'Online demo: no town node here');
    var notices = $('notices');
    notices.textContent = '';
    notices.appendChild(el('li', 'empty', 'On a real node, signed notices from the town\'s moderators appear here.'));
    var list = $('messages');
    list.textContent = '';
    list.appendChild(el('li', 'empty', 'Live chat runs on the town node itself, over local Wi-Fi. This online copy can\'t carry it.'));
    var form = $('chat-form');
    var fields = form.querySelectorAll('input, textarea, button');
    for (var i = 0; i < fields.length; i++) fields[i].disabled = true;
    $('chat-error').textContent = 'Chat is switched off in the online demo.';
  }

  /* ---------- start ---------- */
  function start() {
    var buttons = document.querySelectorAll('.tabs button');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function () { showTab(this.getAttribute('data-tab')); });
    }
    var first = (location.hash || '#chat').slice(1);
    showTab($('tab-' + first) ? first : 'chat');
    setupForm();

    var statusReq = fetch('/api/status')
      .then(function (r) { return r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : null; })
      .catch(function () { return null; });
    statusReq.then(function (status) {
      if (status) connect(); else demoMode();
    });
    Promise.all([
      fetch('data/town.json').then(function (r) { return r.json(); }),
      statusReq,
    ]).then(function (res) {
      var town = res[0];
      state.town = town;
      document.title = town.town + ' town node' + (res[1] ? '' : ' (online demo)');
      $('town-name').textContent = town.town;
      renderResources(town);
      renderMap(town);
      renderAbout(town, res[1]);
    }).catch(function () {
      $('resources').textContent = 'Town data could not be loaded.';
    });

    // Offline saving needs a secure (https) page. On the node itself, served over
    // plain local Wi-Fi, the node is the offline copy, so this is skipped there.
    if ('serviceWorker' in navigator && window.isSecureContext) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

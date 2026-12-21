/**
 * Local in-place editor for websites/ templates.
 * Zero dependencies. Load only on a local or preview copy — never on visitor pages.
 *
 * Marks: [data-edit="dotted.path"] [data-edit-type="text|rich|link|date"]
 * Link toolbar: Christopher Greene's Firefox fix (Aloha c53e7760) —
 * select the clicked link's contents before the href field takes focus.
 */
(function (global) {
  'use strict';

  var ALLOWED = {
    STRONG: true, EM: true, A: true, UL: true, OL: true, LI: true, BR: true, P: true
  };
  var DROP = {
    SCRIPT: true, STYLE: true, NOSCRIPT: true, IFRAME: true, OBJECT: true,
    EMBED: true, LINK: true, META: true, TEMPLATE: true, SVG: true, MATH: true
  };
  var SCHEMES = { 'https:': true, 'mailto:': true, 'tel:': true };

  var fields = [];
  var stacks = typeof WeakMap === 'function' ? new WeakMap() : null;
  var activeField = null;
  var savedRange = null;
  var linkAnchor = null;
  var applying = false;
  var ui = {};

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function fieldType(el) {
    var t = (el.getAttribute('data-edit-type') || 'text').toLowerCase();
    if (t === 'rich' || t === 'link' || t === 'date' || t === 'text') return t;
    return 'text';
  }

  function isPlain(el) {
    var t = fieldType(el);
    return t === 'text' || t === 'date';
  }

  function closestField(node) {
    if (!node) return null;
    var el = node.nodeType === 1 ? node : node.parentElement;
    return el ? el.closest('[data-edit]') : null;
  }

  function stackFor(el) {
    if (!stacks) return { undo: [], redo: [], last: snapshot(el) };
    var s = stacks.get(el);
    if (!s) {
      s = { undo: [], redo: [], last: snapshot(el) };
      stacks.set(el, s);
    }
    return s;
  }

  function snapshot(el) {
    return {
      html: el.innerHTML,
      href: el.tagName === 'A' ? (el.getAttribute('href') || '') : null,
      target: el.tagName === 'A' ? (el.getAttribute('target') || '') : null,
      datetime: el.tagName === 'TIME' ? (el.getAttribute('datetime') || '') : null
    };
  }

  function applySnapshot(el, snap) {
    applying = true;
    el.innerHTML = snap.html;
    if (el.tagName === 'A') {
      if (snap.href) el.setAttribute('href', snap.href);
      else el.removeAttribute('href');
      if (snap.target) el.setAttribute('target', snap.target);
      else el.removeAttribute('target');
      syncRel(el);
    }
    if (el.tagName === 'TIME' && snap.datetime != null) {
      if (snap.datetime) el.setAttribute('datetime', snap.datetime);
      else el.removeAttribute('datetime');
    }
    applying = false;
    markEmpty(el);
  }

  function sameSnap(a, b) {
    return a && b && a.html === b.html && a.href === b.href && a.target === b.target && a.datetime === b.datetime;
  }

  function commit(el) {
    if (!el || applying) return;
    var s = stackFor(el);
    var now = snapshot(el);
    if (sameSnap(s.last, now)) return;
    s.undo.push(s.last);
    if (s.undo.length > 80) s.undo.shift();
    s.redo = [];
    s.last = now;
  }

  function undo(el) {
    el = el || activeField;
    if (!el) return;
    commit(el);
    var s = stackFor(el);
    if (!s.undo.length) return;
    s.redo.push(snapshot(el));
    s.last = s.undo.pop();
    applySnapshot(el, s.last);
    el.focus();
  }

  function redo(el) {
    el = el || activeField;
    if (!el) return;
    var s = stackFor(el);
    if (!s.redo.length) return;
    s.undo.push(snapshot(el));
    s.last = s.redo.pop();
    applySnapshot(el, s.last);
    el.focus();
  }

  function markEmpty(el) {
    var text = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
    var empty = !text && !el.querySelector('img,svg,video');
    el.classList.toggle('is-empty', empty);
  }

  function saveSel() {
    var sel = global.getSelection();
    savedRange = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  }

  function restoreSel() {
    if (!savedRange) return;
    var sel = global.getSelection();
    sel.removeAllRanges();
    try { sel.addRange(savedRange); } catch (err) { /* range nodes may have been replaced */ }
  }

  /* Christopher c53e7760: Firefox needs the link text selected before href edits. */
  function selectContents(node) {
    var range = document.createRange();
    range.selectNodeContents(node);
    var sel = global.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    savedRange = range.cloneRange();
  }

  function isSafeUrl(value) {
    var raw = String(value || '').trim();
    if (!raw) return false;
    if (/[\u0000-\u001F\u007F]/.test(raw)) return false;
    if (raw.indexOf('//') === 0) return false;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return true;
    try {
      var url = new URL(raw);
      return !!SCHEMES[url.protocol];
    } catch (err) {
      return false;
    }
  }

  function sanitizeUrl(value) {
    var raw = String(value || '').trim();
    return isSafeUrl(raw) ? raw : '';
  }

  function isIsoDate(value) {
    var s = String(value || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function unwrap(el) {
    var parent = el.parentNode;
    if (!parent) return;
    while (el.firstChild) parent.insertBefore(el.firstChild, el);
    parent.removeChild(el);
  }

  function sanitizeInto(source, dest) {
    var children = Array.prototype.slice.call(source.childNodes);
    for (var i = 0; i < children.length; i++) {
      var node = children[i];
      if (node.nodeType === 3) {
        dest.appendChild(document.createTextNode(node.nodeValue));
        continue;
      }
      if (node.nodeType !== 1) continue;
      var tag = node.tagName;
      if (DROP[tag]) continue;
      if (tag === 'B') tag = 'STRONG';
      if (tag === 'I') tag = 'EM';
      if (tag === 'DIV' || tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'SECTION') {
        var p = document.createElement('p');
        sanitizeInto(node, p);
        dest.appendChild(p);
        continue;
      }
      if (!ALLOWED[tag]) {
        sanitizeInto(node, dest);
        continue;
      }
      var clean = document.createElement(tag.toLowerCase());
      if (tag === 'A') {
        var href = sanitizeUrl(node.getAttribute('href') || '');
        if (href) clean.setAttribute('href', href);
        if (node.getAttribute('target') === '_blank') {
          clean.setAttribute('target', '_blank');
          clean.setAttribute('rel', 'noopener');
        }
      }
      sanitizeInto(node, clean);
      dest.appendChild(clean);
    }
  }

  function sanitizeHtml(html) {
    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    var frag = document.createDocumentFragment();
    sanitizeInto(doc.body, frag);
    var wrap = document.createElement('div');
    wrap.appendChild(frag);
    return wrap.innerHTML;
  }

  function insertPlain(text) {
    var sel = global.getSelection();
    if (!sel.rangeCount) return;
    var range = sel.getRangeAt(0);
    range.deleteContents();
    var parts = String(text).replace(/\r\n?/g, '\n').split('\n');
    var last = null;
    for (var i = 0; i < parts.length; i++) {
      if (i) {
        last = document.createElement('br');
        range.insertNode(last);
        range.setStartAfter(last);
        range.collapse(true);
      }
      if (parts[i]) {
        last = document.createTextNode(parts[i]);
        range.insertNode(last);
        range.setStartAfter(last);
        range.collapse(true);
      }
    }
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function insertHtml(html) {
    var sel = global.getSelection();
    if (!sel.rangeCount) return;
    var range = sel.getRangeAt(0);
    range.deleteContents();
    var clean = sanitizeHtml(html);
    var tmp = document.createElement('div');
    tmp.innerHTML = clean;
    var frag = document.createDocumentFragment();
    var last = null;
    while (tmp.firstChild) {
      last = tmp.firstChild;
      frag.appendChild(last);
    }
    range.insertNode(frag);
    if (last) {
      range.setStartAfter(last);
      range.collapse(true);
    }
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function enableEditable(el) {
    if (isPlain(el)) {
      el.contentEditable = 'plaintext-only';
      if (el.contentEditable !== 'plaintext-only') {
        el.contentEditable = 'true';
        el.setAttribute('data-plain-fallback', 'true');
      }
    } else {
      el.contentEditable = 'true';
    }
    el.setAttribute('spellcheck', 'true');
    if (!el.getAttribute('data-placeholder')) {
      el.setAttribute('data-placeholder', fieldType(el) === 'date' ? 'YYYY-MM-DD' : 'Empty');
    }
    markEmpty(el);
    stackFor(el);
  }

  function findAnchor(from) {
    if (!from) return null;
    var el = from.nodeType === 1 ? from : from.parentElement;
    if (!el) return null;
    if (el.tagName === 'A') return el;
    var inner = el.closest('a');
    if (inner) return inner;
    return el.querySelector('a');
  }

  function syncRel(anchor) {
    if (!anchor || anchor.tagName !== 'A') return;
    if (anchor.getAttribute('target') === '_blank') anchor.setAttribute('rel', 'noopener');
    else if (anchor.getAttribute('rel') === 'noopener') anchor.removeAttribute('rel');
  }

  function clampToolbar(toolbar, rect) {
    var pad = 10;
    toolbar.style.position = 'fixed';
    toolbar.hidden = false;
    var tw = toolbar.offsetWidth;
    var th = toolbar.offsetHeight;
    var x = rect.left + rect.width / 2 - tw / 2;
    var y = rect.bottom + pad;
    if (y + th + pad > global.innerHeight) y = rect.top - th - pad;
    x = Math.min(Math.max(x, pad), Math.max(pad, global.innerWidth - tw - pad));
    y = Math.min(Math.max(y, pad), Math.max(pad, global.innerHeight - th - pad));
    toolbar.style.left = x + 'px';
    toolbar.style.top = y + 'px';
  }

  function hideLinkbar() {
    if (!ui.linkbar) return;
    ui.linkbar.hidden = true;
    linkAnchor = null;
  }

  function hideRichbar() {
    if (ui.richbar) ui.richbar.hidden = true;
  }

  function openLinkEditor(anchor) {
    if (!anchor) return;
    linkAnchor = anchor;
    saveSel();
    selectContents(anchor);
    ui.href.value = anchor.getAttribute('href') || '';
    ui.linkText.value = anchor.textContent || '';
    ui.target.checked = anchor.getAttribute('target') === '_blank';
    ui.hrefError.hidden = true;
    var rect = anchor.getBoundingClientRect();
    clampToolbar(ui.linkbar, rect);
    ui.href.focus();
    ui.href.select();
  }

  function applyLink() {
    if (!linkAnchor) return;
    if (!document.contains(linkAnchor) && activeField) {
      linkAnchor = activeField.tagName === 'A' ? activeField : findAnchor(activeField);
    }
    if (!linkAnchor) return;
    var href = ui.href.value.trim();
    if (href && !isSafeUrl(href)) {
      ui.hrefError.hidden = false;
      ui.href.focus();
      return;
    }
    var field = closestField(linkAnchor) || linkAnchor;
    commit(field);
    restoreSel();
    if (!href) {
      if (linkAnchor.hasAttribute('data-edit')) {
        linkAnchor.removeAttribute('href');
      } else {
        unwrap(linkAnchor);
      }
    } else {
      linkAnchor.setAttribute('href', href);
      var text = ui.linkText.value;
      if (text !== linkAnchor.textContent) linkAnchor.textContent = text;
      if (ui.target.checked) linkAnchor.setAttribute('target', '_blank');
      else linkAnchor.removeAttribute('target');
      syncRel(linkAnchor);
    }
    commit(field);
    markEmpty(field);
    hideLinkbar();
    if (ui.status) ui.status.textContent = 'Link updated.';
    field.focus();
  }

  function removeLink() {
    if (!linkAnchor) return;
    var field = closestField(linkAnchor) || linkAnchor;
    commit(field);
    if (linkAnchor.hasAttribute('data-edit')) {
      linkAnchor.removeAttribute('href');
      linkAnchor.removeAttribute('target');
      linkAnchor.removeAttribute('rel');
    } else {
      unwrap(linkAnchor);
    }
    commit(field);
    hideLinkbar();
    field.focus();
  }

  function currentRangeIn(field) {
    var sel = global.getSelection();
    if (!sel.rangeCount) return null;
    var range = sel.getRangeAt(0);
    if (!field.contains(range.commonAncestorContainer)) return null;
    return range;
  }

  function wrapTag(field, tag) {
    var range = currentRangeIn(field);
    if (!range || range.collapsed) return;
    commit(field);
    var existing = (range.commonAncestorContainer.nodeType === 1
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement);
    existing = existing && existing.closest(tag);
    if (existing && field.contains(existing) && existing !== field) {
      unwrap(existing);
    } else {
      var el = document.createElement(tag);
      try {
        range.surroundContents(el);
      } catch (err) {
        el.appendChild(range.extractContents());
        range.insertNode(el);
      }
    }
    commit(field);
  }

  function makeList(field, ordered) {
    var range = currentRangeIn(field);
    if (!range) return;
    commit(field);
    var list = document.createElement(ordered ? 'ol' : 'ul');
    var li = document.createElement('li');
    if (range.collapsed) {
      li.appendChild(document.createElement('br'));
    } else {
      li.appendChild(range.extractContents());
    }
    list.appendChild(li);
    range.insertNode(list);
    commit(field);
  }

  function ensureLinkFromSelection(field) {
    var sel = global.getSelection();
    var anchor = findAnchor(sel.anchorNode);
    if (anchor && field.contains(anchor)) return anchor;
    var range = currentRangeIn(field);
    if (!range) return null;
    if (range.collapsed) {
      var word = range.cloneRange();
      var node = range.startContainer;
      if (node.nodeType === 3 && node.nodeValue) {
        var i = range.startOffset;
        var j = i;
        while (i > 0 && /\S/.test(node.nodeValue.charAt(i - 1))) i--;
        while (j < node.nodeValue.length && /\S/.test(node.nodeValue.charAt(j))) j++;
        word.setStart(node, i);
        word.setEnd(node, j);
      }
      range = word;
    }
    var a = document.createElement('a');
    a.setAttribute('href', 'https://');
    try {
      range.surroundContents(a);
    } catch (err) {
      a.appendChild(range.extractContents());
      range.insertNode(a);
    }
    if (!a.textContent) a.textContent = 'link';
    return a;
  }

  function placeRichbar(field) {
    if (!ui.richbar || fieldType(field) !== 'rich' || !fieldInView(field)) {
      hideRichbar();
      return;
    }
    var sel = global.getSelection();
    var rect = field.getBoundingClientRect();
    if (sel.rangeCount) {
      var r = sel.getRangeAt(0).getBoundingClientRect();
      if (r && (r.width || r.height)) rect = r;
    }
    clampToolbar(ui.richbar, rect);
  }

  function setPath(root, path, value) {
    var parts = String(path).split('.').filter(Boolean);
    if (!parts.length) return;
    var cur = root;
    for (var i = 0; i < parts.length - 1; i++) {
      var key = parts[i];
      var next = parts[i + 1];
      var wantArray = /^\d+$/.test(next);
      if (cur[key] == null || typeof cur[key] !== 'object') cur[key] = wantArray ? [] : {};
      cur = cur[key];
    }
    cur[parts[parts.length - 1]] = value;
  }

  function readField(el) {
    var type = fieldType(el);
    if (type === 'link') {
      var a = el.tagName === 'A' ? el : el.querySelector('a') || el;
      return {
        href: a.getAttribute('href') || '',
        text: (a.textContent || '').trim(),
        target: a.getAttribute('target') === '_blank' ? '_blank' : ''
      };
    }
    if (type === 'rich') return sanitizeHtml(el.innerHTML);
    if (type === 'date') {
      var iso = (el.getAttribute('datetime') || el.textContent || '').trim();
      return iso;
    }
    return (el.textContent || '').replace(/\u00a0/g, ' ').trim();
  }

  function serialize() {
    var data = {};
    qsa('[data-edit]').forEach(function (el) {
      setPath(data, el.getAttribute('data-edit'), readField(el));
    });
    return data;
  }

  function validate(data) {
    data = data || serialize();
    var errors = [];
    qsa('[data-edit]').forEach(function (el) {
      var path = el.getAttribute('data-edit');
      var type = fieldType(el);
      var required = el.hasAttribute('data-edit-required');
      var value = readField(el);
      if (type === 'link') {
        if (required && (!value.text || !value.href)) {
          errors.push(path + ' is required (link text and URL).');
        }
        if (value.href && !isSafeUrl(value.href)) {
          errors.push(path + ' URL must be https:, mailto:, tel:, or a relative path.');
        }
      } else if (type === 'date') {
        if (required && !value) errors.push(path + ' is required.');
        if (value && !isIsoDate(value)) errors.push(path + ' must be a date in YYYY-MM-DD form.');
      } else if (type === 'rich') {
        var plain = String(value).replace(/<[^>]+>/g, '').trim();
        if (required && !plain) errors.push(path + ' is required.');
      } else {
        if (required && !value) errors.push(path + ' is required.');
      }
    });
    return { ok: errors.length === 0, errors: errors, data: data };
  }

  function pretty(data) {
    return JSON.stringify(data, null, 2) + '\n';
  }

  function showStatus(result) {
    if (!ui.status) return;
    if (result.ok) {
      ui.status.textContent = 'JSON is valid. Copy it or download site.json.';
      ui.status.dataset.state = 'ok';
    } else {
      ui.status.textContent = result.errors.join(' ');
      ui.status.dataset.state = 'bad';
    }
  }

  function copyJson() {
    var result = validate();
    showStatus(result);
    var text = pretty(result.data);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        ui.status.textContent = result.ok
          ? 'Copied valid JSON to the clipboard.'
          : 'Copied JSON, with validation issues: ' + result.errors.join(' ');
      }, function () {
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (err) { /* ignore */ }
    document.body.removeChild(ta);
  }

  function downloadJson() {
    var result = validate();
    showStatus(result);
    var blob = new Blob([pretty(result.data)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'site.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function toggleMetaview() {
    var on = document.body.classList.toggle('metaview');
    ui.metaview.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function button(label, attrs) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (attrs) Object.keys(attrs).forEach(function (k) { b.setAttribute(k, attrs[k]); });
    return b;
  }

  function buildUi() {
    var bar = document.createElement('div');
    bar.id = 'site-editor-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Editor export');

    var title = document.createElement('strong');
    title.textContent = 'Local editor';
    bar.appendChild(title);

    ui.metaview = button('Metaview', { 'aria-pressed': 'false' });
    ui.undoBtn = button('Undo');
    ui.redoBtn = button('Redo');
    ui.copyBtn = button('Copy JSON');
    ui.downBtn = button('Download site.json');
    bar.appendChild(ui.metaview);
    bar.appendChild(ui.undoBtn);
    bar.appendChild(ui.redoBtn);
    bar.appendChild(ui.copyBtn);
    bar.appendChild(ui.downBtn);

    ui.status = document.createElement('p');
    ui.status.id = 'site-editor-status';
    ui.status.setAttribute('role', 'status');
    bar.appendChild(ui.status);
    document.body.appendChild(bar);
    document.body.classList.add('site-editor-on');

    ui.linkbar = document.createElement('div');
    ui.linkbar.id = 'site-editor-linkbar';
    ui.linkbar.setAttribute('role', 'toolbar');
    ui.linkbar.setAttribute('aria-label', 'Link');
    ui.linkbar.hidden = true;

    ui.href = document.createElement('input');
    ui.href.type = 'text';
    ui.href.setAttribute('aria-label', 'Link URL');
    ui.href.placeholder = 'https://, mailto:, tel: or path';
    ui.href.autocomplete = 'off';
    ui.href.spellcheck = false;

    ui.linkText = document.createElement('input');
    ui.linkText.type = 'text';
    ui.linkText.setAttribute('aria-label', 'Link text');
    ui.linkText.placeholder = 'Link text';

    var targetLabel = document.createElement('label');
    ui.target = document.createElement('input');
    ui.target.type = 'checkbox';
    targetLabel.appendChild(ui.target);
    targetLabel.appendChild(document.createTextNode(' New tab'));

    ui.applyBtn = button('Apply');
    ui.unlinkBtn = button('Remove');
    ui.closeLinkBtn = button('Close', { 'aria-label': 'Close link toolbar' });
    ui.hrefError = document.createElement('span');
    ui.hrefError.className = 'site-editor-error';
    ui.hrefError.hidden = true;
    ui.hrefError.textContent = 'Use https:, mailto:, tel:, or a relative path.';

    ui.linkbar.appendChild(ui.href);
    ui.linkbar.appendChild(ui.linkText);
    ui.linkbar.appendChild(targetLabel);
    ui.linkbar.appendChild(ui.applyBtn);
    ui.linkbar.appendChild(ui.unlinkBtn);
    ui.linkbar.appendChild(ui.closeLinkBtn);
    ui.linkbar.appendChild(ui.hrefError);
    document.body.appendChild(ui.linkbar);

    ui.richbar = document.createElement('div');
    ui.richbar.id = 'site-editor-richbar';
    ui.richbar.setAttribute('role', 'toolbar');
    ui.richbar.setAttribute('aria-label', 'Formatting');
    ui.richbar.hidden = true;
    ui.boldBtn = button('Bold');
    ui.italicBtn = button('Italic');
    ui.linkBtn = button('Link');
    ui.ulBtn = button('List');
    ui.olBtn = button('Numbers');
    ui.richbar.appendChild(ui.boldBtn);
    ui.richbar.appendChild(ui.italicBtn);
    ui.richbar.appendChild(ui.linkBtn);
    ui.richbar.appendChild(ui.ulBtn);
    ui.richbar.appendChild(ui.olBtn);
    document.body.appendChild(ui.richbar);
  }

  function toolbarKeys(toolbar, event) {
    var items = qsa('button, input, [href]', toolbar).filter(function (n) { return !n.disabled && n.offsetParent !== null; });
    var i = items.indexOf(document.activeElement);
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      items[(i + 1) % items.length].focus();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      items[(i - 1 + items.length) % items.length].focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0].focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      hideLinkbar();
      hideRichbar();
      if (activeField) activeField.focus();
    }
  }

  function onPaste(event) {
    var field = closestField(event.target);
    if (!field) return;
    event.preventDefault();
    commit(field);
    var clip = event.clipboardData;
    if (!clip) return;
    var plain = isPlain(field) || field.getAttribute('data-plain-fallback') === 'true';
    if (plain) {
      insertPlain(clip.getData('text/plain') || '');
    } else {
      var html = clip.getData('text/html');
      if (html) insertHtml(html);
      else insertPlain(clip.getData('text/plain') || '');
    }
    if (fieldType(field) === 'date') syncDate(field);
    commit(field);
    markEmpty(field);
  }

  function syncDate(el) {
    var value = (el.textContent || '').trim();
    if (el.tagName === 'TIME') {
      if (isIsoDate(value)) el.setAttribute('datetime', value);
    }
  }

  function onInput(event) {
    var field = closestField(event.target);
    if (!field) return;
    if (field.getAttribute('data-plain-fallback') === 'true') {
      var text = field.textContent;
      if (field.innerHTML !== '' && field.children.length) {
        field.textContent = text;
      }
    }
    if (fieldType(field) === 'date') syncDate(field);
    markEmpty(field);
  }

  function onKeydown(event) {
    var meta = event.metaKey || event.ctrlKey;
    var field = closestField(event.target) || activeField;
    if (meta && event.key.toLowerCase() === 'z') {
      if (event.target.closest && event.target.closest('#site-editor-linkbar, #site-editor-bar')) return;
      event.preventDefault();
      if (event.shiftKey) redo(field);
      else undo(field);
      return;
    }
    if (meta && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      redo(field);
      return;
    }
    if (meta && event.key.toLowerCase() === 'k') {
      if (!field) return;
      if (fieldType(field) !== 'rich' && fieldType(field) !== 'link') return;
      event.preventDefault();
      commit(field);
      var anchor = fieldType(field) === 'link'
        ? (field.tagName === 'A' ? field : findAnchor(field))
        : ensureLinkFromSelection(field);
      if (anchor) openLinkEditor(anchor);
      return;
    }
    if (meta && field && fieldType(field) === 'rich' && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      wrapTag(field, 'strong');
      return;
    }
    if (meta && field && fieldType(field) === 'rich' && event.key.toLowerCase() === 'i') {
      event.preventDefault();
      wrapTag(field, 'em');
      return;
    }
    if (event.key === 'Escape') {
      hideLinkbar();
      hideRichbar();
    }
  }

  function fieldInView(el) {
    if (!el) return false;
    var rect = el.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < global.innerHeight && rect.right > 0 && rect.left < global.innerWidth;
  }

  function syncFloatingUi() {
    if (linkAnchor && ui.linkbar && !ui.linkbar.hidden) {
      if (!fieldInView(linkAnchor)) hideLinkbar();
      else clampToolbar(ui.linkbar, linkAnchor.getBoundingClientRect());
    }
    if (!ui.richbar || ui.richbar.hidden) return;
    if (!activeField || fieldType(activeField) !== 'rich' || !fieldInView(activeField)) {
      hideRichbar();
      return;
    }
    placeRichbar(activeField);
  }

  function bindUi() {
    ui.metaview.addEventListener('click', toggleMetaview);
    ui.undoBtn.addEventListener('click', function () { undo(activeField); });
    ui.redoBtn.addEventListener('click', function () { redo(activeField); });
    ui.copyBtn.addEventListener('click', copyJson);
    ui.downBtn.addEventListener('click', downloadJson);

    ui.linkbar.addEventListener('pointerdown', function (event) {
      if (event.target.closest('button')) event.preventDefault();
    });
    ui.richbar.addEventListener('pointerdown', function (event) {
      event.preventDefault();
    });
    ui.linkbar.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && event.target === ui.href) {
        event.preventDefault();
        applyLink();
        return;
      }
      toolbarKeys(ui.linkbar, event);
    });
    ui.richbar.addEventListener('keydown', function (event) { toolbarKeys(ui.richbar, event); });

    ui.applyBtn.addEventListener('click', applyLink);
    ui.unlinkBtn.addEventListener('click', removeLink);
    ui.closeLinkBtn.addEventListener('click', function () {
      hideLinkbar();
      if (activeField) activeField.focus();
    });

    ui.boldBtn.addEventListener('click', function () { if (activeField) wrapTag(activeField, 'strong'); });
    ui.italicBtn.addEventListener('click', function () { if (activeField) wrapTag(activeField, 'em'); });
    ui.ulBtn.addEventListener('click', function () { if (activeField) makeList(activeField, false); });
    ui.olBtn.addEventListener('click', function () { if (activeField) makeList(activeField, true); });
    ui.linkBtn.addEventListener('click', function () {
      if (!activeField) return;
      commit(activeField);
      var anchor = ensureLinkFromSelection(activeField);
      if (anchor) openLinkEditor(anchor);
    });
  }

  function bindDoc() {
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('keydown', onKeydown, true);

    document.addEventListener('focusin', function (event) {
      if (event.target.closest && event.target.closest('#site-editor-bar, #site-editor-linkbar, #site-editor-richbar')) return;
      var field = closestField(event.target);
      if (!field) {
        hideRichbar();
        return;
      }
      activeField = field;
      stackFor(field);
      if (fieldType(field) === 'rich') placeRichbar(field);
      else hideRichbar();
    });

    document.addEventListener('focusout', function (event) {
      var field = closestField(event.target);
      if (!field) return;
      var next = event.relatedTarget;
      if (next && next.closest && next.closest('#site-editor-bar, #site-editor-linkbar, #site-editor-richbar')) {
        commit(field);
        return;
      }
      commit(field);
      if (fieldType(field) === 'rich') {
        applying = true;
        field.innerHTML = sanitizeHtml(field.innerHTML);
        applying = false;
      }
      if (!(field.textContent || '').trim() && isPlain(field)) field.innerHTML = '';
      markEmpty(field);
    });

    document.addEventListener('click', function (event) {
      var field = closestField(event.target);
      var anchor = event.target.closest && event.target.closest('a');
      if (anchor && (field || anchor.hasAttribute('data-edit'))) {
        event.preventDefault();
        var host = field || anchor;
        activeField = host;
        if (fieldType(host) === 'link' || fieldType(host) === 'rich' || anchor.hasAttribute('data-edit')) {
          commit(host);
          hideRichbar();
          openLinkEditor(anchor);
        }
        return;
      }
      if (!event.target.closest('#site-editor-linkbar') && !event.target.closest('#site-editor-richbar')) {
        if (!field) {
          hideLinkbar();
          hideRichbar();
        } else if (fieldType(field) !== 'rich') {
          hideRichbar();
        }
      }
      if (field && fieldType(field) === 'rich') placeRichbar(field);
    });

    document.addEventListener('selectionchange', function () {
      if (ui.linkbar && !ui.linkbar.hidden) return;
      var sel = global.getSelection();
      var field = sel && sel.anchorNode ? closestField(sel.anchorNode) : null;
      if (!field || fieldType(field) !== 'rich') {
        if (!closestField(document.activeElement) || fieldType(closestField(document.activeElement)) !== 'rich') {
          hideRichbar();
        }
        return;
      }
      activeField = field;
      placeRichbar(field);
    });

    global.addEventListener('resize', syncFloatingUi);
    global.addEventListener('scroll', syncFloatingUi, true);
  }

  function activate() {
    fields = qsa('[data-edit]');
    fields.forEach(enableEditable);
    if (!qs('#site-editor-bar')) {
      buildUi();
      bindUi();
      bindDoc();
    }
    ui.status.textContent = fields.length
      ? fields.length + ' editable field' + (fields.length === 1 ? '' : 's') + '. Click text to edit.'
      : 'No [data-edit] fields on this page.';
  }

  var api = {
    activate: activate,
    serialize: serialize,
    validate: validate,
    sanitizeHtml: sanitizeHtml,
    isSafeUrl: isSafeUrl,
    isIsoDate: isIsoDate,
    selectContents: selectContents
  };

  global.SiteEditor = api;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', activate);
  } else {
    activate();
  }
})(window);

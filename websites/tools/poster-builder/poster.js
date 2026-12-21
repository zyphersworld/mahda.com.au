(() => {
  "use strict";

  const STORAGE_KEY = "mahda.poster-builder.v3";
  const MIN = 4;
  const EDGES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
  const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

  const stage = document.getElementById("stage");
  const statusEl = document.getElementById("status");
  const form = document.getElementById("insp-form");
  const empty = document.getElementById("insp-empty");
  const meta = document.getElementById("insp-meta");
  const importDialog = document.getElementById("import-dialog");
  const importFile = document.getElementById("import-file");

  const starter = {
    version: 1,
    aspect: "16:9",
    stageBg: "#0b2a2f",
    boxes: [
      { id: "b1", x: 6, y: 8, w: 56, h: 32, z: 1, text: "Saturday market", bg: "#ff5b2e", color: "#082226" },
      { id: "b2", x: 6, y: 46, w: 50, h: 30, z: 2, text: "Warrnambool foreshore\n9 am to 1 pm", bg: "#eef5f2", color: "#0b2a2f" },
      { id: "b3", x: 62, y: 52, w: 32, h: 36, z: 3, text: "Free entry", bg: "#cfe6e1", color: "#082226" }
    ]
  };

  let doc = load() || clone(starter);
  let selectedId = null;
  let drag = null;
  let nextSerial = 1;
  const nodes = new Map();
  const ro = new ResizeObserver((entries) => {
    for (const entry of entries) fitBox(entry.target);
  });

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function setStatus(message) {
    statusEl.textContent = message || "";
  }

  function hex(value, fallback) {
    return HEX.test(value) ? value.toLowerCase() : fallback;
  }

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function uid() {
    nextSerial += 1;
    return "b" + Date.now().toString(36) + nextSerial.toString(36);
  }

  function maxZ() {
    return doc.boxes.reduce((m, b) => Math.max(m, b.z), 0);
  }

  function selected() {
    return doc.boxes.find((b) => b.id === selectedId) || null;
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    } catch (_) {
      /* private mode */
    }
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? validate(JSON.parse(raw)) : null;
    } catch (_) {
      return null;
    }
  }

  function validate(input) {
    if (!input || typeof input !== "object") throw new Error("JSON must be an object.");
    const aspect = ["16:9", "a4", "square"].includes(input.aspect) ? input.aspect : "16:9";
    const boxesIn = Array.isArray(input.boxes) ? input.boxes : [];
    if (boxesIn.length > 80) throw new Error("Too many boxes.");
    const boxes = boxesIn.map((raw, i) => {
      if (!raw || typeof raw !== "object") throw new Error("Box " + (i + 1) + " is not an object.");
      const w = clamp(Number(raw.w), MIN, 100);
      const h = clamp(Number(raw.h), MIN, 100);
      const x = clamp(Number(raw.x), 0, 100 - w);
      const y = clamp(Number(raw.y), 0, 100 - h);
      if (![w, h, x, y].every(Number.isFinite)) throw new Error("Box " + (i + 1) + " has a bad coordinate.");
      return {
        id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 40) : uid(),
        x: round1(x),
        y: round1(y),
        w: round1(w),
        h: round1(h),
        z: Number.isFinite(Number(raw.z)) ? Number(raw.z) : i + 1,
        text: String(raw.text == null ? "" : raw.text).slice(0, 400),
        bg: hex(String(raw.bg || ""), "#eef5f2"),
        color: hex(String(raw.color || ""), "#0b2a2f")
      };
    });
    return {
      version: 1,
      aspect,
      stageBg: hex(String(input.stageBg || ""), "#0b2a2f"),
      boxes
    };
  }

  function applyBoxStyle(el, box) {
    el.style.left = box.x + "%";
    el.style.top = box.y + "%";
    el.style.width = box.w + "%";
    el.style.height = box.h + "%";
    el.style.zIndex = String(box.z);
    el.style.background = box.bg;
    el.style.color = box.color;
    el.dataset.x = String(box.x);
    el.dataset.y = String(box.y);
    el.dataset.w = String(box.w);
    el.dataset.h = String(box.h);
    el.dataset.z = String(box.z);
  }

  function fit(el, min, max) {
    let lo = min;
    let hi = max;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi + 1) / 2);
      el.style.fontSize = mid + "px";
      if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) lo = mid;
      else hi = mid - 1;
    }
    el.style.fontSize = lo + "px";
  }

  function fitBox(boxEl) {
    const textEl = boxEl.querySelector(".box-text");
    if (!textEl) return;
    const max = Math.max(12, Math.floor(Math.min(boxEl.clientWidth, boxEl.clientHeight) * 0.92));
    fit(textEl, 8, max);
  }

  function makeBoxEl(box) {
    const el = document.createElement("div");
    el.className = "box";
    el.dataset.id = box.id;
    el.setAttribute("role", "group");
    el.tabIndex = 0;
    const text = document.createElement("p");
    text.className = "box-text";
    text.textContent = box.text;
    el.appendChild(text);
    for (const edge of EDGES) {
      const handle = document.createElement("span");
      handle.className = "handle";
      handle.dataset.edge = edge;
      handle.setAttribute("aria-hidden", "true");
      el.appendChild(handle);
    }
    applyBoxStyle(el, box);
    el.setAttribute("aria-label", box.text ? "Box: " + box.text : "Empty box");
    ro.observe(el);
    return el;
  }

  function render() {
    stage.dataset.aspect = doc.aspect;
    stage.style.background = doc.stageBg;
    document.getElementById("stage-bg").value = doc.stageBg;
    for (const btn of document.querySelectorAll("[data-aspect]")) {
      btn.setAttribute("aria-pressed", btn.dataset.aspect === doc.aspect ? "true" : "false");
    }

    const keep = new Set(doc.boxes.map((b) => b.id));
    for (const [id, el] of nodes) {
      if (!keep.has(id)) {
        ro.unobserve(el);
        el.remove();
        nodes.delete(id);
      }
    }
    for (const box of doc.boxes) {
      let el = nodes.get(box.id);
      if (!el) {
        el = makeBoxEl(box);
        nodes.set(box.id, el);
        stage.appendChild(el);
      } else {
        applyBoxStyle(el, box);
        const text = el.querySelector(".box-text");
        if (text.textContent !== box.text && !el.classList.contains("editing")) text.textContent = box.text;
        el.setAttribute("aria-label", box.text ? "Box: " + box.text : "Empty box");
      }
      el.classList.toggle("selected", box.id === selectedId);
      el.setAttribute("aria-selected", box.id === selectedId ? "true" : "false");
    }
    syncInspector();
    persist();
    requestAnimationFrame(() => {
      for (const el of nodes.values()) fitBox(el);
    });
  }

  function syncInspector() {
    const box = selected();
    form.hidden = !box;
    empty.hidden = !!box;
    if (!box) return;
    document.getElementById("insp-text").value = box.text;
    document.getElementById("insp-bg").value = box.bg.length === 4
      ? "#" + box.bg[1] + box.bg[1] + box.bg[2] + box.bg[2] + box.bg[3] + box.bg[3]
      : box.bg;
    document.getElementById("insp-color").value = box.color.length === 4
      ? "#" + box.color[1] + box.color[1] + box.color[2] + box.color[2] + box.color[3] + box.color[3]
      : box.color;
    document.getElementById("insp-x").value = String(box.x);
    document.getElementById("insp-y").value = String(box.y);
    document.getElementById("insp-w").value = String(box.w);
    document.getElementById("insp-height").value = String(box.h);
    meta.textContent = "z " + box.z + " · percentages of the stage";
  }

  function select(id, bringFront) {
    selectedId = id;
    const box = selected();
    if (box && bringFront) {
      box.z = maxZ() + 1;
    }
    stopEdit();
    render();
    const el = id && nodes.get(id);
    if (el) el.focus({ preventScroll: true });
  }

  function stopEdit() {
    for (const el of nodes.values()) {
      if (!el.classList.contains("editing")) continue;
      el.classList.remove("editing");
      const text = el.querySelector(".box-text");
      text.contentEditable = "false";
      const box = doc.boxes.find((b) => b.id === el.dataset.id);
      if (box) {
        box.text = text.textContent.slice(0, 400);
        text.textContent = box.text;
      }
    }
  }

  function startEdit(id) {
    select(id, false);
    const el = nodes.get(id);
    if (!el) return;
    el.classList.add("editing");
    const text = el.querySelector(".box-text");
    text.contentEditable = "plaintext-only";
    if (text.contentEditable !== "plaintext-only") text.contentEditable = "true";
    text.focus();
    const range = document.createRange();
    range.selectNodeContents(text);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function addBox() {
    const box = {
      id: uid(),
      x: 20,
      y: 20,
      w: 36,
      h: 22,
      z: maxZ() + 1,
      text: "New box",
      bg: "#ff5b2e",
      color: "#082226"
    };
    doc.boxes.push(box);
    select(box.id, false);
    setStatus("Added a box.");
  }

  function deleteSelected() {
    if (!selectedId) return;
    doc.boxes = doc.boxes.filter((b) => b.id !== selectedId);
    selectedId = null;
    render();
    setStatus("Deleted the selected box.");
    stage.focus();
  }

  function duplicateSelected() {
    const box = selected();
    if (!box) return;
    const copy = clone(box);
    copy.id = uid();
    copy.x = clamp(box.x + 3, 0, 100 - box.w);
    copy.y = clamp(box.y + 3, 0, 100 - box.h);
    copy.z = maxZ() + 1;
    doc.boxes.push(copy);
    select(copy.id, false);
    setStatus("Duplicated the selected box.");
  }

  function stagePoint(ev) {
    const r = stage.getBoundingClientRect();
    return {
      x: ((ev.clientX - r.left) / r.width) * 100,
      y: ((ev.clientY - r.top) / r.height) * 100,
      rect: r
    };
  }

  function onPointerDown(ev) {
    if (ev.button != null && ev.button !== 0) return;
    const handle = ev.target.closest("[data-edge]");
    const boxEl = ev.target.closest(".box");
    if (!boxEl) {
      if (ev.target === stage) select(null, false);
      return;
    }
    if (boxEl.classList.contains("editing") && !handle) return;
    ev.preventDefault();
    const id = boxEl.dataset.id;
    const box = doc.boxes.find((b) => b.id === id);
    if (!box) return;
    select(id, true);
    const live = nodes.get(id);
    live.setPointerCapture(ev.pointerId);
    const pt = stagePoint(ev);
    drag = {
      id,
      edge: handle ? handle.dataset.edge : null,
      px: pt.x,
      py: pt.y,
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h
    };
  }

  function onPointerMove(ev) {
    if (!drag) return;
    const box = doc.boxes.find((b) => b.id === drag.id);
    if (!box) return;
    const pt = stagePoint(ev);
    const dx = pt.x - drag.px;
    const dy = pt.y - drag.py;
    if (!drag.edge) {
      box.x = round1(clamp(drag.x + dx, 0, 100 - box.w));
      box.y = round1(clamp(drag.y + dy, 0, 100 - box.h));
    } else {
      let { x, y, w, h } = drag;
      const edge = drag.edge;
      if (edge.includes("e")) w = drag.w + dx;
      if (edge.includes("s")) h = drag.h + dy;
      if (edge.includes("w")) {
        x = drag.x + dx;
        w = drag.w - dx;
      }
      if (edge.includes("n")) {
        y = drag.y + dy;
        h = drag.h - dy;
      }
      if (w < MIN) {
        if (edge.includes("w")) x = drag.x + drag.w - MIN;
        w = MIN;
      }
      if (h < MIN) {
        if (edge.includes("n")) y = drag.y + drag.h - MIN;
        h = MIN;
      }
      x = clamp(x, 0, 100 - MIN);
      y = clamp(y, 0, 100 - MIN);
      w = clamp(w, MIN, 100 - x);
      h = clamp(h, MIN, 100 - y);
      box.x = round1(x);
      box.y = round1(y);
      box.w = round1(w);
      box.h = round1(h);
    }
    applyBoxStyle(nodes.get(box.id), box);
    fitBox(nodes.get(box.id));
    syncInspector();
  }

  function onPointerUp(ev) {
    if (!drag) return;
    const el = nodes.get(drag.id);
    if (el && el.hasPointerCapture && el.hasPointerCapture(ev.pointerId)) {
      el.releasePointerCapture(ev.pointerId);
    }
    drag = null;
    persist();
  }

  function nudge(dx, dy) {
    const box = selected();
    if (!box) return;
    box.x = round1(clamp(box.x + dx, 0, 100 - box.w));
    box.y = round1(clamp(box.y + dy, 0, 100 - box.h));
    render();
  }

  function download(filename, blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    download("poster.json", blob);
    setStatus("Exported poster.json.");
  }

  function wrapLines(ctx, text, maxWidth) {
    const paragraphs = String(text).split("\n");
    const lines = [];
    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) {
        lines.push("");
        continue;
      }
      let line = words[0];
      for (let i = 1; i < words.length; i++) {
        const trial = line + " " + words[i];
        if (ctx.measureText(trial).width <= maxWidth) line = trial;
        else {
          lines.push(line);
          line = words[i];
        }
      }
      lines.push(line);
    }
    return lines;
  }

  function exportSvg() {
    const sizes = { "16:9": [1600, 900], a4: [794, 1123], square: [1080, 1080] };
    const [W, H] = sizes[doc.aspect] || sizes["16:9"];
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("xmlns", ns);
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("width", String(W));
    svg.setAttribute("height", String(H));
    const bg = document.createElementNS(ns, "rect");
    bg.setAttribute("width", String(W));
    bg.setAttribute("height", String(H));
    bg.setAttribute("fill", doc.stageBg);
    svg.appendChild(bg);

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const ordered = doc.boxes.slice().sort((a, b) => a.z - b.z);
    for (const box of ordered) {
      const x = (box.x / 100) * W;
      const y = (box.y / 100) * H;
      const w = (box.w / 100) * W;
      const h = (box.h / 100) * H;
      const rect = document.createElementNS(ns, "rect");
      rect.setAttribute("x", String(x));
      rect.setAttribute("y", String(y));
      rect.setAttribute("width", String(w));
      rect.setAttribute("height", String(h));
      rect.setAttribute("rx", "6");
      rect.setAttribute("fill", box.bg);
      svg.appendChild(rect);

      const pad = Math.min(w, h) * 0.06;
      let fontSize = Math.max(10, Math.min(w, h) * 0.28);
      ctx.font = "750 " + fontSize + "px system-ui, sans-serif";
      let lines = wrapLines(ctx, box.text, w - pad * 2);
      while (fontSize > 8) {
        ctx.font = "750 " + fontSize + "px system-ui, sans-serif";
        lines = wrapLines(ctx, box.text, w - pad * 2);
        const tooWide = lines.some((line) => ctx.measureText(line).width > w - pad * 2);
        const tooTall = lines.length * fontSize * 1.1 > h - pad * 2;
        if (!tooWide && !tooTall) break;
        fontSize -= 1;
      }
      const text = document.createElementNS(ns, "text");
      text.setAttribute("fill", box.color);
      text.setAttribute("font-family", "system-ui, sans-serif");
      text.setAttribute("font-weight", "750");
      text.setAttribute("font-size", String(fontSize));
      text.setAttribute("text-anchor", "middle");
      const total = lines.length * fontSize * 1.1;
      let ty = y + (h - total) / 2 + fontSize * 0.85;
      for (const line of lines) {
        const tspan = document.createElementNS(ns, "tspan");
        tspan.setAttribute("x", String(x + w / 2));
        tspan.setAttribute("y", String(ty));
        tspan.textContent = line;
        text.appendChild(tspan);
        ty += fontSize * 1.1;
      }
      svg.appendChild(text);
    }
    const xml = new XMLSerializer().serializeToString(svg);
    download("poster.svg", new Blob([xml], { type: "image/svg+xml" }));
    setStatus("Exported poster.svg.");
  }

  function applyImport(raw) {
    doc = validate(typeof raw === "string" ? JSON.parse(raw) : raw);
    selectedId = doc.boxes[0] ? doc.boxes[0].id : null;
    render();
    setStatus("Imported " + doc.boxes.length + " boxes.");
  }

  stage.addEventListener("pointerdown", onPointerDown);
  document.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerup", onPointerUp);
  document.addEventListener("pointercancel", onPointerUp);
  stage.addEventListener("dblclick", (ev) => {
    const boxEl = ev.target.closest(".box");
    if (boxEl) startEdit(boxEl.dataset.id);
  });

  document.getElementById("add-box").addEventListener("click", addBox);
  document.getElementById("del-box").addEventListener("click", deleteSelected);
  document.getElementById("dup-box").addEventListener("click", duplicateSelected);
  document.getElementById("export-json").addEventListener("click", exportJson);
  document.getElementById("export-svg").addEventListener("click", exportSvg);
  document.getElementById("print-view").addEventListener("click", () => {
    stopEdit();
    window.print();
  });
  document.getElementById("import-json").addEventListener("click", () => {
    document.getElementById("import-text").value = JSON.stringify(doc, null, 2);
    importDialog.showModal();
  });
  document.getElementById("import-file-btn").addEventListener("click", () => importFile.click());
  importDialog.addEventListener("close", () => {
    if (importDialog.returnValue !== "ok") return;
    try {
      applyImport(document.getElementById("import-text").value);
    } catch (err) {
      setStatus(err.message || "Could not import that JSON.");
    }
  });
  document.getElementById("import-apply").addEventListener("click", (ev) => {
    ev.preventDefault();
    importDialog.close("ok");
  });
  importFile.addEventListener("change", async () => {
    const file = importFile.files && importFile.files[0];
    if (!file) return;
    try {
      applyImport(await file.text());
    } catch (err) {
      setStatus(err.message || "Could not import that file.");
    }
    importFile.value = "";
  });

  for (const btn of document.querySelectorAll("[data-aspect]")) {
    btn.addEventListener("click", () => {
      doc.aspect = btn.dataset.aspect;
      render();
    });
  }
  document.getElementById("stage-bg").addEventListener("input", (ev) => {
    doc.stageBg = hex(ev.target.value, doc.stageBg);
    stage.style.background = doc.stageBg;
    persist();
  });

  form.addEventListener("input", () => {
    const box = selected();
    if (!box) return;
    box.text = document.getElementById("insp-text").value.slice(0, 400);
    box.bg = hex(document.getElementById("insp-bg").value, box.bg);
    box.color = hex(document.getElementById("insp-color").value, box.color);
    const w = clamp(Number(document.getElementById("insp-w").value), MIN, 100);
    const h = clamp(Number(document.getElementById("insp-height").value), MIN, 100);
    box.w = round1(w);
    box.h = round1(h);
    box.x = round1(clamp(Number(document.getElementById("insp-x").value), 0, 100 - box.w));
    box.y = round1(clamp(Number(document.getElementById("insp-y").value), 0, 100 - box.h));
    const el = nodes.get(box.id);
    if (el) {
      applyBoxStyle(el, box);
      const text = el.querySelector(".box-text");
      if (!el.classList.contains("editing")) text.textContent = box.text;
      fitBox(el);
    }
    persist();
  });

  document.addEventListener("keydown", (ev) => {
    const editing = ev.target.closest("[contenteditable], textarea, input");
    if (ev.key === "Escape") {
      stopEdit();
      render();
      return;
    }
    if (editing) {
      if (ev.key === "Enter" && ev.target.classList.contains("box-text") && !ev.shiftKey) {
        ev.preventDefault();
        stopEdit();
        render();
      }
      return;
    }
    if ((ev.key === "Delete" || ev.key === "Backspace") && selectedId) {
      ev.preventDefault();
      deleteSelected();
      return;
    }
    if (ev.key === "Enter" && selectedId) {
      ev.preventDefault();
      startEdit(selectedId);
      return;
    }
    const step = ev.shiftKey ? 5 : 1;
    if (ev.key === "ArrowLeft") { ev.preventDefault(); nudge(-step, 0); }
    if (ev.key === "ArrowRight") { ev.preventDefault(); nudge(step, 0); }
    if (ev.key === "ArrowUp") { ev.preventDefault(); nudge(0, -step); }
    if (ev.key === "ArrowDown") { ev.preventDefault(); nudge(0, step); }
  });

  document.fonts && document.fonts.ready.then(() => {
    for (const el of nodes.values()) fitBox(el);
  });

  render();
})();

(() => {
  "use strict";

  const BACKGROUNDS = ["bg/coast.svg", "bg/dusk.svg", "bg/grove.svg", "bg/night.svg"];
  const FALLBACK = {
    title: "Saturday market run-sheet",
    items: [
      { id: "welcome", title: "Welcome", parts: ["Welcome", "Doors open at 9"] }
    ]
  };

  const titleEl = document.getElementById("title");
  const partEl = document.getElementById("part");
  const copyEl = document.getElementById("copy");
  const stageEl = document.getElementById("stage");
  const timerEl = document.getElementById("timer");
  const qrPanel = document.getElementById("qr-panel");
  const qrSlot = document.getElementById("qr-slot");
  const pairState = document.getElementById("pair-state");
  const helpEl = document.getElementById("help");
  const helpBtn = document.getElementById("help-btn");
  const remoteLink = document.getElementById("remote-link");
  const layers = [document.getElementById("bg-a"), document.getElementById("bg-b")];

  const session = sessionStorage.getItem("mahda.display.session") || randomSession();
  sessionStorage.setItem("mahda.display.session", session);

  const state = {
    item: 0,
    part: 0,
    textVisible: true,
    blank: false,
    bg: 0,
    timerOn: false,
    timerStarted: 0,
    remoteAlive: 0
  };

  let deck = FALLBACK;
  let top = 0;
  let transport = null;
  let timerTick = null;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function randomSession() {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function remoteUrl() {
    const url = new URL("remote.html", location.href);
    url.searchParams.set("session", session);
    return url.href;
  }

  function send(type, payload) {
    if (!transport) return;
    transport.send(DisplayProtocol.make(type, payload, session, "display"));
  }

  function snapshot() {
    return {
      item: state.item,
      part: state.part,
      textVisible: state.textVisible,
      blank: state.blank,
      bg: state.bg,
      timerOn: state.timerOn,
      title: deck.title,
      items: deck.items.length
    };
  }

  function publish() {
    send("display.state", snapshot());
  }

  function currentItem() {
    return deck.items[state.item] || deck.items[0];
  }

  function renderCopy() {
    const item = currentItem();
    const parts = item.parts || [item.title];
    const part = parts[Math.min(state.part, parts.length - 1)] || "";
    titleEl.textContent = item.title || "";
    partEl.textContent = part === item.title ? "" : part;
    copyEl.classList.toggle("hidden-text", !state.textVisible);
    stageEl.classList.toggle("blank", state.blank);
  }

  async function showBackground(index) {
    const next = ((index % BACKGROUNDS.length) + BACKGROUNDS.length) % BACKGROUNDS.length;
    state.bg = next;
    const incoming = layers[1 - top];
    const outgoing = layers[top];
    incoming.src = BACKGROUNDS[next];
    try {
      if (incoming.decode) await incoming.decode();
    } catch (_) {
      /* still show the image */
    }
    if (reduceMotion) {
      incoming.classList.add("show");
      outgoing.classList.remove("show");
    } else {
      incoming.classList.add("show");
      outgoing.classList.remove("show");
    }
    top = 1 - top;
  }

  function setItem(index, part) {
    if (!deck.items.length) return;
    state.item = (index + deck.items.length) % deck.items.length;
    const parts = currentItem().parts || [];
    state.part = Math.max(0, Math.min(part == null ? 0 : part, Math.max(0, parts.length - 1)));
    renderCopy();
    publish();
  }

  function step(delta) {
    const parts = currentItem().parts || [];
    let part = state.part + delta;
    let item = state.item;
    if (part >= parts.length) {
      item += 1;
      part = 0;
    } else if (part < 0) {
      item -= 1;
      const prev = deck.items[(item + deck.items.length) % deck.items.length];
      part = Math.max(0, (prev.parts || []).length - 1);
    }
    setItem(item, part);
  }

  function formatTimer(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const m = String(Math.floor(total / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return m + ":" + s;
  }

  function setTimer(on) {
    state.timerOn = !!on;
    timerEl.hidden = !state.timerOn;
    if (timerTick) {
      clearInterval(timerTick);
      timerTick = null;
    }
    if (state.timerOn) {
      state.timerStarted = Date.now();
      timerEl.textContent = "00:00";
      timerTick = setInterval(() => {
        timerEl.textContent = formatTimer(Date.now() - state.timerStarted);
      }, 250);
    }
    publish();
  }

  function setPaired(on) {
    pairState.textContent = on ? "Remote connected" : "Waiting for remote";
    qrPanel.hidden = on;
  }

  function drawQr() {
    const href = remoteUrl();
    remoteLink.href = href;
    qrSlot.replaceChildren(DisplayQr.toSvg(href, { label: "QR code opening the remote for this display" }));
  }

  function handle(msg) {
    if (msg.from !== "remote") return;
    state.remoteAlive = Date.now();
    setPaired(true);
    const p = msg.payload;
    switch (msg.type) {
      case "remote.hello":
      case "ping":
        send("pong", snapshot());
        publish();
        break;
      case "remote.bye":
        setPaired(false);
        break;
      case "show.item":
        setItem(Number(p.item) || 0, 0);
        break;
      case "show.part":
        setItem(Number(p.item) || 0, Number(p.part) || 0);
        break;
      case "toggle.text":
        state.textVisible = !state.textVisible;
        renderCopy();
        publish();
        break;
      case "toggle.background":
        if (p.blank === true || p.blank === false) state.blank = p.blank;
        else if (p.cycle) showBackground(state.bg + 1);
        else state.blank = !state.blank;
        renderCopy();
        publish();
        break;
      case "nav.next":
        step(1);
        break;
      case "nav.prev":
        step(-1);
        break;
      case "timer.start":
        setTimer(true);
        break;
      case "timer.stop":
        setTimer(false);
        break;
      default:
        break;
    }
  }

  async function loadDeck() {
    try {
      const res = await fetch("content.json", { cache: "no-store" });
      if (!res.ok) throw new Error("bad status");
      const data = await res.json();
      if (data && Array.isArray(data.items) && data.items.length) deck = data;
    } catch (_) {
      deck = FALLBACK;
    }
  }

  function onKey(ev) {
    if (ev.target.closest("input, textarea, [contenteditable]")) return;
    const key = ev.key;
    if (key === "ArrowRight" || key === " ") {
      ev.preventDefault();
      if (key === " ") {
        state.textVisible = !state.textVisible;
        renderCopy();
        publish();
      } else step(1);
    } else if (key === "ArrowLeft") {
      ev.preventDefault();
      step(-1);
    } else if (key === "ArrowDown") {
      ev.preventDefault();
      setItem(state.item + 1, 0);
    } else if (key === "ArrowUp") {
      ev.preventDefault();
      setItem(state.item - 1, 0);
    } else if (key === "x" || key === "X") {
      state.blank = !state.blank;
      renderCopy();
      publish();
    } else if (key === "b" || key === "B") {
      showBackground(state.bg + 1).then(publish);
    } else if (key === "l" || key === "L") {
      qrPanel.hidden = true;
    } else if (key === "t" || key === "T") {
      setTimer(!state.timerOn);
    } else if (key === "f" || key === "F") {
      if (!document.fullscreenElement) stageEl.requestFullscreen?.();
      else document.exitFullscreen?.();
    } else if (key === "h" || key === "H" || key === "?") {
      const open = helpEl.hidden;
      helpEl.hidden = !open;
      helpBtn.setAttribute("aria-pressed", open ? "true" : "false");
    } else if (/^[1-9]$/.test(key)) {
      setItem(Number(key) - 1, 0);
    }
  }

  async function start() {
    await loadDeck();
    drawQr();
    layers[0].src = BACKGROUNDS[0];
    try { if (layers[0].decode) await layers[0].decode(); } catch (_) {}
    renderCopy();
    try {
      transport = DisplayTransport.createTransport({
        kind: "broadcast",
        name: DisplayTransport.channelName(session)
      });
      transport.subscribe((raw) => {
        const msg = DisplayProtocol.parse(raw, session);
        if (msg) handle(msg);
      });
    } catch (err) {
      pairState.textContent = err.message;
    }
    setInterval(() => {
      if (state.remoteAlive && Date.now() - state.remoteAlive > 6000) {
        state.remoteAlive = 0;
        setPaired(false);
      }
      send("ping", snapshot());
    }, 2000);
  }

  helpBtn.addEventListener("click", () => {
    const open = helpEl.hidden;
    helpEl.hidden = !open;
    helpBtn.setAttribute("aria-pressed", open ? "true" : "false");
  });
  document.addEventListener("keydown", onKey);
  window.addEventListener("pagehide", () => transport && transport.close());

  start();
})();

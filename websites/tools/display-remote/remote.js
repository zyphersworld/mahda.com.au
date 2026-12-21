(() => {
  "use strict";

  const FALLBACK = {
    title: "Saturday market run-sheet",
    items: [
      { id: "welcome", title: "Welcome", parts: ["Welcome", "Doors open at 9"] }
    ]
  };

  const cardsEl = document.getElementById("cards");
  const statusEl = document.getElementById("status");
  const sessionInput = document.getElementById("session-input");
  const btnText = document.getElementById("btn-text");
  const btnBlank = document.getElementById("btn-blank");
  const btnTimer = document.getElementById("btn-timer");
  const btnAwake = document.getElementById("btn-awake");

  const params = new URLSearchParams(location.search);
  let session = params.get("session") || sessionStorage.getItem("mahda.display.session") || "";
  sessionInput.value = session;

  let deck = FALLBACK;
  let transport = null;
  let wakeLock = null;
  let wakeWanted = false;
  const view = {
    item: 0,
    part: 0,
    textVisible: true,
    blank: false,
    timerOn: false
  };

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function send(type, payload) {
    if (!transport) return;
    transport.send(DisplayProtocol.make(type, payload || {}, session, "remote"));
  }

  function connect() {
    if (transport) transport.close();
    session = (sessionInput.value || "").trim();
    sessionStorage.setItem("mahda.display.session", session);
    if (!session) {
      setStatus("Enter the session from the display QR code.");
      return;
    }
    try {
      transport = DisplayTransport.createTransport({
        kind: "broadcast",
        name: DisplayTransport.channelName(session)
      });
    } catch (err) {
      setStatus(err.message);
      return;
    }
    transport.subscribe((raw) => {
      const msg = DisplayProtocol.parse(raw, session);
      if (!msg || msg.from !== "display") return;
      if (msg.type === "display.state" || msg.type === "pong") applyState(msg.payload);
    });
    send("remote.hello", {});
    setStatus("Paired on session " + session + ". Waiting for the display…");
  }

  function applyState(payload) {
    if (!payload || typeof payload !== "object") return;
    if (Number.isFinite(Number(payload.item))) view.item = Number(payload.item);
    if (Number.isFinite(Number(payload.part))) view.part = Number(payload.part);
    if (typeof payload.textVisible === "boolean") view.textVisible = payload.textVisible;
    if (typeof payload.blank === "boolean") view.blank = payload.blank;
    if (typeof payload.timerOn === "boolean") view.timerOn = payload.timerOn;
    btnText.setAttribute("aria-pressed", view.textVisible ? "true" : "false");
    btnText.textContent = view.textVisible ? "Text on" : "Text off";
    btnBlank.setAttribute("aria-pressed", view.blank ? "true" : "false");
    btnTimer.setAttribute("aria-pressed", view.timerOn ? "true" : "false");
    highlight();
    setStatus("Connected to the display. Session " + session + ".");
  }

  function highlight() {
    for (const btn of cardsEl.querySelectorAll("[data-item]")) {
      const on = Number(btn.dataset.item) === view.item && Number(btn.dataset.part) === view.part;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  function renderCards() {
    cardsEl.replaceChildren();
    deck.items.forEach((item, itemIndex) => {
      const card = document.createElement("article");
      card.className = "card";
      const heading = document.createElement("h2");
      heading.textContent = item.title || ("Item " + (itemIndex + 1));
      card.appendChild(heading);
      (item.parts || []).forEach((part, partIndex) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "part";
        btn.dataset.item = String(itemIndex);
        btn.dataset.part = String(partIndex);
        btn.textContent = part;
        card.appendChild(btn);
      });
      cardsEl.appendChild(card);
    });
    highlight();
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
    renderCards();
  }

  async function requestWake() {
    if (!("wakeLock" in navigator)) {
      setStatus("Stay awake is not available in this browser. The remote still works.");
      btnAwake.setAttribute("aria-pressed", "false");
      wakeWanted = false;
      return;
    }
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => {
        btnAwake.setAttribute("aria-pressed", wakeWanted ? "true" : "false");
      });
      btnAwake.setAttribute("aria-pressed", "true");
      setStatus("Stay awake is on.");
    } catch (_) {
      setStatus("Could not keep the screen awake. Try again after tapping the page.");
      btnAwake.setAttribute("aria-pressed", "false");
      wakeWanted = false;
    }
  }

  async function releaseWake() {
    wakeWanted = false;
    if (wakeLock) {
      try { await wakeLock.release(); } catch (_) {}
      wakeLock = null;
    }
    btnAwake.setAttribute("aria-pressed", "false");
  }

  cardsEl.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-item]");
    if (!btn) return;
    send("show.part", { item: Number(btn.dataset.item), part: Number(btn.dataset.part) });
  });

  btnText.addEventListener("click", () => send("toggle.text"));
  btnBlank.addEventListener("click", () => send("toggle.background", { blank: !view.blank }));
  btnTimer.addEventListener("click", () => send(view.timerOn ? "timer.stop" : "timer.start"));
  btnAwake.addEventListener("click", () => {
    if (wakeWanted) releaseWake();
    else {
      wakeWanted = true;
      requestWake();
    }
  });

  sessionInput.addEventListener("change", connect);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && wakeWanted) requestWake();
  });
  window.addEventListener("pagehide", () => {
    send("remote.bye");
    if (transport) transport.close();
  });

  setInterval(() => send("ping"), 2000);

  loadDeck().then(connect);
})();

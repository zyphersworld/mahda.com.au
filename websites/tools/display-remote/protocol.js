/* Shared command envelope for the display and the remote.
   Both pages use the same type names. Incoming messages are allow-listed. */
(function (root) {
  "use strict";

  const TYPES = [
    "remote.hello",
    "remote.bye",
    "display.state",
    "show.item",
    "show.part",
    "toggle.text",
    "toggle.background",
    "nav.next",
    "nav.prev",
    "timer.start",
    "timer.stop",
    "ping",
    "pong"
  ];

  const ALLOWED = new Set(TYPES);

  function isPlainObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function make(type, payload, session, from) {
    if (!ALLOWED.has(type)) throw new Error("Unknown command: " + type);
    return {
      v: 1,
      type,
      payload: isPlainObject(payload) ? payload : {},
      seq: Date.now(),
      session: String(session || ""),
      from: from === "remote" ? "remote" : "display"
    };
  }

  function parse(raw, session) {
    let msg = raw;
    if (typeof raw === "string") {
      try { msg = JSON.parse(raw); } catch (_) { return null; }
    }
    if (!isPlainObject(msg)) return null;
    if (msg.v !== 1) return null;
    if (!ALLOWED.has(msg.type)) return null;
    if (session && msg.session && msg.session !== session) return null;
    if (msg.from !== "display" && msg.from !== "remote") return null;
    return {
      v: 1,
      type: msg.type,
      payload: isPlainObject(msg.payload) ? msg.payload : {},
      seq: Number(msg.seq) || 0,
      session: String(msg.session || ""),
      from: msg.from
    };
  }

  root.DisplayProtocol = { TYPES, make, parse };
})(typeof window !== "undefined" ? window : globalThis);

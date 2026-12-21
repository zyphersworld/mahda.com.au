/* Transport abstraction. BroadcastChannel is the live adapter.
   A later WebSocket or WebRTC adapter can implement the same send/subscribe/close shape. */
(function (root) {
  "use strict";

  function createBroadcastTransport(options) {
    const name = options && options.name;
    if (!name) throw new Error("BroadcastChannel name is required.");
    if (typeof BroadcastChannel !== "function") {
      throw new Error("This browser does not support BroadcastChannel.");
    }
    const channel = new BroadcastChannel(name);
    const listeners = new Set();
    channel.addEventListener("message", (ev) => {
      for (const fn of listeners) fn(ev.data);
    });
    return {
      kind: "broadcast",
      send(message) {
        channel.postMessage(message);
      },
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      close() {
        listeners.clear();
        channel.close();
      }
    };
  }

  function createTransport(options) {
    const kind = (options && options.kind) || "broadcast";
    if (kind === "broadcast") return createBroadcastTransport(options);
    throw new Error("Transport not available yet: " + kind);
  }

  function channelName(session) {
    return "mahda-display-remote:" + (session || "local");
  }

  root.DisplayTransport = { createTransport, createBroadcastTransport, channelName };
})(typeof window !== "undefined" ? window : globalThis);

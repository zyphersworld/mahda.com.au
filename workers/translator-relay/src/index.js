// Room relay for mahda.com.au/translator/. Passes short text messages between the people in a room.
// Nothing anyone says is stored or logged. A room exists while someone is in it, for six hours at most.
import { DurableObject } from 'cloudflare:workers';

const MAX_PEOPLE = 12;
const MAX_HOURS = 6;
const MAX_MESSAGES = 60; // per person, per 10 seconds
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const language = (l) => (/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(l) ? l : 'en');

export default {
  fetch(request, env) {
    const url = new URL(request.url), room = url.pathname.match(/^\/r\/([a-z2-7]{16})$/)?.[1];
    if (!room) return new Response('Not found', { status: 404 });
    if (!env.ALLOWED_ORIGINS.split(',').includes(request.headers.get('Origin'))) return new Response('Not allowed', { status: 403 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const id = clean(new URL(request.url).searchParams.get('id'), 24) || crypto.randomUUID().slice(0, 24);
    const [client, server] = Object.values(new WebSocketPair());
    for (const old of this.ctx.getWebSockets(id)) old.close(4000, 'replaced'); // the same person reconnecting
    if (this.open().length >= MAX_PEOPLE) {
      server.accept();
      server.close(4001, 'full');
    } else {
      this.ctx.acceptWebSocket(server, [id]);
      server.serializeAttachment({ id, name: '', lang: 'en', since: 0, count: 0 });
      if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + MAX_HOURS * 3600e3);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  open() { return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1); }

  send(message, except) {
    const text = JSON.stringify(message);
    for (const ws of this.open()) if (ws !== except) try { ws.send(text); } catch {}
  }

  people() { return this.open().map((ws) => ws.deserializeAttachment()).filter(Boolean).map(({ id, name, lang }) => ({ id, name, lang })); }

  webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 4000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    const me = ws.deserializeAttachment(), now = Date.now();
    if (now - me.since > 10e3) { me.since = now; me.count = 0; }
    if (++me.count > MAX_MESSAGES) return;
    if (m.t === 'me') { me.name = clean(m.name, 24); me.lang = language(m.lang); }
    ws.serializeAttachment(me);
    if (m.t === 'me') this.send({ t: 'people', people: this.people() });
    if (m.t === 'say' && clean(m.text, 1000)) {
      this.send({ t: 'say', from: me.id, name: me.name, lang: language(m.lang), text: clean(m.text, 1000), draft: m.draft === true, settle: m.settle === true }, ws);
    }
  }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {}
    const left = this.people();
    if (left.length) this.send({ t: 'people', people: left });
    else { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); }
  }

  webSocketError(ws) { return this.webSocketClose(ws, 1011); }

  alarm() { for (const ws of this.ctx.getWebSockets()) ws.close(4002, 'expired'); }
}

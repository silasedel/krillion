// Krillion — live match standings with no server of our own.
// Players in a match publish their scores as retained messages on public MQTT relays, so friends see each
// other live, and later arrivals still see earlier scores. Both relays are used at once: if one is down the
// other carries the match. Prompts never depend on this: they come from the match code alone.
(function () {
  'use strict';
  const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const KEEPALIVE_S = 150, PING_MS = 45000, EXPIRY_S = 7 * 86400, MAX_PAYLOAD = 6000;
  const enc = new TextEncoder(), dec = new TextDecoder();

  // ---------- just enough MQTT 5 ----------
  const u16 = n => [n >> 8 & 255, n & 255];
  const u32 = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255];
  const str = s => { const b = enc.encode(s); return [...u16(b.length), ...b]; };
  function varint(n) { const out = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; out.push(b); } while (n); return out; }
  const packet = (head, body) => new Uint8Array([head, ...varint(body.length), ...body]);
  // [value, next offset], or null when the bytes have not all arrived yet
  function readVarint(b, i) { let v = 0, m = 1; for (let k = 0; k < 4; k++) { if (i >= b.length) return null; const x = b[i++]; v += (x & 127) * m; if (!(x & 128)) return [v, i]; m *= 128; } throw new Error('bad length'); }

  const connectPacket = id => packet(0x10, [...str('MQTT'), 5, 2, ...u16(KEEPALIVE_S), 0, ...str(id)]);
  const subscribePacket = topic => packet(0x82, [...u16(1), 0, ...str(topic), 0]);
  const publishPacket = (topic, text) => packet(0x31, [...str(topic), 5, 2, ...u32(EXPIRY_S), ...enc.encode(text)]); // retained, expires

  function parsePublish(head, b) {
    const len = b[0] << 8 | b[1]; let i = 2 + len;
    const topic = dec.decode(b.subarray(2, i));
    if (head >> 1 & 3) i += 2; // packet id (QoS > 0)
    const [pl, at] = readVarint(b, i);
    return { topic, text: dec.decode(b.subarray(at + pl)) };
  }

  function create() {
  let room = null; // { base, pid, last, links, onPeer, onStatus }

  function openLink(R, url) {
    const link = { url, ws: null, up: false, tries: 0, timer: null, ping: null };
    const connect = () => {
      if (room !== R) return;
      let ws, buf = new Uint8Array(0);
      const retry = () => {
        clearInterval(link.ping); clearTimeout(link.timer);
        if (link.ws === ws) { link.up = false; link.ws = null; }
        if (room !== R) return;
        R.onStatus(status());
        link.timer = setTimeout(connect, Math.min(60000, 2000 * 2 ** link.tries++));
      };
      try { ws = new WebSocket(url, 'mqtt'); } catch (e) { return retry(); }
      link.ws = ws; ws.binaryType = 'arraybuffer';
      const send = p => { if (ws.readyState === 1) ws.send(p); };
      link.send = send;
      ws.onopen = () => send(connectPacket('k' + Math.random().toString(36).slice(2, 14)));
      ws.onclose = retry;
      ws.onmessage = e => {
        if (room !== R) return ws.close();
        const add = new Uint8Array(e.data), all = new Uint8Array(buf.length + add.length);
        all.set(buf); all.set(add, buf.length); buf = all;
        try {
          while (buf.length > 1) {
            const l = readVarint(buf, 1); if (!l || buf.length < l[0] + l[1]) break;
            const head = buf[0], body = buf.subarray(l[1], l[1] + l[0]); buf = buf.slice(l[1] + l[0]);
            const type = head >> 4;
            if (type === 2) { // CONNACK
              if (body[1] !== 0) { ws.close(); return; }
              link.up = true; link.tries = 0;
              send(subscribePacket(R.base + '/+'));
              if (R.last !== null) send(publishPacket(`${R.base}/${R.pid}`, R.last));
              link.ping = setInterval(() => send(new Uint8Array([0xC0, 0])), PING_MS);
              R.onStatus(status());
            } else if (type === 3) {
              const m = parsePublish(head, body); const pid = m.topic.slice(R.base.length + 1);
              if (pid === R.pid || !/^[a-z0-9]{6,20}$/.test(pid) || m.text.length > MAX_PAYLOAD) continue;
              let state = null; if (m.text) { try { state = JSON.parse(m.text); } catch (x) { continue; } }
              R.onPeer(pid, state, !!(head & 1)); // third: stored earlier, not sent just now
            }
          }
        } catch (x) { ws.close(); }
      };
    };
    connect();
    return link;
  }

  const status = () => !room ? 'off' : room.links.some(l => l.up) ? 'live' : 'connecting';

  // base: topic prefix for the match. onPeer(pid, state|null): another player's latest state (null = left).
  function join({ base, pid, onPeer, onStatus }) {
    leave();
    const R = room = { base, pid, last: null, links: [], onPeer, onStatus };
    R.links = RELAYS.map(u => openLink(R, u));
  }
  // state null removes this player from the match.
  function publish(state) {
    if (!room) return;
    room.last = state ? JSON.stringify(state) : '';
    room.links.forEach(l => { if (l.up) l.send(publishPacket(`${room.base}/${room.pid}`, room.last)); });
  }
  function leave() {
    const R = room; if (!R) return; room = null;
    R.links.forEach(l => { clearTimeout(l.timer); clearInterval(l.ping); if (l.ws) { const ws = l.ws; setTimeout(() => ws.close(), 300); } });
  }

  return { join, publish, leave, status };
  }
  window.Net = Object.assign(create(), { create }); // one connection for the match; create() makes others
})();

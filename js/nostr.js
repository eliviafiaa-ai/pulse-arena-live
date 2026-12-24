"use strict";
/* Minimal Nostr client for the Pulse Arena LIVE leaderboard.
   No account, no server of ours: scores are signed kind-30078
   (parameterized replaceable) events on public relays. Each device
   keeps an ephemeral keypair in localStorage; nothing secret is
   committed to the repo. BIP-340 Schnorr over secp256k1, BigInt math. */
(function () {
  const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
  const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  const Gx = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
  const Gy = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;
  const mod = (a, m = P) => ((a % m) + m) % m;
  function powmod(b, e, m = P) { let r = 1n; b = mod(b, m); while (e) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; } return r; }
  const inv = (a, m = P) => powmod(a, m - 2n, m);
  function add(A, B) {
    if (!A) return B; if (!B) return A;
    if (A.x === B.x && mod(A.y + B.y) === 0n) return null;
    const l = A.x === B.x && A.y === B.y
      ? mod(3n * A.x * A.x * inv(2n * A.y))
      : mod((B.y - A.y) * inv(B.x - A.x));
    const x = mod(l * l - A.x - B.x);
    return { x, y: mod(l * (A.x - x) - A.y) };
  }
  function mul(k, Pt = { x: Gx, y: Gy }) {
    let r = null, a = Pt; k = mod(k, N);
    while (k) { if (k & 1n) r = add(r, a); a = add(a, a); k >>= 1n; }
    return r;
  }
  const bytesToHex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  const hexToBytes = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));
  const intToBytes = (i) => hexToBytes(i.toString(16).padStart(64, "0"));
  const bytesToInt = (b) => BigInt("0x" + (bytesToHex(b) || "0"));
  async function sha256(data) {
    const buf = typeof data === "string" ? new TextEncoder().encode(data) : data;
    return new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
  }
  async function taggedHash(tag, msg) {
    const th = await sha256(tag);
    const all = new Uint8Array(th.length * 2 + msg.length);
    all.set(th, 0); all.set(th, th.length); all.set(msg, th.length * 2);
    return sha256(all);
  }
  function liftX(x) {
    if (x >= P) return null;
    const y2 = mod(powmod(x, 3n) + 7n);
    let y = powmod(y2, (P + 1n) / 4n);
    if (mod(y * y) !== y2) return null;
    if (y & 1n) y = P - y;
    return { x, y };
  }
  async function schnorrSign(msg32, seckeyBytes) {
    let d = bytesToInt(seckeyBytes);
    if (d === 0n || d >= N) throw new Error("bad key");
    const Pt = mul(d);
    if (Pt.y & 1n) d = N - d;
    const aux = crypto.getRandomValues(new Uint8Array(32));
    const t = intToBytes(d ^ bytesToInt(await taggedHash("BIP0340/aux", aux)));
    const nonceInput = new Uint8Array(96);
    nonceInput.set(t, 0); nonceInput.set(intToBytes(Pt.x), 32); nonceInput.set(msg32, 64);
    let k = mod(bytesToInt(await taggedHash("BIP0340/nonce", nonceInput)), N);
    if (k === 0n) throw new Error("bad nonce");
    const R = mul(k);
    if (R.y & 1n) k = N - k;
    const chalInput = new Uint8Array(96);
    chalInput.set(intToBytes(R.x), 0); chalInput.set(intToBytes(Pt.x), 32); chalInput.set(msg32, 64);
    const e = mod(bytesToInt(await taggedHash("BIP0340/challenge", chalInput)), N);
    const sig = new Uint8Array(64);
    sig.set(intToBytes(R.x), 0); sig.set(intToBytes(mod(k + e * d, N)), 32);
    return sig;
  }
  async function schnorrVerify(sig, msg32, pubkeyHex) {
    try {
      const r = bytesToInt(sig.slice(0, 32)), s = bytesToInt(sig.slice(32));
      if (r >= P || s >= N) return false;
      const Pt = liftX(BigInt("0x" + pubkeyHex));
      if (!Pt) return false;
      const chalInput = new Uint8Array(96);
      chalInput.set(sig.slice(0, 32), 0); chalInput.set(hexToBytes(pubkeyHex), 32); chalInput.set(msg32, 64);
      const e = mod(bytesToInt(await taggedHash("BIP0340/challenge", chalInput)), N);
      const R = add(mul(s), mul(N - e, Pt));
      return !!R && !(R.y & 1n) && R.x === r;
    } catch { return false; }
  }

  const KEY_STORE = "pulseArenaLiveKey.v1";
  function deviceKey() {
    try {
      let h = localStorage.getItem(KEY_STORE);
      if (!h || h.length !== 64) {
        h = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
        localStorage.setItem(KEY_STORE, h);
      }
      return h;
    } catch { return bytesToHex(crypto.getRandomValues(new Uint8Array(32))); }
  }
  const seckey = deviceKey();
  const pubkey = mul(BigInt("0x" + seckey)).x.toString(16).padStart(64, "0");

  const RELAYS = ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net"];
  const TAG = "pulse-arena-live-v1";
  const entries = new Map(); // nameLower -> {name, score, ts, pubkey}
  const listeners = [];
  let connected = 0, lastError = "";

  function emit() {
    const list = [...entries.values()].sort((a, b) => b.score - a.score);
    for (const fn of listeners) try { fn(list); } catch {}
  }
  async function handleEvent(ev) {
    if (!ev || ev.kind !== 30078 || !Array.isArray(ev.tags)) return;
    if (!ev.tags.some((t) => t[0] === "t" && t[1] === TAG)) return;
    let data; try { data = JSON.parse(ev.content); } catch { return; }
    const name = String(data.name || "").slice(0, 12).trim();
    const score = Math.floor(Number(data.score));
    if (!name || !Number.isFinite(score) || score <= 0 || score > 500000) return;
    const idBytes = await sha256(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]));
    if (bytesToHex(idBytes) !== ev.id) return;
    if (!(await schnorrVerify(hexToBytes(ev.sig), idBytes, ev.pubkey))) return;
    const key = name.toLowerCase();
    const prev = entries.get(key);
    if (!prev || score > prev.score) {
      entries.set(key, { name, score, ts: data.ts || ev.created_at * 1000, pubkey: ev.pubkey });
      emit();
    }
  }
  const sockets = [];
  function connect(url) {
    let ws;
    try { ws = new WebSocket(url); } catch { return; }
    sockets.push(ws);
    ws.onopen = () => {
      connected++;
      ws.send(JSON.stringify(["REQ", "pulse-live", { kinds: [30078], "#t": [TAG], limit: 200 }]));
      emit();
    };
    ws.onmessage = (m) => {
      try {
        const msg = JSON.parse(m.data);
        if (msg[0] === "EVENT") handleEvent(msg[2]);
      } catch {}
    };
    ws.onerror = () => { lastError = url; };
    ws.onclose = () => {
      connected = Math.max(0, connected - 1); emit();
      setTimeout(() => connect(url), 8000);
    };
  }
  RELAYS.forEach(connect);

  async function publish(name, score) {
    const created = Math.floor(Date.now() / 1000);
    const tags = [["d", TAG + ":" + name.toLowerCase()], ["t", TAG]];
    const content = JSON.stringify({ name, score, ts: Date.now() });
    const idBytes = await sha256(JSON.stringify([0, pubkey, created, 30078, tags, content]));
    const sig = await schnorrSign(idBytes, hexToBytes(seckey));
    const ev = { id: bytesToHex(idBytes), pubkey, created_at: created, kind: 30078, tags, content, sig: bytesToHex(sig) };
    let sent = 0;
    for (const ws of sockets) if (ws.readyState === 1) { ws.send(JSON.stringify(["EVENT", ev])); sent++; }
    const key = name.toLowerCase();
    const prev = entries.get(key);
    if (!prev || score > prev.score) { entries.set(key, { name, score, ts: Date.now(), pubkey }); emit(); }
    return { sent, eventId: ev.id };
  }

  window.LiveBoard = {
    entries: () => [...entries.values()].sort((a, b) => b.score - a.score),
    publish,
    onUpdate: (fn) => { listeners.push(fn); fn(window.LiveBoard.entries()); },
    status: () => ({ connected, relays: RELAYS.length, lastError, pubkey: pubkey.slice(0, 8) }),
    _test: { schnorrSign, schnorrVerify, sha256, bytesToHex, hexToBytes, mul },
  };
})();

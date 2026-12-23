// Krillion — game logic, modes, persistence and UI.
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { TIERS, tierOf, parseAnswers } = window.Match;

  // tier icons in their natural colors (Too Clever borrows the fish, tinted green)
  const BIG_ICON = { plankton: 'bubblesBig', schooler: 'fishBig', rare: 'squidBig', deep: 'anglerBig', million: 'shrimp' }; // 2 px per CSS px
  const ICON_SPR = { plankton: ['bubbles'], schooler: ['fish2'], rare: ['squidIcon'], deep: ['angler'], million: ['shrimpIcon'] };
  ICON_SPR.none = ['silhouette', '#4a5b72'];
  const READ_MS = 3000, ANSWER_MS = 25000, PER_GAME = 7, MAX_SCORE = 700;
  const EPOCH = '2026-09-01'; // Daily Dive #1
  const PACKS = [
    { key: 'geography', name: 'Geography' },
    { key: 'movies', name: 'Movies & TV' },
    { key: 'sports', name: 'Sports' },
    { key: 'gaming', name: 'Gaming' },
    { key: 'minecraft', name: 'Minecraft' },
    { key: 'horses', name: 'Horses' },
    { key: 'food', name: 'Food & Drink' },
    { key: 'science', name: 'Science & Nature' },
    { key: 'music', name: 'Music' },
    { key: 'language', name: 'Language & Lit' },
    { key: 'pop', name: 'Pop Culture' },
    { key: 'fun', name: 'Fun & Random' },
  ];

  // ---------- question pool ----------
  const DB = window.KRILLION;
  const QS = (window.KRILLION.questions || []).slice().sort((a, b) => a.id < b.id ? -1 : 1);
  // difficulty re-rated for a casual teen / young-adult audience (data/difficulty.js)
  const DIFF_OVERRIDE = window.KRILLION.difficulty || {};
  QS.forEach(q => { if (DIFF_OVERRIDE[q.id]) q.diff = DIFF_OVERRIDE[q.id]; });
  // plain-language rewrites of confusing prompts (data/wording.js)
  const WORDING = window.KRILLION.wording || {};
  QS.forEach(q => { if (WORDING[q.id]) q.q = WORDING[q.id]; });
  // Daily & Unlimited: easy only. Themed packs: 4 easy, 3 medium.
  const MIX = ['easy', 'easy', 'easy', 'easy', 'easy', 'easy', 'easy']; // Daily & Unlimited: only questions ~90% of players can answer
  const PACK_MIX = ['easy', 'easy', 'easy', 'easy', 'medium', 'medium', 'medium'];
  // abstract "Name something that…" prompts: fun in small doses, at most one per dive
  const isVague = q => /^(name|give) (something|anything|a thing|an object|an item)\b/i.test(q.q);
  const FALLBACK = { easy: ['easy', 'medium', 'hard'], medium: ['medium', 'easy', 'hard'], hard: ['hard', 'medium', 'easy'] };
  const BY_ID = new Map(QS.map(q => [q.id, q]));
  // The prompts in play for daily, Unlimited and multiplayer (data/pool.js). Themed packs add harder ones; the rest only serve past dailies and old dive logs.
  const IN_POOL = new Set(window.KRILLION.pool || QS.map(q => q.id));
  const POOL = QS.filter(q => IN_POOL.has(q.id));
  const LEGACY = QS.filter(q => !q.id.startsWith('new-')); // what past dailies were drawn from
  // Minecraft and horse prompts count as their own topics, including the older ones filed under other packs.
  const HORSE_IDS = new Set(['sci-0149', 'spo-0062', 'spo-0063']);
  QS.forEach(q => { q.topic = /\bminecraft\b/i.test(q.q) ? 'minecraft' : HORSE_IDS.has(q.id) ? 'horses' : q.pack; });
  // which prompts each themed pack holds (data/pool.js); a prompt can be in more than one
  const PACK_SETS = Object.fromEntries(Object.entries(window.KRILLION.packs || {}).map(([k, ids]) => [k, new Set(ids)]));
  const inPack = (q, key) => PACK_SETS[key] ? PACK_SETS[key].has(q.id) : q.pack === key || q.topic === key;

  // ---------- RNG ----------
  function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuffle(arr, r = Math.random) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ---------- dates ----------
  const pad = n => String(n).padStart(2, '0');
  const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayKey = () => dateKey(new Date());
  const dayIndex = k => Math.round((parseKey(k) - parseKey(EPOCH)) / 86400000);
  const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
  const prettyDate = k => parseKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  function msToMidnight() { const n = new Date(); const m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1); return m - n; }
  function hms(ms) { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; }

  // ---------- daily selection (deterministic, same for everyone) ----------
  const packOrderCache = {};
  function packOrder(p) {
    if (!packOrderCache[p]) packOrderCache[p] = shuffle(LEGACY.filter(q => q.pack === p), rng(strHash('krillion-pack-v1-' + p)));
    return packOrderCache[p];
  }
  // Daily & Unlimited draw each prompt's topic at random with these weights: thinking topics lead,
  // entertainment trails, and any dive can come out science-heavy, geography-heavy or mixed.
  const WEIGHTS = { science: 3, geography: 2.6, general: 2, language: 1.4, fun: 1.3, sports: 0.9, gaming: 0.9, pop: 0.9, music: 0.6, movies: 0.45 };
  // From this date on (and in Unlimited and multiplayer right away) prompts come from the pool.
  // Minecraft and horses are small topics with packs of their own: each turns up in about one dive in ten. Earlier dailies never change.
  const POOL_FROM = '2026-12-20';
  // Dives that were already live when the pool changed stay exactly as they were.
  const FIXED = { '2026-12-19': ['spo-0062', 'new-0372', 'new-0335', 'gen-0181', 'sch-0028', 'mus-0003', 'new-0213'] };
  const TOPIC_WEIGHTS = { fun: 3.2, general: 2.6, science: 1.4, language: 1.2, sports: 1.1, pop: 1.2, geography: 1.2, movies: 0.9, gaming: 0.9, music: 0.8, minecraft: 0.2, horses: 0.2 };
  const CAPPED = ['minecraft', 'horses']; // at most one of each per dive
  const MAX_VAGUE = 4; // "Name something…" prompts per dive
  function pickPack(rand, exclude, weights = WEIGHTS) {
    const opts = Object.entries(weights).filter(([p]) => !exclude.has(p));
    let x = rand() * opts.reduce((n, [, w]) => n + w, 0);
    for (const [p, w] of opts) { if ((x -= w) <= 0) return p; }
    return opts[opts.length - 1][0];
  }
  // "Name a character from <show>" style prompts need you to have watched that thing: Themed Packs only
  const isFandom = q => /\b(character|villain|cast member|episode)\b/i.test(q.q);
  const casualOK = q => q.diff === 'easy' && !isFandom(q);
  const ENTERTAINMENT = ['pop', 'movies', 'music'];

  // topics that may not be drawn again in this dive
  const fullTopics = picks => new Set([
    ...(picks.filter(q => ENTERTAINMENT.includes(q.topic)).length >= 2 ? ENTERTAINMENT : []),
    ...CAPPED.filter(t => picks.filter(q => q.topic === t).length >= 1)]);

  // An endless series of dives from one seed, the same on every device. Each topic is walked in a seeded order,
  // so a prompt only comes back once its whole topic has been used.
  const seriesCache = new Map();
  function seriesIds(seed, n) {
    let c = seriesCache.get(seed);
    if (!c) seriesCache.set(seed, c = { r: rng(strHash(seed)), topics: {}, dives: [] });
    const topic = t => c.topics[t] || (c.topics[t] = { at: 0, qs: shuffle(POOL.filter(q => q.topic === t), rng(strHash(seed + '|' + t))) });
    while (c.dives.length < n) {
      const picks = [];
      for (let tries = 0; picks.length < PER_GAME && tries < 200; tries++) {
        const T = topic(pickPack(c.r, fullTopics(picks), TOPIC_WEIGHTS));
        for (let k = 0; k < T.qs.length; k++) {
          const q = T.qs[(T.at + k) % T.qs.length];
          if (picks.includes(q) || (isVague(q) && picks.filter(isVague).length >= MAX_VAGUE)) continue;
          picks.push(q); T.at = (T.at + k + 1) % T.qs.length; break;
        }
      }
      c.dives.push(picks.map(q => q.id));
    }
    return c.dives[n - 1];
  }

  function dailyIds(key) {
    if (FIXED[key]) return FIXED[key].slice();
    if (key >= POOL_FROM) return seriesIds('krillion-daily-v6', Math.round((parseKey(key) - parseKey(POOL_FROM)) / 86400000) + 1);
    const d = Math.max(0, dayIndex(key));
    const r = rng(strHash('krillion-daily-v3-' + key));
    const allowVague = d % 3 === 0; // "Name something that…" at most one, on some days only
    const picks = [], used = new Map();
    for (let slot = 0, tries = 0; picks.length < PER_GAME && tries < 60; tries++) {
      const ent = picks.filter(q => ENTERTAINMENT.includes(q.pack)).length;
      const p = pickPack(r, new Set(ent >= 2 ? ENTERTAINMENT : []));
      const ord = packOrder(p); if (!ord.length) continue;
      const n = used.get(p) || 0; const start = (d * 5 + n * 17) % ord.length;
      const vagueBlocked = !allowVague || picks.some(isVague);
      for (let k = 0; k < ord.length; k++) {
        const c = ord[(start + k) % ord.length];
        if (casualOK(c) && !picks.includes(c) && !(vagueBlocked && isVague(c))) { picks.push(c); used.set(p, n + 1); break; }
      }
    }
    let k = 0; while (picks.length < PER_GAME && k < LEGACY.length) { const q = LEGACY[(d * 7 + k++) % LEGACY.length]; if (!picks.includes(q) && casualOK(q)) picks.push(q); }
    return picks.map(q => q.id);
  }
  // Fresh prompts first. Everything you have been shown is remembered, oldest first (store.recent): a prompt comes
  // back only when the unseen ones of its kind run out, and then the one you saw longest ago. Topics you have
  // nearly used up are drawn less often, prompts about the same thing are kept apart, and the coming Daily Dives
  // are left alone. others: sets of prompts the rest of the match has already seen.
  function randomIds(pack, others = []) {
    const pool = pack ? QS.filter(q => inPack(q, pack)) : POOL, seen = store.recent;
    const pos = new Map(seen.map((id, i) => [id, (i + 1) / seen.length])), soon = new Set();
    if (!pack) for (let d = 0; d < 7; d++) dailyIds(addDays(todayKey(), d)).forEach(id => soon.add(id));
    const age = new Map(pool.map(q => [q, Math.ceil(12 * (pos.get(q.id) || 0)) + 4 * others.filter(o => o.has(q.id)).length + (soon.has(q.id) ? 1 : 0)]));
    const sh = shuffle(pool).sort((a, b) => age.get(a) - age.get(b)); // 0 = new to everyone
    const lately = new Set(seen.slice(-21).map(id => (BY_ID.get(id) || {}).cat)), picks = [];
    const ok = x => !picks.includes(x) && !(isVague(x) && picks.filter(isVague).length >= MAX_VAGUE);
    const apart = x => !lately.has(x.cat) && !picks.some(p => p.cat === x.cat);
    const take = test => { // the freshest match; a look-alike only when nothing else is as fresh
      const c = sh.filter(x => ok(x) && test(x)); if (!c.length) return false;
      const best = age.get(c[0]); picks.push(c.find(x => age.get(x) === best && apart(x)) || c[0]); return true;
    };
    if (pack) {
      for (const want of PACK_MIX) {
        const [w1, w2] = FALLBACK[want];
        take(x => x.diff === w1 && !age.get(x)) || take(x => x.diff === w2 && !age.get(x)) || take(x => x.diff === w1 || x.diff === w2);
      }
    } else {
      const left = {}; for (const q of pool) { const t = left[q.topic] || (left[q.topic] = [0, 0]); t[0]++; if (!age.get(q)) t[1]++; }
      const weights = Object.fromEntries(Object.entries(TOPIC_WEIGHTS).map(([t, w]) => [t, left[t] ? w * (0.25 + 0.75 * left[t][1] / left[t][0]) : 0]));
      for (let tries = 0; picks.length < PER_GAME && tries < 60; tries++) { const t = pickPack(Math.random, fullTopics(picks), weights); take(x => x.topic === t); }
    }
    while (picks.length < PER_GAME && take(() => true));
    for (const q of sh) { if (picks.length >= PER_GAME) break; if (!picks.includes(q)) picks.push(q); }
    return shuffle(picks).map(q => q.id);
  }
  const markSeen = id => { store.recent = [...store.recent.filter(x => x !== id), id].slice(-4000); };
  // which pool prompts I have seen, one bit each, so a match host can pick around everyone
  function seenBits() {
    const s = new Set(store.recent), b = new Uint8Array(Math.ceil(POOL.length / 8)); POOL.forEach((q, i) => { if (s.has(q.id)) b[i >> 3] |= 1 << (i & 7); });
    return btoa(String.fromCharCode(...b));
  }
  function seenFrom(text) {
    const out = new Set(); let b; try { b = atob(text); } catch (e) { return out; }
    POOL.forEach((q, i) => { if (b.charCodeAt(i >> 3) >> (i & 7) & 1) out.add(q.id); }); return out;
  }

  // ---------- scores that learn ----------
  // Each player's answers (question and a hash, under a random id, no name) are shared over the relays; everyone
  // adds them up and js/learn.js turns the counts into small score changes. Kept out of the main save: it is bigger.
  const VKEY = 'krillion.votes', VOTES_MAX = 420, VOTERS_MAX = 80;
  let votes = { id: '', mine: {}, others: {} }, tally = null, voteNet = null, voteTimer = null;
  const voteHash = name => (strHash(window.Match.norm(name)) % 1679616).toString(36).padStart(4, '0');
  function loadVotes() { try { const v = JSON.parse(localStorage.getItem(VKEY)); if (v && v.mine && v.others) votes = v; } catch (e) { /* none yet */ } if (!votes.id) votes.id = randomId(); }
  function saveVotes() { try { localStorage.setItem(VKEY, JSON.stringify(votes)); } catch (e) {} }
  function counts(qid) {
    if (!tally) {
      tally = new Map();
      for (const v of [votes.mine, ...Object.values(votes.others).map(o => window.Learn.unpack(o.v))]) for (const [q, h] of Object.entries(v)) {
        const t = tally.get(q) || { n: 0, by: {} }; t.n++; t.by[h] = (t.by[h] || 0) + 1; tally.set(q, t);
      }
    }
    return tally.get(window.Learn.shortId(qid));
  }
  // a dead rat is never worth more than Rare
  const capRat = (name, pts) => /\bdead rats?\b/.test(window.Match.norm(name)) ? Math.min(60, pts) : pts;
  const livePoints = (q, ans) => { const t = counts(q.id); return capRat(ans.name, t ? window.Learn.adjust(ans.score, t.by[voteHash(ans.name)] || 0, t.n) : ans.score); };
  // the scores of a dive are settled when it starts: { prompt number: { answer hash: points } } where they differ
  const settleScores = ids => ids.map(id => { const q = BY_ID.get(id), out = {}; if (counts(id)) for (const a of parseAnswers(q).list) { const p = livePoints(q, a); if (p !== a.score) out[voteHash(a.name)] = p; } return out; });
  const pointsOf = ans => (G.adj && G.adj[G.idx] && G.adj[G.idx][voteHash(ans.name)]) || ans.score;
  function castVote(qid, name) {
    const k = window.Learn.shortId(qid); delete votes.mine[k]; votes.mine[k] = voteHash(name);
    const keys = Object.keys(votes.mine); keys.slice(0, Math.max(0, keys.length - VOTES_MAX)).forEach(x => delete votes.mine[x]);
    tally = null; saveVotes();
  }
  function syncVotes() { // share mine and fetch everyone else's, then hang up
    if (!voteNet) {
      const net = voteNet = Net.create(), where = /\.github\.io$/.test(location.hostname) ? 'live' : 'dev';
      net.join({ base: 'kr2/votes-' + strHash('krillion-votes-1|' + where).toString(16), pid: votes.id, onStatus: () => {}, onPeer: (id, s) => {
        if (!s || typeof s.v !== 'string') return;
        votes.others[id] = { t: Date.now(), v: s.v.slice(0, 6000) }; tally = null;
        const ids = Object.keys(votes.others); if (ids.length > VOTERS_MAX) delete votes.others[ids.sort((a, b) => votes.others[a].t - votes.others[b].t)[0]];
      } });
    }
    if (Object.keys(votes.mine).length) voteNet.publish({ v: window.Learn.pack(votes.mine) });
    clearTimeout(voteTimer); voteTimer = setTimeout(() => { saveVotes(); if (voteNet) voteNet.leave(); voteNet = null; }, 25000);
  }

  // ---------- persistence ----------
  const SKEY = 'krillion.v1';
  const DEFAULTS = () => ({ v: 1, settings: { sound: true, volume: 0.5, ambience: true, motion: 'full', showMeta: true }, daily: {}, archive: {}, history: [], recent: [], active: null, tiers: {}, seenHelp: false, mp: { pid: '', name: '', code: '', host: '' }, rooms: {} });
  let store = DEFAULTS();
  function load() {
    try { const raw = localStorage.getItem(SKEY); if (raw) { const s = JSON.parse(raw); store = Object.assign(DEFAULTS(), s); store.settings = Object.assign(DEFAULTS().settings, s.settings || {}); } } catch (e) { /* private mode */ }
  }
  function save() { try { localStorage.setItem(SKEY, JSON.stringify(store)); } catch (e) {} }

  // ---------- game state ----------
  let G = null; // active game
  let tickTimer = null, lastTickSec = -1;

  function newGame(mode, key, round) {
    const m = mode === 'multi' ? parseInvite(key) : null;
    const ids = m ? (round && round.ids) || seriesIds('krillion-match-v2-' + m.code, m.round) : mode === 'daily' || mode === 'archive' ? dailyIds(key) : randomIds(mode === 'pack' ? key : null);
    return { mode, key, ids, adj: (round && round.adj) || settleScores(ids), idx: 0, results: [], score: 0, depth: 0, phase: 'answering', phaseEnd: Date.now() + ANSWER_MS, input: '', tries: [], startedAt: Date.now() };
  }
  const oneShot = () => G && (G.mode === 'daily' || G.mode === 'multi'); // one scored attempt: no restart, no pausing
  const curQ = () => BY_ID.get(G.ids[G.idx]);

  // the answers load in the background after the page: anything that needs them waits here for the last of them
  function needAnswers(then) { if (DB.ready) return false; document.body.classList.add('loading'); const at = needAnswers.n = (needAnswers.n || 0) + 1; DB.whenReady(() => { document.body.classList.remove('loading'); if (at === needAnswers.n) then(); }); return true; }
  function startGame(mode, key) {
    Sound.unlock(); if (needAnswers(() => startGame(mode, key))) return;
    if (G) { if (G.mode === mode && G.key === key && mode !== 'unlimited') return showGame(); return leaveThen(() => startGame(mode, key)); }
    if (mode === 'daily') {
      key = todayKey();
      if (store.daily[key]) { return showResults(store.daily[key]); }
    }
    if (mode === 'multi') { const e = matchEntry(key); if (e) return showResults(e); lastDive = null; }
    G = newGame(mode, key, mode === 'multi' ? roundPlan(key) : null);
    store.active = G; save();
    Sound.start();
    Ocean.setDepth(0, { instant: true });
    showGame(true);
    beginQuestion(0, true);
    syncMatch();
  }

  const INTRO_MS = 2200, MULTI_INTRO_MS = 3400;
  function beginQuestion(i, fresh) {
    G.idx = i; G.input = ''; G.tries = []; markSeen(G.ids[i]);
    const INTRO = G.mode === 'multi' ? MULTI_INTRO_MS : INTRO_MS;
    if (fresh) { // first prompt: the shrimp dives off the boat before the clock starts
      G.phase = 'intro'; G.phaseEnd = Date.now() + INTRO;
      Ocean.setView('intro', true); Ocean.setMode('ask');
      Ocean.setDepth(-250, { instant: true }); Ocean.setDepth(-180, { duration: INTRO - 200 });
    } else { G.phase = 'answering'; G.phaseEnd = Date.now() + ANSWER_MS; Sound.go(); Ocean.setDepth(G.depth, { duration: 900 }); }
    save(); renderQuestion(); if (G.mode === 'multi') publishMe();
  }

  function setPhase(p, ms) { G.phase = p; G.phaseEnd = ms ? Date.now() + ms : 0; save(); }

  function tick() {
    if (!G || G.pausedLeft !== undefined) return;
    const now = Date.now();
    if (G.phase === 'reading') { setPhase('answering', ANSWER_MS); renderPhase(); // legacy saved state
    } else if (G.phase === 'intro') {
      const left = G.phaseEnd - now; $('#intro-n').textContent = Math.max(1, Math.ceil(left / 1000));
      if (left <= 0) { setPhase('answering', ANSWER_MS); Sound.go(); Ocean.setView('game'); Ocean.setDepth(0, { instant: true }); renderPhase(); }
    } else if (G.phase === 'answering') {
      const left = Math.max(0, G.phaseEnd - now);
      const frac = left / ANSWER_MS; const sec = Math.ceil(left / 1000);
      $('#timer-num').textContent = sec;
      $('#timer-hand').style.transform = `rotate(${((ANSWER_MS - left) * 0.06).toFixed(1)}deg)`; // sonar sweep: once around every 6 seconds
      $('#time-fill').style.width = `${frac * 100}%`;
      const urgent = left <= 5000;
      $('#timer').classList.toggle('urgent', urgent); $('#time-fill').classList.toggle('urgent', urgent);
      if (sec !== lastTickSec && urgent && sec > 0) { lastTickSec = sec; Sound.tick(true); }
      if (left <= 0) timeUp();
    } else if (G.phase === 'locked') tickLocked(now); else if (G.phase === 'race') tickRace(now);
  }

  function submit() {
    if (!G || G.phase !== 'answering') return;
    const inp = $('#answer'); const val = inp.value.trim();
    if (!val) { shake(); Sound.dup(); return; }
    const n = window.Match.norm(val);
    needVocab();
    // Enter on the corrected spelling: it is now spelled right, so it goes through the normal check
    const typed = pendingSuggest && pendingSuggest.n === n ? pendingSuggest.typed : val;
    const m = window.Match.matchExact(curQ(), val) || window.Match.matchLoose(curQ(), val);
    if (m) return accept(m.answer, typed, m.label && m.label !== m.answer.name ? m.label : undefined); // show the name they used
    const mc = window.Match.matchContained(curQ(), val);
    if (mc) return accept(mc.answer, typed, titleCase(val), mc);
    const sg = window.Match.suggest(curQ(), val);
    if (sg) {
      // fill the correction into the box; submitting again confirms it, editing cancels it
      // show the closest name the player was aiming at ("quen" -> "Qwen"), not necessarily the official one
      const fix = sg.label || sg.answer.name;
      pendingSuggest = { n: window.Match.norm(fix), typed: val };
      $('#sg-fix').textContent = `“${fix}”`;
      $('#suggest-box').hidden = false; $('#feedback').textContent = '';
      inp.value = fix; G.input = inp.value; save();
      inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); Sound.hint();
      return;
    }
    if (G.tries.some(t => window.Match.norm(t) === n)) { feedback(`Already tried "${val}".`, 'warn'); Sound.dup(); }
    else { G.tries.push(val); feedback(`"${val}" isn't on our list. Try again!`, 'bad'); Sound.wrong(); renderTries(); }
    shake(); inp.select(); G.input = inp.value; save(); // keep the wrong answer in the box (selected, so typing replaces it)
  }

  // the spelling list is filled in the background; anything still missing is added before the first answer is checked
  let vocabAt = 0;
  function fillVocab(n) { if (vocabAt < QS.length) { window.Match.addVocab(QS.slice(vocabAt, vocabAt + n)); vocabAt += n; } }
  const needVocab = () => fillVocab(QS.length);
  DB.whenReady(function idle() { if (vocabAt >= QS.length) return; fillVocab(60); setTimeout(idle, 40); });
  let pendingSuggest = null;
  function clearSuggest() { pendingSuggest = null; $('#suggest-box').hidden = true; }
  const titleCase = s => s.trim().replace(/\s+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  function accept(ans, input, display, mc) {
    clearSuggest();
    castVote(G.ids[G.idx], ans.name); ans = Object.assign({}, ans, { score: mc ? Math.max(pointsOf(ans), window.Match.containedScore(ans.score, mc.detail, mc.mc, mc.plain)) : pointsOf(ans) }); ans.score = capRat(`${ans.name} / ${input}`, ans.score);
    const t = tierOf(ans.score);
    // display: what the player typed when it was a longer phrase containing a valid answer
    G.results[G.idx] = { id: G.ids[G.idx], answer: display || ans.name, matched: ans.name, input, score: ans.score, tries: G.tries.slice() };
    G.sinkFrom = G.depth; G.score += ans.score; G.depth += t.depth;
    store.tiers[t.score] = (store.tiers[t.score] || 0) + 1;
    if (G.mode === 'multi') Sound.send(); else Sound.correct(tierOf(ans.score).score);
    syncMatch();
    if (G.mode === 'multi') lockIn(); else sink();
  }

  function miss(reason) {
    G.results[G.idx] = { id: G.ids[G.idx], answer: null, input: $('#answer').value.trim() || G.tries[G.tries.length - 1] || '', score: 0, tries: G.tries.slice(), reason };
    syncMatch();
    if (G.mode === 'multi') Sound.send(); else Sound.miss();
    if (G.mode === 'multi') return lockIn();
    setPhase('reveal');
    renderReveal(true);
  }

  function timeUp() {
    if (!G || G.phase !== 'answering') return;
    const val = ($('#answer').value || G.input || '').trim();
    if (val) { // out of time: a misspelling is corrected for them, the same way as when they submit it
      needVocab(); clearSuggest();
      const m = window.Match.matchExact(curQ(), val) || window.Match.matchLoose(curQ(), val); if (m) return accept(m.answer, val, m.label && m.label !== m.answer.name ? m.label : undefined);
      const mc = window.Match.matchContained(curQ(), val); if (mc) return accept(mc.answer, val, titleCase(val), mc);
      const sg = window.Match.suggest(curQ(), val), fix = sg && (sg.typo || sg.base) && sg.label;
      if (fix) { const x = window.Match.matchExact(curQ(), fix); if (x) return accept(x.answer, val, x.label && x.label !== x.answer.name ? x.label : undefined); }
      if (!G.tries.includes(val)) G.tries.push(val);
    }
    miss('time');
  }
  function skip() { if (G && G.phase === 'answering') miss('skip'); else if (G && G.phase === 'reading') { setPhase('answering', ANSWER_MS); renderPhase(); } }

  function next() {
    if (!G || G.phase !== 'reveal') return;
    Sound.click();
    if (G.idx < PER_GAME - 1) beginQuestion(G.idx + 1); else finish();
  }

  function finish(silent) {
    const entry = { mode: G.mode, key: G.key, ids: G.ids, results: G.ids.map((id, i) => G.results[i] || { id, answer: null, input: '', score: 0, tries: [], reason: 'surfaced' }), score: G.score, depth: G.depth, at: Date.now() };
    if (G.mode === 'daily') { entry.dayNo = dayIndex(G.key) + 1; store.daily[G.key] = entry; }
    if (G.mode === 'archive') { const a = store.archive[G.key] || { best: 0, plays: 0 }; a.plays++; a.best = Math.max(a.best, entry.score); store.archive[G.key] = a; entry.dayNo = dayIndex(G.key) + 1; }
    store.history.push(entry); if (store.history.length > 400) store.history.splice(0, store.history.length - 400);
    G.ids.forEach(markSeen); syncVotes();
    if (G.mode === 'multi') lastDive = { r: parseInvite(G.key).round, q: PER_GAME, ph: 'done', p: entry.results.map(r => r.score), a: entry.results.map(r => r.answer || r.input || '') };
    store.active = null; G = null; hideRace(); recordMatch(entry); save();
    if (silent) return;
    Sound.finish();
    showResults(entry, true);
  }

  function abandon(silent) {
    if (!G) return;
    if (!G.results[G.idx]) { G.results[G.idx] = G.results[G.idx] || { id: G.ids[G.idx], answer: null, input: '', score: 0, tries: G.tries.slice(), reason: 'surfaced' }; }
    finish(silent);
  }
  // Throw away a practice dive (Unlimited / Pack / Archive) without recording it.
  function discardDive() { store.active = null; G = null; save(); Ocean.setDepth(0, { instant: true }); }
  const DAILY_LEAVE = "Leave today's Daily Dive? You only get one attempt a day, so it ends now and scores what you have so far.";
  const MATCH_LEAVE = 'Leave this match dive? Everyone gets one attempt per round, so yours ends now with the score you have so far.';
  // Leave the current dive (confirming when needed), then run fn.
  function leaveThen(fn) {
    if (!G) return fn();
    if (oneShot()) return confirmBox(G.mode === 'daily' ? DAILY_LEAVE : MATCH_LEAVE, () => { abandon(true); fn(); });
    const answered = G.results.filter(Boolean).length;
    if (!answered) { discardDive(); return fn(); }
    confirmBox('Quit this dive? Its progress will be thrown away.', () => { discardDive(); fn(); });
  }
  function quitDive() { Sound.click(); leaveThen(showTitle); }
  function restartDive() {
    if (!G) return;
    Sound.click();
    if (G.mode === 'daily') return toast("The Daily Dive can't be restarted. It's one attempt per day.");
    if (G.mode === 'multi') return toast("A match dive can't be restarted. It's one attempt per round.");
    const { mode, key } = G;
    const go = () => { discardDive(); startGame(mode, key); };
    if (!G.results.filter(Boolean).length) return go();
    confirmBox('Restart with 7 fresh prompts? This dive will be thrown away.', go);
  }

  // ---------- rendering: screens ----------
  function show(id) {
    $$('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + id));
    document.body.dataset.screen = id;
    $('#gauge').classList.toggle('active', id === 'game');
  }

  function showTitle() {
    if (G) return showGame();
    show('title'); Ocean.setView('title'); updateTitle();
    setTimeout(() => $('#btn-begin').focus({ preventScroll: true }), 50);
  }
  function updateTitle() {
    const k = todayKey(); const done = store.daily[k];
    $('#begin-label').textContent = G ? 'RESUME DESCENT' : done ? 'DAILY DIVE - COMPLETED' : 'BEGIN DESCENT';
    const streak = streaks().current;
    $('#daily-note').textContent = `DIVE #${dayIndex(k) + 1}`;
    $('#daily-note').title = done ? `${done.score} points` : streak ? `${streak} day streak` : '';
  }

  function showGame(fromTitle) {
    show('game'); Ocean.setView('game');
    Ocean.setDepth(G.depth, { instant: true });
    buildGauge(); renderHud(); renderQuestion(true);
  }

  function renderHud(depthOverride) {
    if (!G) return;
    const wait = G.phase === 'locked', mine = wait && G.results[G.idx]; // answer sent, result still secret
    const d = wait ? G.sinkFrom0 : depthOverride ?? G.depth;
    $('#depth-val').textContent = fmt(Math.max(0, d));
    $('#score-val').textContent = G.score - (mine ? mine.score : 0);
    const pips = $('#pips'); pips.innerHTML = ''; pips.dataset.label = `PROMPT ${G.idx + 1} OF ${PER_GAME}`;
    for (let i = 0; i < PER_GAME; i++) {
      const r = G.results[i]; const el = document.createElement('span'); el.className = 'pip';
      if (r && !(wait && i === G.idx)) { if (r.score) { el.classList.add('done'); el.style.setProperty('--c', tierOf(r.score).color); } else el.classList.add('miss'); }
      else if (i === G.idx) el.classList.add('cur');
      pips.appendChild(el);
    }
  }

  function renderQuestion(restoring) {
    const q = curQ(); if (!q) return;
    $('#prompt-no').textContent = `PROMPT ${G.idx + 1} OF ${PER_GAME}`;
    $('#q-meta').textContent = store.settings.showMeta ? `${q.cat} · ${q.diff}`.toUpperCase() : '';
    $('#q-text').textContent = q.q;
    $('#answer').value = G.phase === 'answering' ? (G.input || '') : '';
    clearSuggest(); $('#feedback').textContent = ''; $('#feedback').className = 'feedback';
    renderTries(); renderHud(); lastTickSec = -1;
    if (G.phase === 'sinking') { Ocean.setDepth(G.depth, { instant: true }); setPhase('reveal'); }
    if (G.phase === 'reveal') renderReveal(false); else if (G.phase === 'race') renderRace(false); else renderPhase();
  }
  function renderTries() {
    const ul = $('#tried'); ul.innerHTML = '';
    (G?.tries || []).slice(-6).forEach(t => { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
  }

  function renderPhase() {
    const ask = $('#phase-ask'), rev = $('#phase-reveal');
    ask.hidden = false; rev.hidden = true; Ocean.hideShrimp(false); Ocean.setMode('ask');
    hideRace();
    const reading = G.phase === 'reading' || G.phase === 'intro', locked = G.phase === 'locked';
    document.body.classList.toggle('locked', locked); $('#lock-box').hidden = !locked;
    document.body.classList.toggle('intro', G.phase === 'intro');
    $('#answer').disabled = $('#btn-dive').disabled = reading || locked; if (locked) renderLocked();
    $('#btn-skip').textContent = 'SKIP ▸▸';
    if (!reading && !locked) { const inp = $('#answer'); setTimeout(() => inp.focus({ preventScroll: true }), 30); }
    tick();
  }

  function renderReveal(animate) {
    const q = curQ(); const r = G.results[G.idx];
    $('#phase-ask').hidden = true; const rev = $('#phase-reveal'); rev.hidden = false; Ocean.hideShrimp(false); Ocean.setMode('reveal');
    rev.classList.remove('pop'); void rev.offsetWidth; rev.classList.add('pop');
    const { list } = parseAnswers(q);
    const t = r.score ? tierOf(r.score) : null;
    if (t) {
      rev.style.setProperty('--tc', t.color);
      $('#tier-name').textContent = t.name.toUpperCase();
      $('#reveal-answer').textContent = `“${r.answer}”`;
      $('#reveal-pts').innerHTML = `<span class="pts">+${r.score} PTS</span> <span class="dot">·</span> sink ${fmt(t.depth)}m`;
      $('#reveal-blurb').textContent = t.blurb;
    } else {
      rev.style.setProperty('--tc', '#8aa0b8');
      $('#tier-name').textContent = r.reason === 'skip' ? 'SKIPPED' : r.reason === 'surfaced' ? 'SURFACED' : "TIME'S UP";
      $('#reveal-answer').textContent = r.input ? `“${r.input}”` : '';
      $('#reveal-pts').innerHTML = `<span class="pts">+0 PTS</span> <span class="dot">·</span> no descent`;
      $('#reveal-blurb').textContent = r.reason === 'skip' ? 'Skipped. Every answer is in the dive log at the end.' : 'No catch this time.';
    }
    $('#btn-descend').innerHTML = G.idx < PER_GAME - 1 ? 'DESCEND <i class="dn"></i>' : 'SURFACE <i class="dn" style="transform:scaleY(-1)"></i>';
    drawTierIcon(t ? t.key : null);
    document.body.classList.remove('intro');
    renderHud(); if (G.idx === PER_GAME - 1) $('#pips').dataset.label = 'DIVE COMPLETE';
    $('#btn-descend').disabled = false;
    setTimeout(() => $('#btn-descend').focus({ preventScroll: true }), 30);
  }

  // DESCEND: the answer, in its rarity color, is dragged down with the shrimp.
  let sinkTimer = null, sinkT0 = 0;
  function sink() {
    const r = G.results[G.idx]; const t = tierOf(r.score);
    setPhase('sinking');
    $('#phase-reveal').hidden = true; $('#phase-ask').hidden = false;
    $('#answer').disabled = true;
    const box = $('#sink'); box.style.setProperty('--tc', t.color); sinkT0 = pullT = performance.now(); pull = 0; sway = 0;
    const dark = t.score >= 85; Ocean.setDark(dark); document.body.classList.toggle('sink-dark', dark);
    $$('#tier-lines .tl').forEach(el => el.classList.remove('passed'));
    $('#sink-text').textContent = `“${r.answer}”`;
    $('#sink-tag').innerHTML = `${iconImg(t.key, 'pix tag-ico')}<span>${t.name.toUpperCase()} · ${r.score}</span>`;
    box.hidden = false; box.classList.remove('go'); void box.offsetWidth; box.classList.add('go');
    document.body.classList.add('sinking');
    placeSink();
    const { x, y } = sinkSpot(0);
    setTimeout(() => { if (!box.hidden) { Ocean.splash(x, y - 28); } }, 120);
    const reduced = store.settings.motion === 'reduced';
    const dur = reduced ? 0 : 1500 + t.depth * 1.9;
    setTimeout(() => {
      Ocean.setDepth(G.depth, { duration: dur, bias: PLANKTON_M });
      Sound.descend(dur || 300);
    }, reduced ? 0 : SINK_HOLD);
    clearTimeout(sinkTimer);
    sinkTimer = setTimeout(afterSink, (reduced ? 900 : SINK_HOLD + dur + 800));
  }
  // The answer starts on the first line, Plankton, and lands exactly on the line of its own score: the water
  // scrolls up past it and the next line down comes to meet it. While it is dragged it plunges ahead
  // and tilts from one side to the other; a Plankton answer is only nudged down a few millimetres and rocks there.
  const SINK_HOLD = 350, PLANKTON_M = 100;
  let pull = 0, pullT = 0, sway = 0;
  function sinkSpot(t) {
    const still = store.settings.motion === 'reduced', now = performance.now(), dt = Math.min(0.05, (now - pullT) / 1000); pullT = now;
    const v = still ? 0 : Math.min(1, Math.max(0, Ocean.speed) / 1100);
    pull += (v - pull) * (1 - Math.exp(-dt * (v > pull ? 5 : 3.4))); sway += dt * (2.6 + 2.2 * pull);
    if (still) return { x: window.innerWidth / 2, y: window.innerHeight * 0.228 + 2 * PLANKTON_M, r: 0, sx: 1, sy: 1 };
    return { // no drifting sideways and hardly any bobbing: it is nudged down, then rocks on the spot, more while it is dragged
      x: window.innerWidth / 2 + 6 * pull * Math.sin(sway * 2.3 + 1),
      y: window.innerHeight * 0.228 + 2 * PLANKTON_M - 22 * Math.exp(-t * 4) + 74 * pull + 3 * pull * Math.sin(sway * 1.7),
      r: (8 + 3 * pull) * Math.cos(sway) * (1 - Math.exp(-t * 5)), sx: 1 - 0.05 * pull, sy: 1 + 0.09 * pull,
    };
  }
  function placeSink() {
    const t = Math.max(0, (performance.now() - sinkT0) / 1000), c = sinkSpot(t), k = 1 - Math.exp(-t / 0.9), half = $('#sink').firstElementChild.offsetWidth / 2;
    Ocean.pin(c, { x: Math.min(window.innerWidth - 24, c.x + Math.min(half + 4, 38 + 50 * k)), y: c.y - 42 - (35 - 14 * pull) * k + Math.sin(t * 2.6) });
    $('#sink').style.transform = `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px) rotate(${c.r.toFixed(2)}deg) scale(${c.sx.toFixed(3)}, ${c.sy.toFixed(3)})`;
    if (Math.random() < pull * 0.5) Ocean.ring(c.x, c.y - 18, 1, half, 8); // air torn off the card on the way down
    const tl = $('#tier-lines'); tl.style.setProperty('--cx', `${c.x | 0}px`); tl.style.setProperty('--cy', `${c.y | 0}px`);
    return c;
  }
  function afterSink() {
    clearTimeout(sinkTimer);
    $('#sink').hidden = true; document.body.classList.remove('sinking', 'sink-dark'); Ocean.setDark(false);
    Ocean.pin(null, null);
    if (!G || G.phase !== 'sinking') return;
    Sound.land(tierOf(G.results[G.idx].score).score);
    setPhase('reveal'); renderReveal(true);
  }

  // Depth labels drifting past on either side (zone names left, sea-life notes right).
  const DEPTH_LABELS = [
    [0, 'l', 'the sunlight zone'], [200, 'l', 'the twilight zone'], [1000, 'l', 'the midnight zone'], [4000, 'l', 'the abyssal zone'], [6000, 'l', 'the hadal trench'],
    [70, 'l', 'light begins to fade'], [150, 'r', 'plankton bloom'], [210, 'r', 'most sunlight stops here'], [332, 'r', 'deepest scuba dive ever · 332m'],
    [420, 'l', 'thermocline'], [530, 'r', 'emperor penguins dive this deep'], [700, 'l', 'lanternfish layer'], [850, 'r', 'siphonophore drift zone'],
    [1150, 'r', 'sperm whales hunt below here'], [1500, 'l', 'vampire squid range'], [2200, 'r', 'hydrothermal vents'], [2900, 'l', 'dumbo octopus range'],
    [3700, 'r', 'average ocean depth'], [3800, 'l', 'Titanic wreck · 3,800m'], [4600, 'r', 'abyssal plain'], [5300, 'l', 'tripod fish on stilts'], [6500, 'r', 'snailfish territory'], [6900, 'l', 'trench floor ahead'],
  ];
  function buildDepthLabels() {
    $('#tier-lines').innerHTML = TIERS.slice().reverse().map(t => `<div class="tl" data-d="${t.depth}" style="--tc:${t.color}"><span>${iconImg(t.key, 'pix tag-ico')} ${t.name.toUpperCase()} · ${t.score}</span></div>`).join('');
    const box = $('#depth-labels'); if (box.childElementCount) return;
    box.innerHTML = DEPTH_LABELS.map(([m, side, text]) => `<span class="dl dl-${side}${side === 'l' && /zone|trench/.test(text) ? ' zone' : ''}" data-m="${m}">${side === 'l' ? '—— ' : ''}${esc(text)}${side === 'r' ? ' ——' : ''}</span>`).join('');
  }
  function labelLoop() {
    if (document.body.dataset.screen === 'game') {
      const H = window.innerHeight;
      for (const el of document.querySelectorAll('#depth-labels .dl')) {
        const y = Ocean.depthToScreenY(Number(el.dataset.m));
        if (y < 84 || y > H + 30) { el.style.display = 'none'; continue; }
        el.style.display = ''; el.style.transform = `translateY(${Math.round(y)}px)`;
      }
      // rarity threshold lines below where this answer started sinking
      if (G && document.body.classList.contains('sinking')) {
        const card = placeSink(), from = G.sinkFrom || 0;
        for (const el of document.querySelectorAll('#tier-lines .tl')) {
          const y = Ocean.depthToScreenY(from + Number(el.dataset.d));
          el.style.display = y < -20 || y > H + 20 ? 'none' : ''; el.style.transform = `translateY(${y.toFixed(1)}px)`;
          // a line flashes white as the answer goes by, then settles into its colour
          if (!el.classList.contains('passed') && y < card.y + 5 && performance.now() - sinkT0 > 250) { el.classList.add('passed'); Sound.pass([100, 200, 300, 500, 1000].filter(d => d < Number(el.dataset.d)).length); if (y > -20) Ocean.sparks(card.x, y, el.style.getPropertyValue('--tc')); }
        }
      }
      // local depth ruler: a tick every 25m, labels every 100m
      const top = Ocean.screenYToDepth(0), bot = Ocean.screenYToDepth(H);
      const ticks = []; for (let d = Math.ceil(Math.max(0, top) / 25) * 25; d <= bot; d += 25) ticks.push(d);
      const ruler = $('#ruler');
      while (ruler.childElementCount < ticks.length) ruler.appendChild(document.createElement('span'));
      [...ruler.children].forEach((el, i) => {
        const d = ticks[i]; if (d === undefined) { el.style.display = 'none'; return; }
        el.style.display = ''; el.className = d % 100 === 0 ? 'rt major' : 'rt';
        el.textContent = d % 100 === 0 && Math.abs(d - Ocean.depth) > 7 ? (d ? `-${fmt(d)}m` : '0m') : '';
        el.style.transform = `translateY(${Math.round(Ocean.depthToScreenY(d))}px)`;
      });
      $('#gauge-you').style.transform = `translateY(${Math.round(Ocean.depthToScreenY(Ocean.depth))}px)`;
    }
    requestAnimationFrame(labelLoop);
  }

  function drawTierIcon(key) {
    const c = $('#tier-icon'); const ctx = c.getContext('2d');
    const [name, tint, flip] = key ? [BIG_ICON[key]] : ICON_SPR.none;
    const s = Ocean.sprite(name, tint || undefined); c.width = s.w; c.height = s.h; ctx.clearRect(0, 0, s.w, s.h); ctx.drawImage(flip ? s.f : s.c, 0, 0);
    $('#phase-reveal').dataset.tier = key || 'none';
    const k = key ? 0.5 : 4; c.style.width = `${s.w * k}px`; c.style.height = `${s.h * k}px`;
  }

  // depth -> zone banner + gauge during animation
  let lastZone = -1;
  Ocean.onDepth = (d) => {
    if (!G || document.body.dataset.screen !== 'game') return;
    $('#depth-val').textContent = fmt(Math.max(0, d));
    const z = Ocean.zoneIndex(d);
    lastZone = z;
  };
  function zoneBanner(z) {
    const b = $('#zone-banner'); b.innerHTML = `ENTERING<br><b>${z.name.toUpperCase()}</b><span>${fmt(z.from)}m${z.to < 9999 ? '–' + fmt(z.to) + 'm' : '+'}</span>`;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }

  function buildGauge() {
    const t = $('#gauge-ticks'); if (!t || t.childElementCount) return;
    for (let m = 0; m <= 7000; m += 1000) { const s = document.createElement('span'); s.style.top = `${(m / 7000) * 100}%`; s.textContent = m === 0 ? '0m' : `${fmt(m)}m`; t.appendChild(s); }
  }

  function feedback(msg, cls) { const f = $('#feedback'); f.textContent = msg; f.className = 'feedback ' + (cls || ''); }
  function shake(r = $('#answer-form')) { r.classList.remove('shake'); void r.offsetWidth; r.classList.add('shake'); }

  // ---------- results ----------
  let resultsEntry = null;
  const iconCache = {};
  function iconURL(key) {
    if (!iconCache[key]) { const [n, tint, flip] = ICON_SPR[key]; const sp = Ocean.sprite(n, tint || undefined); iconCache[key] = (flip ? sp.f : sp.c).toDataURL(); }
    return iconCache[key];
  }
  // list icons sit at the mockups' size: one sprite pixel is half a CSS pixel
  const iconSmall = (key, cls = '') => { const s = Ocean.sprite(ICON_SPR[key][0]); return `<img class="pix sm ${cls}" src="${iconURL(key)}" style="width:${s.w / 2}px;height:${s.h / 2}px" alt="">`; };
  const iconImg = (key, cls = 'pix') => `<img class="${cls}" src="${iconURL(key)}" alt="">`;
  // Score bands for a whole dive (out of 700).
  const BEARING = [
    { min: 0, max: 150, tier: 'plankton', label: '0–150', text: 'Plankton. Plenty of ocean left down there.' },
    { min: 151, max: 250, tier: 'schooler', label: '151–250', text: 'Schooler. Swimming with the school.' },
    { min: 251, max: 350, tier: 'rare', label: '251–350', text: 'Rare. Below the thermocline. Nice.' },
    { min: 351, max: 449, tier: 'deep', label: '351–449', text: 'Deep cut. Seriously deep dive.' },
    { min: 450, max: 700, tier: 'million', label: '450+', text: 'One in a krillion. Trench dweller. Absurd.' },
  ];
  const TIER_COLOR = Object.fromEntries(TIERS.map(t => [t.key, t.color]));

  function showResults(entry, fresh) {
    if (needAnswers(() => showResults(entry, fresh))) return;
    resultsEntry = entry;
    show('results'); Ocean.setView('results');
    $('#screen-results').scrollTop = 0;
    const modeLabel = entry.mode === 'daily' ? `DIVE #${entry.dayNo} COMPLETE`
      : entry.mode === 'archive' ? `ARCHIVE DIVE #${entry.dayNo} COMPLETE`
      : entry.mode === 'pack' ? `${(PACKS.find(p => p.key === entry.key) || {}).name || entry.key} PACK COMPLETE`.toUpperCase()
      : entry.mode === 'multi' ? `MATCH ${parseInvite(entry.key).code} · ROUND ${parseInvite(entry.key).round}` : 'UNLIMITED DIVE COMPLETE';
    $('#res-mode').textContent = modeLabel;
    document.body.classList.remove('racing', 'locked'); countUp($('#res-score'), entry.score, fresh ? 900 : 0);
    $('#res-depth').textContent = `-${fmt(entry.depth)}m`;
    const multi = entry.mode === 'multi'; $('#screen-results').classList.toggle('is-match', multi); // a match shows everyone's totals on one board instead of the curve
    renderSpread(entry);
    drawDiveChart(entry);
    // bearing
    $('#bearing').innerHTML = BEARING.map(b => {
      const on = entry.score >= b.min && entry.score <= b.max;
      return `<li class="${on ? 'on' : ''}">${iconImg(b.tier)}<span class="b-range" style="color:${TIER_COLOR[b.tier]}">${b.label}</span><span class="b-text">${b.text}</span></li>`;
    }).join('');
    // logbook
    const st = streaks(); const all = store.history;
    $('#st-streak').textContent = st.current; $('#st-played').textContent = all.length;
    $('#st-avg').textContent = all.length ? Math.round(all.reduce((n, h) => n + h.score, 0) / all.length) : 0;
    $('#st-best').textContent = Math.max(0, ...all.map(h => h.score));
    // the catch
    const list = $('#log-list'); list.innerHTML = '';
    entry.results.forEach((r, i) => {
      const q = BY_ID.get(r.id); if (!q) return;
      const t = r.score ? tierOf(r.score) : null;
      const col = t ? t.color : '#4f6079';
      const ans = r.answer ? esc(r.answer) : r.input ? `"${esc(r.input)}"` : (r.reason === 'skip' ? 'skipped' : '—');
      const sub = t ? (entry.mode === 'daily' ? chose(entry, r) : `<b>${t.name}</b> sank ${fmt(t.depth)}m`) : (r.reason === 'skip' ? 'Skipped' : r.reason === 'surfaced' ? 'Surfaced early' : "Time's up") + ' · no catch';
      const li = document.createElement('li'); li.className = 'catch-row';
      li.innerHTML = `<button class="catch-head" aria-expanded="false"><span class="c-n">${i + 1}</span><span class="c-icon">${t ? iconSmall(t.key) : ''}</span><span class="c-body"><span class="c-q">${esc(q.q.replace(/\.$/, ''))}</span><span class="c-a${r.answer ? '' : ' miss'}">${ans}</span><span class="c-sub" data-i="${i}">${sub}</span></span><span class="c-p" style="color:${col}">${r.score}</span><span class="c-plus">+</span></button><div class="log-more" hidden></div>`;
      li.querySelector('.catch-head').addEventListener('click', () => toggleLog(li, q, r));
      list.appendChild(li);
    });
    $('#again-label').textContent = entry.mode === 'pack' ? 'PLAY PACK AGAIN' : entry.mode === 'multi' ? 'DIVE AGAIN TOGETHER' : 'DIVE AGAIN';
    $('#again-sub').textContent = entry.mode === 'multi' ? 'starts for everyone in the match' : entry.mode === 'pack' ? '7 new prompts from this pack' : '7 new prompts · unlimited';
    $('#res-race').hidden = !entryBoard(entry); $('#btn-res-match').textContent = store.mp.code ? 'MATCH' : 'MULTIPLAYER'; renderStandings();
    updateCountdown();
    setTimeout(() => $('#btn-share').focus({ preventScroll: true }), 60);
  }
  // ---------- score spread ----------
  // Outline of how dives score, 0-700: height at every 12.5 points, traced from the mockup.
  const SPREAD = [0, 2, 4, 6, 8, 11, 15.5, 21, 27.5, 35, 44.5, 54.5, 67, 80.5, 94, 108.5, 123, 138, 153, 166, 177, 186, 190.5, 192, 189.5, 182, 172, 161, 149.5, 138, 126, 114, 101, 87, 73, 60, 49, 39, 30.5, 25, 20, 16, 12.5, 9.5, 7, 5.5, 4.5, 4, 3.5, 3.2, 3, 3, 3, 3, 2.6, 2, 0.5];
  const SPREAD_W = 896, SPREAD_H = 192, SPREAD_SUM = SPREAD.reduce((a, b) => a + b, 0);
  const spreadX = score => clampN(score, 0, MAX_SCORE) / MAX_SCORE * SPREAD_W;
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  function spreadH(score) { const i = clampN(score, 0, MAX_SCORE) / 12.5, k = Math.min(SPREAD.length - 2, Math.floor(i)); return SPREAD[k] + (SPREAD[k + 1] - SPREAD[k]) * (i - k); }
  function shareBelow(score) { let n = 0; for (let x = 0; x < score; x += 12.5) n += SPREAD[Math.round(x / 12.5)]; return n / SPREAD_SUM * 1.09 / (1 + 0.09 * n / SPREAD_SUM); }
  // The expected spread counts as PRIOR dives; every real score from the day is added on top, so the number
  // becomes the real one as more people play.
  const PRIOR = 30;
  let crowd = null; // { key, net, scores }
  function watchCrowd(entry) {
    if (crowd && crowd.key === entry.key) return;
    if (crowd) crowd.net.leave();
    const c = crowd = { key: entry.key, net: Net.create(), scores: new Map(), picks: new Map() };
    if (!store.mp.pid) { store.mp.pid = randomId(); save(); }
    c.net.join({ base: 'kr1/day-' + strHash('krillion-day|' + entry.key).toString(16), pid: strHash(store.mp.pid + entry.key).toString(16).padStart(8, '0'),
      onPeer: (id, s) => { const n = s && s.s; if (Number.isInteger(n) && n >= 0 && n <= MAX_SCORE && c.scores.size < 5000) { c.scores.set(id, n); c.picks.set(id, Array.isArray(s.a) ? s.a.slice(0, PER_GAME).map(x => (typeof x === 'string' ? x.slice(0, 8) : '')) : []); clearTimeout(c.t); c.t = setTimeout(() => { if (resultsEntry === entry) { renderPct(entry); $$('#log-list .c-sub').forEach(el => { const r = entry.results[el.dataset.i]; if (r.score) el.innerHTML = chose(entry, r); }); } }, 250); } },
      onStatus: () => {} });
    if (entry.key >= addDays(todayKey(), -1)) c.net.publish({ s: entry.score, a: entry.results.map(r => (r.score ? pickHash(r) : '')) }); // score and which listed answers: no name
    setTimeout(() => { if (crowd === c) c.net.leave(); }, 60000);
  }
  const pickHash = r => strHash(r.matched || r.answer).toString(36);
  // how many others picked the same answer in this Daily: a real count, so it starts small
  function chose(entry, r) {
    const i = entry.results.indexOf(r), h = pickHash(r); let n = 0;
    if (crowd && crowd.key === entry.key) for (const a of crowd.picks.values()) if (a[i] === h) n++;
    return `<b>${fmt(n)}</b> other player${n === 1 ? '' : 's'} chose this`;
  }
  function renderPct(entry) {
    const all = entry.mode === 'daily' && crowd && crowd.key === entry.key ? [...crowd.scores.values()] : [];
    const below = all.filter(s => s < entry.score).length + all.filter(s => s === entry.score).length / 2;
    const pct = clampN(Math.round(100 * (PRIOR * shareBelow(entry.score) + below) / (PRIOR + all.length)), 0, 99);
    $('#res-pct').textContent = `BETTER THAN ${pct}% OF ${entry.mode === 'daily' ? "TODAY'S " : ''}PLAYERS`;
  }
  function renderSpread(entry) {
    const base = SPREAD_H + 4, pts = SPREAD.map((h, i) => [i * 16, base - h]);
    let d = `M${pts[0]}`; // smooth curve through the points
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i - 1] || pts[i], b = pts[i], c = pts[i + 1], e = pts[i + 2] || c; d += `C${b[0] + (c[0] - a[0]) / 6},${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6},${c[1] - (e[1] - b[1]) / 6} ${c}`; }
    const x = spreadX(entry.score), y = base - spreadH(entry.score), area = `${d}L${SPREAD_W},${base}L0,${base}Z`;
    const ticks = [0, 100, 200, 300, 400, 500, 600, 700].filter(v => Math.abs(spreadX(v) - x) > 62);
    const lx = v => clampN(spreadX(v), v === 0 ? 6 : 0, SPREAD_W - 14);
    $('#spread').innerHTML = `<svg viewBox="0 0 ${SPREAD_W} 242" role="img" aria-label="Your score against the spread of scores">
      <defs><linearGradient id="sp-l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#48bcd8" stop-opacity=".7"/><stop offset="1" stop-color="#48bcd8" stop-opacity=".03"/></linearGradient>
      <linearGradient id="sp-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#48bcd8" stop-opacity=".14"/><stop offset="1" stop-color="#48bcd8" stop-opacity=".02"/></linearGradient>
      <clipPath id="sp-cl"><rect x="0" y="-10" width="${x}" height="260"/></clipPath><clipPath id="sp-cr"><rect x="${x}" y="-10" width="${SPREAD_W}" height="260"/></clipPath></defs>
      <path d="${area}" fill="url(#sp-l)" clip-path="url(#sp-cl)"/><path d="${area}" fill="url(#sp-r)" clip-path="url(#sp-cr)"/>
      <line x1="0" x2="${SPREAD_W}" y1="${base + 2}" y2="${base + 2}" stroke="#5f7488" stroke-width="2" opacity=".55"/>
      ${ticks.map(v => `<line x1="${spreadX(v)}" x2="${spreadX(v)}" y1="${base + 2}" y2="${base + 12}" stroke="#5f7488" stroke-width="2"/><text x="${lx(v)}" y="${base + 37}">${v}</text>`).join('')}
      <path d="${d}" fill="none" stroke="#4cc2dd" stroke-width="4" stroke-linejoin="round"/>
      <line x1="${x}" x2="${x}" y1="${y}" y2="${base + 1}" stroke="#e85d85" stroke-width="3.5"/><circle cx="${x}" cy="${y}" r="8.5" fill="#e85d85"/>
      <text class="you" x="${clampN(x, 20, SPREAD_W - 22)}" y="${base + 37}">YOU</text></svg>`;
    if (entry.mode === 'daily') watchCrowd(entry);
    renderPct(entry);
  }
  function drawDiveChart(entry) {
    // CSS px, straight from the mockup: 60px per 25 points, columns 59.5px apart
    const y = p => 10 + p * 2.4, x = i => 61.5 + 59.5 * i, SHOW = { 10: 14, 30: 35.6, 60: 60, 85: 83, 100: 99 };
    let svg = `<defs>${TIERS.map(t => `<linearGradient id="dl-${t.key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.color}" stop-opacity="0"/><stop offset=".45" stop-color="${t.color}" stop-opacity=".3"/><stop offset="1" stop-color="${t.color}" stop-opacity=".75"/></linearGradient>`).join('')}</defs>`;
    for (const p of [0, 25, 50, 75, 100]) svg += `<line x1="24" x2="448" y1="${y(p)}" y2="${y(p)}" class="grid"/><text x="0" y="${y(p) + 4}" class="ax">${p ? '-' + p : '0m'}</text>`;
    entry.results.forEach((r, i) => {
      const t = r.score ? tierOf(r.score) : null, cx = x(i);
      svg += `<text x="${cx}" y="265.5" class="ax n" text-anchor="middle">${i + 1}</text>`;
      if (!t) { svg += `<circle cx="${cx}" cy="${y(0)}" r="3" class="nocatch"/>`; return; }
      const cy = y(SHOW[t.score]), s = Ocean.sprite(ICON_SPR[t.key][0]), w = s.w / 2, h = s.h / 2;
      svg += `<rect x="${cx - 0.5}" y="${y(0)}" width="1" height="${cy - h / 2 - y(0)}" fill="url(#dl-${t.key})" class="drop"/>`
        + `<image href="${iconURL(t.key)}" x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" class="pix-svg" style="--c:${t.color}"/>`;
    });
    $('#dive-chart').innerHTML = svg;
  }
  // Expanded round: every accepted answer, filterable by rarity, searchable, scrolls in pages of 100.
  function toggleLog(li, q, r) {
    const more = li.querySelector('.log-more'); const head = li.querySelector('button');
    const open = more.hidden; more.hidden = !open; head.setAttribute('aria-expanded', open); head.querySelector('.c-plus').textContent = open ? '-' : '+'; li.classList.toggle('open', open);
    if (!open || more.childElementCount) return;
    const mine = r.matched || r.answer;
    const all = parseAnswers(q).list.filter(a => !a.hidden || a.name === mine)
      .map(a => ({ ...a, score: a.name === r.matched ? r.score : livePoints(q, a) })).sort((x, y) => (y.score - x.score) || x.name.localeCompare(y.name));
    const SHORT = { million: 'Krillion', deep: 'Deep Cut', rare: 'Rare', schooler: 'Schooler', plankton: 'Plankton' };
    const chips = [`<button class="ab-chip on" data-t="all">All <b>${fmt(all.length)}</b></button>`]
      .concat(TIERS.map(t => `<button class="ab-chip" data-t="${t.score}" style="--c:${t.color}">${SHORT[t.key]} <b>${fmt(all.filter(a => tierOf(a.score) === t).length)}</b></button>`));
    more.innerHTML = `${r.tries && r.tries.length ? `<p class="more-tries">Your misses: ${r.tries.map(t => `<s>${esc(t)}</s>`).join(', ')}</p>` : ''}
      <div class="ab-chips">${chips.join('')}</div>
      <input class="ab-search" type="search" placeholder="Search all answers…" aria-label="Search all answers" autocomplete="off" spellcheck="false">
      <div class="ab-list" tabindex="0"></div>
      <div class="ab-foot"><span class="ab-count"></span><span class="ab-more">Scroll for more</span></div>`;
    const list = more.querySelector('.ab-list'); let tier = 'all', query = '', shown = 0, rows = all;
    const row = a => { const t = tierOf(a.score); return `<div class="ab-row${a.name === mine ? ' mine' : ''}">${iconSmall(t.key, 'ab-ico')}<span class="ab-name">${esc(a.name)}</span><span class="ab-pts" style="color:${t.color}">+${a.score}</span></div>`; };
    const page = () => { const next = rows.slice(shown, shown + 100); list.insertAdjacentHTML('beforeend', next.map(row).join('')); shown += next.length; foot(); };
    const foot = () => { more.querySelector('.ab-count').textContent = `${fmt(shown)} of ${fmt(rows.length)} answers`; more.querySelector('.ab-more').hidden = shown >= rows.length; };
    const apply = () => {
      const n = query ? window.Match.norm(query) : '';
      rows = all.filter(a => (tier === 'all' || tierOf(a.score).score === Number(tier)) && (!n || window.Match.norm(a.name).includes(n) || a.aliases.some(al => window.Match.norm(al).includes(n))));
      list.innerHTML = rows.length ? '' : '<p class="ab-empty">No answers match.</p>'; shown = 0; list.scrollTop = 0; page();
    };
    more.querySelectorAll('.ab-chip').forEach(c => c.addEventListener('click', () => { more.querySelectorAll('.ab-chip').forEach(x => x.classList.toggle('on', x === c)); tier = c.dataset.t; apply(); }));
    more.querySelector('.ab-search').addEventListener('input', e => { query = e.target.value.trim(); apply(); });
    list.addEventListener('scroll', () => { if (list.scrollTop + list.clientHeight > list.scrollHeight - 120 && shown < rows.length) page(); });
    apply();
  }
  function countUp(el, to, ms) {
    if (!ms || store.settings.motion === 'reduced') { el.textContent = to; return; }
    const t0 = performance.now();
    let beat = 0; const step = now => { const p = Math.min(1, (now - t0) / ms); if (now - beat > 70) { beat = now; Sound.count(); } el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  function shareText(e) {
    const sq = { 0: '⬛', 10: '🟦', 15: '🟩', 30: '🟨', 60: '🟧', 85: '🟥', 100: '🟪' };
    const head = e.mode === 'daily' || e.mode === 'archive' ? `KRILLION #${e.dayNo}${e.mode === 'archive' ? ' (archive)' : ''}` : e.mode === 'pack' ? `KRILLION · ${(PACKS.find(p => p.key === e.key) || {}).name} pack` : e.mode === 'multi' ? `KRILLION · Match ${parseInvite(e.key).code} round ${parseInvite(e.key).round}` : 'KRILLION · Unlimited';
    return `${head} 🦐\n${e.score}/700 · -${fmt(e.depth)}m\n${e.results.map(r => r.score ? sq[tierOf(r.score).score] : '⬛').join('')}${e.mode === 'multi' ? `\nSame dive: ${inviteUrl(e.key)}` : ''}`;
  }
  async function copyText(txt, done) {
    try { await navigator.clipboard.writeText(txt); toast(done); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(done); } catch (x) { toast('Copy failed'); } ta.remove(); }
    Sound.click();
  }
  function copyShare() { if (resultsEntry) return copyText(shareText(resultsEntry), 'Result copied to clipboard'); }

  // ---------- stats ----------
  function streaks() {
    const days = Object.keys(store.daily).sort();
    let max = 0, run = 0, prev = null;
    for (const d of days) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; max = Math.max(max, run); prev = d; }
    const t = todayKey(); let cur = 0; let k = store.daily[t] ? t : addDays(t, -1);
    while (store.daily[k]) { cur++; k = addDays(k, -1); }
    return { current: cur, max };
  }
  function statsHtml() {
    const dailies = Object.values(store.daily); const all = store.history;
    const st = streaks();
    const avg = dailies.length ? Math.round(dailies.reduce((s, e) => s + e.score, 0) / dailies.length) : 0;
    const bestDaily = Math.max(0, ...dailies.map(e => e.score));
    const best = Math.max(0, ...all.map(e => e.score));
    const deepest = Math.max(0, ...all.map(e => e.depth));
    const answered = all.reduce((s, e) => s + e.results.filter(r => r.score).length, 0);
    const total = all.reduce((s, e) => s + e.results.length, 0);
    const bins = new Array(7).fill(0); dailies.forEach(e => bins[Math.min(6, Math.floor(e.score / 100))]++);
    const bmax = Math.max(1, ...bins);
    const tmax = Math.max(1, ...TIERS.map(t => store.tiers[t.score] || 0));
    return `
      <div class="stat-grid">
        <div><b>${dailies.length}</b><span>DAILY DIVES</span></div>
        <div><b>${st.current}</b><span>STREAK</span></div>
        <div><b>${st.max}</b><span>MAX STREAK</span></div>
        <div><b>${bestDaily}</b><span>BEST DAILY</span></div>
        <div><b>${avg}</b><span>AVG DAILY</span></div>
        <div><b>${all.length}</b><span>ALL DIVES</span></div>
        <div><b>${best}</b><span>PERSONAL BEST</span></div>
        <div><b>${fmt(deepest)}m</b><span>DEEPEST</span></div>
        <div><b>${total ? Math.round(answered / total * 100) : 0}%</b><span>ANSWERED</span></div>
      </div>
      <h3 class="mh">DAILY SCORE SPREAD</h3>
      <div class="bars">${bins.map((b, i) => `<div class="bar-row"><span>${i * 100}${i === 6 ? '+' : '–' + (i * 100 + 99)}</span><i style="width:${(b / bmax) * 100}%"></i><em>${b}</em></div>`).join('')}</div>
      <h3 class="mh">RARITIES FOUND</h3>
      <div class="bars">${TIERS.map(t => `<div class="bar-row"><span style="color:${t.color}">${t.name}</span><i style="width:${((store.tiers[t.score] || 0) / tmax) * 100}%;background:${t.color}"></i><em>${store.tiers[t.score] || 0}</em></div>`).join('')}</div>
      <p class="fine">Next Daily Dive in <b class="cd">${hms(msToMidnight())}</b></p>
      <button class="btn btn-ghost small" id="btn-reset-stats">RESET STATISTICS</button>`;
  }
  function openStats() {
    openModal('STATISTICS', statsHtml());
    $('#btn-reset-stats').addEventListener('click', () => {
      confirmBox('Reset all statistics, history and streaks? Settings are kept. This cannot be undone.', () => {
        const { settings: keep, mp, rooms } = store; store = DEFAULTS(); store.settings = keep; store.seenHelp = true; store.mp = mp; store.rooms = rooms; if (G) store.active = G; save(); openStats(); toast('Statistics reset');
      });
    });
  }

  // ---------- settings / help ----------
  function openSettings() {
    const s = store.settings;
    openModal('SETTINGS', `
      <label class="set-row"><span>Sound effects</span><input type="checkbox" id="set-sound" ${s.sound ? 'checked' : ''}><i class="tog"></i></label>
      <label class="set-row"><span>Volume</span><input type="range" id="set-vol" min="0" max="1" step="0.05" value="${s.volume}"></label>
      <label class="set-row"><span>Ambient deep-sea hum</span><input type="checkbox" id="set-amb" ${s.ambience ? 'checked' : ''}><i class="tog"></i></label>
      <label class="set-row"><span>Reduced motion</span><input type="checkbox" id="set-motion" ${s.motion === 'reduced' ? 'checked' : ''}><i class="tog"></i></label>
      <label class="set-row"><span>Show category &amp; difficulty</span><input type="checkbox" id="set-meta" ${s.showMeta ? 'checked' : ''}><i class="tog"></i></label>
      <h3 class="mh">KEYBOARD</h3>
      <ul class="keys"><li><kbd>Enter</kbd> begin · dive · descend</li><li><kbd>M</kbd> menu · <kbd>Esc</kbd> close</li><li><kbd>S</kbd> toggle sound (outside the answer box)</li></ul>
      <p class="fine">Question database: <b>${fmt(POOL.length)}</b> prompts · <b>${fmt(POOL.reduce((n, q) => n + (q.n || q.a.length), 0))}</b> accepted answers</p>
      <button class="btn btn-ghost small danger" id="btn-wipe">ERASE ALL DATA</button>`);
    $('#set-sound').onchange = e => { s.sound = e.target.checked; applySettings(); save(); };
    $('#set-vol').oninput = e => { s.volume = Number(e.target.value); applySettings(); save(); };
    $('#set-vol').onchange = () => Sound.click();
    $('#set-amb').onchange = e => { s.ambience = e.target.checked; applySettings(); save(); };
    $('#set-motion').onchange = e => { s.motion = e.target.checked ? 'reduced' : 'full'; applySettings(); save(); };
    $('#set-meta').onchange = e => { s.showMeta = e.target.checked; save(); if (G) $('#q-meta').textContent = s.showMeta ? `${curQ().cat} · ${curQ().diff}`.toUpperCase() : ''; };
    $('#btn-wipe').onclick = () => confirmBox('Erase every dive, streak, statistic and setting on this device? This cannot be undone.', () => { try { localStorage.removeItem(SKEY); } catch (e) {} location.reload(); });
  }
  function applySettings() {
    const s = store.settings;
    Sound.setVolume(s.volume); Sound.settings.ambience = s.ambience; Sound.setEnabled(s.sound);
    Ocean.setReduced(s.motion === 'reduced'); document.body.classList.toggle('reduced', s.motion === 'reduced');
    $('#btn-sound use').setAttribute('href', s.sound ? '#i-sound' : '#i-mute');
  }
  function openHelp() {
    openModal('HOW TO PLAY', `
      <p>Every prompt has dozens of right answers. Everyone can name the obvious ones — the goal is to name the <b>rarest</b> answer you can.</p>
      <ul class="rules"><li><b>7 prompts</b> per dive. Each starts with a <b>3-second</b> read, then you have <b>25 seconds</b>.</li>
      <li>Wrong answers cost nothing — keep guessing until the timer runs out. Whatever is in the box when time expires is submitted.</li>
      <li>Rarer answers score more and sink your shrimp deeper. A perfect dive reaches <b>7,000m</b>.</li></ul>
      <table class="tier-table">${TIERS.slice().reverse().map(t => `<tr><td style="color:${t.color}">${t.name}</td><td>+${t.score}</td><td>${fmt(t.depth)}m</td></tr>`).join('')}</table>
      <p class="fine">Every answer starts with an estimate of how likely people are to think of it. As people play, its points shift by a few: answers everyone gives drop, answers nobody gives rise.</p>
      <p class="fine"><b>Daily Dive</b>: the same 7 prompts for everyone, one scored attempt a day. <b>Unlimited</b> and <b>Themed Packs</b>: play as much as you like. <b>Archive</b> (at the end of a dive): replay past dailies.</p>
      <p class="fine"><b>Multiplayer</b>: host a game, share the code, and everyone who enters it gets the same 7 prompts. Up to 10 players. Each prompt waits until everyone has answered or time runs out, then shows all the answers side by side. The host starts each round and moves everyone to the next prompt. Nicknames, answers and scores travel over a public relay, so don't use your real name.</p>
      <button class="btn btn-wide" data-close>GOT IT</button>`);
  }

  // ---------- archive ----------
  let calMonth = null;
  function showArchive() {
    if (G) return showGame();
    show('archive'); Ocean.setView('menu');
    const t = parseKey(todayKey()); if (!calMonth) calMonth = new Date(t.getFullYear(), t.getMonth(), 1);
    renderCal();
  }
  function renderCal() {
    const first = parseKey(EPOCH); const t = parseKey(todayKey());
    const minM = new Date(first.getFullYear(), first.getMonth(), 1), maxM = new Date(t.getFullYear(), t.getMonth(), 1);
    if (calMonth < minM) calMonth = minM; if (calMonth > maxM) calMonth = maxM;
    $('#cal-prev').disabled = calMonth <= minM; $('#cal-next').disabled = calMonth >= maxM;
    $('#cal-title').textContent = calMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();
    const cal = $('#cal'); cal.innerHTML = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<span class="dow">${d}</span>`).join('');
    const y = calMonth.getFullYear(), m = calMonth.getMonth(); const days = new Date(y, m + 1, 0).getDate();
    for (let i = 0; i < new Date(y, m, 1).getDay(); i++) cal.insertAdjacentHTML('beforeend', '<span></span>');
    const tk = todayKey();
    for (let d = 1; d <= days; d++) {
      const k = `${y}-${pad(m + 1)}-${pad(d)}`; const before = k < EPOCH, future = k > tk;
      const b = document.createElement('button'); b.className = 'day';
      const daily = store.daily[k], arc = store.archive[k];
      const sc = daily ? daily.score : arc ? arc.best : null;
      b.innerHTML = `<span class="dn">${d}</span>${!before && !future ? `<span class="dno">#${dayIndex(k) + 1}</span>` : ''}${sc !== null ? `<b>${sc}</b>` : ''}`;
      if (k === tk) b.classList.add('today'); if (daily) b.classList.add('played'); else if (arc) b.classList.add('arc');
      if (before || future) b.disabled = true;
      else b.addEventListener('click', () => { if (k === tk) startGame('daily'); else archivePrompt(k); });
      b.setAttribute('aria-label', `${prettyDate(k)}${sc !== null ? `, best ${sc}` : ''}`);
      cal.appendChild(b);
    }
  }
  function archivePrompt(k) {
    const d = store.daily[k], a = store.archive[k];
    const ids = dailyIds(k);
    openModal(`DIVE #${dayIndex(k) + 1}`, `
      <p class="fine">${prettyDate(k)}</p>
      ${d ? `<p>Your daily score: <b>${d.score}</b> (-${fmt(d.depth)}m)</p>` : ''}
      ${a ? `<p>Archive best: <b>${a.best}</b> · ${a.plays} play${a.plays > 1 ? 's' : ''}</p>` : ''}
      <p class="fine">Categories: ${ids.map(id => BY_ID.get(id).cat).join(' · ')}</p>
      <div class="modal-actions">${d ? '<button class="btn btn-ghost" id="arc-view">VIEW LOG</button>' : ''}<button class="btn btn-wide" id="arc-play">DIVE ▸</button></div>`);
    $('#arc-play').onclick = () => { closeModal(); startGame('archive', k); };
    if (d) $('#arc-view').onclick = () => { closeModal(); showResults(d); };
    $('#arc-play').focus();
  }

  // ---------- packs ----------
  function showPacks() {
    if (G) return showGame();
    show('packs'); Ocean.setView('menu');
    const box = $('#packs'); box.innerHTML = '';
    PACKS.forEach((p, i) => {
      const n = QS.filter(q => inPack(q, p.key)).length;
      const played = store.history.filter(h => h.mode === 'pack' && h.key === p.key);
      const best = played.length ? Math.max(...played.map(h => h.score)) : null;
      const b = document.createElement('button'); b.className = 'pack';
      b.innerHTML = `<span class="pk-n">${pad(i + 1)}</span><span class="pk-name">${p.name.toUpperCase()}</span><span class="pk-meta">${n} PROMPTS${best !== null ? ` · BEST ${best}` : ''}</span>`;
      if (n < PER_GAME) b.disabled = true;
      b.addEventListener('click', () => startGame('pack', p.key));
      box.appendChild(b);
    });
    setTimeout(() => box.querySelector('.pack')?.focus({ preventScroll: true }), 50);
  }

  // ---------- multiplayer ----------
  // A match is a 4-digit code for up to 10 players. Code + round number pick the prompts, so everyone who enters
  // the code gets the same dive. Net (js/net.js) carries each player's state: where they are, and their answers
  // and scores. The player who made the match is the host; see host().
  //   ask -> locked (sent; waiting for the others, or for time to run out) -> race (all answers side by side) -> host moves on
  const CREW_MAX = 10, LIVE_MS = 15000, BEAT_MS = 4000, GRACE_MS = 3500, RACE_MIN_MS = 3200;
  const MAX_ROUND = 999;
  function makeCode() { // never one this player has already used
    let c; do c = String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000); while (store.rooms[c]);
    return c;
  }
  // "4821", "48 21" or "4821-3" (code and round) -> { code, round }; null when it isn't a code
  function parseInvite(text) {
    const m = String(text || '').replace(/\s/g, '').match(/^(\d{4})(?:-([1-9]\d{0,2}))?$/);
    return m ? { code: m[1], round: m[2] ? Number(m[2]) : null } : null;
  }
  const inviteUrl = key => `${location.origin}${location.pathname}?match=${key}`;
  // everyone must hold the same question set to get the same prompts
  const BANK = strHash(POOL.map(q => q.id + q.diff).join()).toString(36);
  const cleanText = (s, n) => (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  const cleanName = s => cleanText(String(s || ''), 14);

  let peers = new Map(); // player id -> { name, at, bank, boards, where, joined, d, seen }
  let lastDive = null; // my finished dive, still shared so slower players see my last answer
  let showDaily = false, warnedBank = false, lastBeat = 0, joinedAt = 0, liveAt = 0, connAt = 0;
  const myBoards = code => (store.rooms[code] || {}).boards || {};
  const played = (code, n) => !!(myBoards(code)['r' + n] || {}).done;
  const byJoin = (a, b) => a.joined - b.joined || (a.id < b.id ? -1 : 1);
  const screenNow = () => document.body.dataset.screen;
  const inRoom = () => !!store.mp.code && !G && (screenNow() === 'multi' || (screenNow() === 'results' && resultsEntry && resultsEntry.mode === 'multi' && parseInvite(resultsEntry.key).code === store.mp.code));
  const isLive = p => Date.now() - p.seen < LIVE_MS && p.where !== 'away' && p.bank === BANK;
  // players here right now, in the order they joined; anyone past the limit is turned away
  const crew = () => [...peers.values()].filter(isLive).sort(byJoin).slice(0, CREW_MAX - 1);
  // Whoever made the match runs it: only they start a round or move everyone to the next prompt. If they leave,
  // or aren't in this dive, the earliest player to join stands in so nobody gets stuck. null = it's me.
  function host() {
    const me = { id: store.mp.pid, joined: joinedAt, host: store.mp.host === store.mp.code }, round = G && G.mode === 'multi' ? parseInvite(G.key).round : 0;
    const all = [me, ...crew().filter(p => !round || (p.d && p.d.r >= round))].sort((a, b) => b.host - a.host || byJoin(a, b));
    const boss = all[0];
    if (boss !== me) { lastHost = { p: boss, at: boss.seen }; return boss; }
    // the host just dropped (a refresh, a tunnel): hold their seat for a few seconds before standing in
    return !me.host && lastHost && Date.now() - lastHost.at < 8000 ? lastHost.p : null;
  }
  let lastHost = null;
  // a fresh connection waits a moment to hear who the host is before taking the job
  const settled = () => store.mp.host === store.mp.code || (liveAt && Date.now() - liveAt > 2500) || Date.now() - connAt > 12000; // no relay at all: don't leave them stuck
  const roundsOf = boards => Object.keys(boards).filter(k => k[0] === 'r').map(k => Number(k.slice(1)));
  // the next round nobody has played, or the one that is starting right now
  function nextRound() {
    const open = host(); if (open && open.where === 'dive' && open.d && open.d.q === 0 && open.d.ph === 'ask' && !played(store.mp.code, open.d.r)) return open.d.r;
    return Math.min(MAX_ROUND, 1 + Math.max(0, ...roundsOf(myBoards(store.mp.code)), ...[...peers.values()].flatMap(p => roundsOf(p.boards))));
  }
  // a round others finished that you haven't played
  const missedRound = () => { const all = [...peers.values()].flatMap(p => roundsOf(p.boards).filter(n => p.boards['r' + n].done && !played(store.mp.code, n))); return all.length ? Math.max(...all) : null; };
  const matchEntry = key => store.history.find(h => h.mode === 'multi' && h.key === key);
  // which standings a dive belongs to: rN for match rounds, dYYYY-MM-DD for the daily while you're in a match
  const boardOf = (mode, key) => {
    if (mode === 'daily') return store.mp.code ? { code: store.mp.code, board: 'd' + key } : null;
    const m = mode === 'multi' && parseInvite(key); return m ? { code: m.code, board: 'r' + m.round } : null;
  };
  const entryBoard = e => boardOf(e.mode, e.key);

  // The host draws a round's prompts (new to everyone in the room, as far as possible) and settles its scores; the
  // others take both from the host, or from anyone who has played that round. Stored with the round for later.
  const planOk = k => !!k && Array.isArray(k.i) && k.i.length === PER_GAME && new Set(k.i).size === PER_GAME && k.i.every(id => BY_ID.has(id));
  function roundPlan(key) {
    const m = parseInvite(key), mine = (myBoards(m.code)['r' + m.round] || {}).k, boss = host();
    const all = [mine, ...(boss ? [boss] : []).concat([...peers.values()]).flatMap(p => [p.d && p.d.r === m.round && p.d.k, p.boards['r' + m.round] && p.boards['r' + m.round].k])];
    const k = all.find(planOk); if (k) return { ids: k.i, adj: k.j || null };
    return { ids: randomIds(null, crew().map(p => seenFrom(p.z))), adj: null };
  }
  function putBoard(b, results, score, done, k) {
    const room = store.rooms[b.code] || (store.rooms[b.code] = { boards: {} });
    room.at = Date.now(); room.boards[b.board] = { s: score, p: results.map(r => r.score), done, ...(k ? { k } : {}) };
  }
  function syncMatch() { // after every prompt of a live dive
    const b = G && boardOf(G.mode, G.key); if (!b) return;
    putBoard(b, G.results, G.score, false, G.mode === 'multi' ? { i: G.ids } : null); save(); publishMe();
  }
  function recordMatch(entry) {
    const b = entryBoard(entry); if (!b) return;
    putBoard(b, entry.results, entry.score, true, entry.mode === 'multi' ? { i: entry.ids } : null); publishMe();
  }
  // only a few answers ever differ from their written score, but keep the message small whatever happens
  const trimAdj = adj => { let left = 120; return (adj || []).map(o => Object.fromEntries(Object.entries(o).filter(() => left-- > 0))); };
  function myDive() {
    if (!G || G.mode !== 'multi') return lastDive;
    const done = G.results.slice(0, G.idx + 1);
    return { r: parseInvite(G.key).round, q: G.idx, ph: G.phase === 'intro' || G.phase === 'answering' ? 'ask' : 'locked', p: done.map(r => r ? r.score : 0), a: done.map(r => (r && (r.answer || r.input) || '').slice(0, 60)), k: { i: G.ids, j: trimAdj(G.adj) } };
  }
  let lastStamp = 0; const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1)); // always rising, so a newer message never ties with the one before
  function publishMe() {
    const { code, name } = store.mp; if (!code) return;
    const boards = Object.fromEntries(Object.entries(myBoards(code)).slice(-14)); // keep the message small
    lastBeat = Date.now();
    Net.publish({ name, at: stamp(), joined: joinedAt, host: store.mp.host === code, bank: BANK, where: G && G.mode === 'multi' ? 'dive' : inRoom() || (!G && screenNow() === 'game') ? 'here' : 'away', d: myDive(), z: inRoom() ? seenBits() : '', boards });
    renderStandings();
  }
  function beat() { // once a second
    if (!store.mp.code || Net.status() === 'off') return;
    const here = inRoom() || (G && G.mode === 'multi');
    if (here ? Date.now() - lastBeat > BEAT_MS : beat.here) publishMe();
    if (here && !G && [...peers.values()].filter(p => isLive(p) && byJoin(p, { joined: joinedAt, id: store.mp.pid }) < 0).length >= CREW_MAX) { leaveMatch(); $('#mp-error').textContent = `That match is full. The limit is ${CREW_MAX} players.`; Sound.wrong(); }
    if (screenNow() === 'multi' && store.mp.code) renderMatch();
    beat.here = here;
  }
  const isPoints = x => Number.isInteger(x) && x >= 5 && x <= 100;
  // anything from the relay is untrusted: keep only well-formed fields
  function readPeer(s) {
    if (!s || typeof s !== 'object' || !s.boards || typeof s.boards !== 'object') return null;
    const boards = {};
    for (const [k, b] of Object.entries(s.boards).slice(0, 60)) {
      if (!/^(r[1-9]\d{0,2}|d\d{4}-\d\d-\d\d)$/.test(k) || !b || !Array.isArray(b.p)) continue;
      const p = b.p.slice(0, PER_GAME).map(x => (isPoints(x) ? x : 0));
      boards[k] = { s: p.reduce((a, x) => a + x, 0), p, done: b.done === true, k: readPlan(b.k) };
    }
    const num = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
    let d = null; const x = s.d;
    if (x && typeof x === 'object' && num(x.r, 1, MAX_ROUND) !== null && num(x.q, 0, PER_GAME) !== null && ['ask', 'locked', 'ready', 'done'].includes(x.ph) && Array.isArray(x.p) && Array.isArray(x.a))
      d = { r: x.r, q: x.q, ph: x.ph, p: x.p.slice(0, PER_GAME).map(v => (isPoints(v) ? v : 0)), a: x.a.slice(0, PER_GAME).map(v => cleanText(v, 60)), k: readPlan(x.k) };
    return { where: ['dive', 'here'].includes(s.where) ? s.where : 'away', joined: Number(s.joined) || 0, host: s.host === true, d, z: typeof s.z === 'string' ? s.z.slice(0, 600) : '', name: cleanName(typeof s.name === 'string' ? s.name : '') || 'Diver', at: Number(s.at) || 0, bank: String(s.bank || ''), boards };
  }
  function readPlan(k) {
    if (!planOk(k)) return null;
    return { i: k.i.slice(), j: Array.isArray(k.j) ? Array.from({ length: PER_GAME }, (_, i) => Object.fromEntries(Object.entries(k.j[i] || {}).slice(0, 120).filter(([h, p]) => /^[0-9a-z]{4}$/.test(h) && isPoints(p)))) : null };
  }
  function onPeer(pid, raw, stored) {
    if (raw === null) peers.delete(pid);
    else {
      const p = readPeer(raw), old = peers.get(pid);
      if (!p || (old && old.at >= p.at) || (!old && peers.size >= 60)) return; // both relays deliver everything: newest wins
      p.id = pid; p.seen = stored ? 0 : Date.now(); // a stored message may be from someone long gone
      const was = old && isLive(old); peers.set(pid, p);
      if (p.bank !== BANK && !stored && !warnedBank) { warnedBank = true; toast('Someone here has a different game version. Everyone should refresh.'); }
      if (isLive(p) && !was) { if (inRoom()) { toast(`${p.name} joined`); Sound.join(); } if (Date.now() - lastBeat > 600) publishMe(); } // say hello back
      // the host pressed start: dive with them
      if (isLive(p) && host() === p && p.where === 'dive' && p.d && p.d.q === 0 && p.d.ph === 'ask' && inRoom() && !showDaily && !played(store.mp.code, p.d.r) && $('#modal').hidden && $('#menu').hidden) return startGame('multi', `${store.mp.code}-${p.d.r}`);
    }
    if (G && G.phase === 'race') renderRace(false);
    if (screenNow() === 'multi') renderMatch(); else renderStandings();
  }

  // ---------- a live round ----------
  const diversWith = () => { const r = parseInvite(G.key).round; return crew().filter(p => p.d && p.d.r === r && p.where !== 'away'); };
  const answered = p => p.d.q > G.idx || (p.d.q === G.idx && p.d.ph !== 'ask');
  const myRound = () => parseInvite(G.key).round;
  const movedOn = p => !!p && !!p.d && (p.d.r > myRound() || (p.d.r === myRound() && p.d.q > G.idx));
  function lockIn() {
    const t = tierOf(G.results[G.idx].score); G.sinkFrom0 = G.depth - (G.results[G.idx].score ? t.depth : 0);
    G.deadline = Math.max(Date.now(), G.phaseEnd); G.lockedAt = Date.now(); G.phase = 'locked'; G.phaseEnd = 0; save();
    publishMe(); renderHud(); renderPhase();
    const c = $('#lk-card'); c.classList.remove('go'); void c.offsetWidth; c.classList.add('go'); // the answer flies up out of the box, like a sent message
  }
  function tickLocked(now) {
    const others = diversWith();
    if ((now - G.lockedAt > 700 && others.every(answered)) || now > G.deadline + GRACE_MS) startRace();
  }
  // Only that the answer went out: nothing here hints at how it will do, or at who has answered.
  function renderLocked() {
    const r = G.results[G.idx], c = $('#lk-card'), said = r.answer || r.input; c.hidden = !said; c.textContent = said ? `“${said}”` : '';
  }
  function startRace() {
    const r = G.results[G.idx];
    G.phase = 'race'; G.raceAt = Date.now(); save();
    publishMe(); renderHud(); renderRace(true);
    Ocean.setDepth(G.depth, { duration: 2400 });
    Sound.descend(1800);
  }
  // every diver in this round, plus anyone who already finished it earlier
  function raceRows() {
    const i = G.idx, key = 'r' + parseInvite(G.key).round, sum = a => a.slice(0, i + 1).reduce((x, y) => x + y, 0);
    const mine = G.results.map(r => r ? r.score : 0), rows = [{ id: store.mp.pid, joined: joinedAt, me: true, name: store.mp.name || 'You', s: mine[i], a: G.results[i].answer || G.results[i].input, total: sum(mine) }];
    const seen = new Set();
    for (const p of diversWith()) { seen.add(p.id); if (p.d.p.length > i) rows.push({ id: p.id, joined: p.joined, name: p.name, s: p.d.p[i], a: p.d.a[i], total: sum(p.d.p) }); }
    for (const p of peers.values()) { const b = p.boards[key]; if (!seen.has(p.id) && b && b.done && p.bank === BANK) rows.push({ id: p.id, joined: p.joined, name: p.name, s: b.p[i] || 0, a: b.p[i] ? (p.d && p.d.r === parseInvite(G.key).round && p.d.a[i]) || tierOf(b.p[i]).name : '', total: sum(b.p) }); }
    return rows.sort(byJoin).slice(0, CREW_MAX);
  }
  const RACE_STOPS = { 0: 0, 10: 0, 30: 0.27, 60: 0.52, 85: 0.76, 100: 1 }; // how far down the screen each score sinks; the first line is Plankton
  const raceStop = s => RACE_STOPS[s ? tierOf(s).score : 0];
  let raceKey = '', raceTimers = [];
  function renderRace(animate) {
    const rows = raceRows(), key = G.idx + JSON.stringify(rows);
    const box = $('#race'), W = window.innerWidth, H = window.innerHeight, small = W < 760;
    const size = `${W}x${H}`; if (!animate && key + size === raceKey) return;
    const fresh = animate || box.hidden; raceKey = key + size;
    $('#phase-ask').hidden = true; $('#phase-reveal').hidden = true; $('#lock-box').hidden = true; document.body.classList.remove('locked', 'intro'); document.body.classList.add('racing');
    box.hidden = false; Ocean.hideShrimp(true);
    const top = small ? 206 : Math.max(178, H * 0.212), bottom = H - (small ? 166 : 138), yOf = s => top + (bottom - top) * raceStop(s);
    const missY = small ? (rows.length > 6 ? 152 : 134) : rows.length > 6 ? 130 : 118; // no answer: what they typed floats up, faded, above every line
    $('#race-lines').innerHTML = TIERS.slice().reverse().map(t => `<div class="tl" style="transform:translateY(${Math.round(yOf(t.score))}px)"><span>${iconImg(t.key, 'pix tag-ico')} ${small ? '' : `${t.name.toUpperCase()} · `}${t.score}</span></div>`).join('');
    const n = rows.length, gap = small ? 5 : n > 6 ? 8 : 16, padL = small ? 6 : n > 6 ? 56 : 24, padR = small ? 6 : Math.min(230, W * 0.16), room = W - padL - padR;
    // a big crowd on a narrow screen: two divers share each column, pushed apart only when they land at the same depth
    const pair = n > 6 && (room - gap * (n - 1)) / n < 84, cols = pair ? Math.ceil(n / 2) : n;
    const w = Math.min(230, (room - gap * (cols - 1)) / cols), x0 = padL + (room - w * cols - gap * (cols - 1)) / 2;
    const xs = rows.map((_, i) => x0 + (pair ? i >> 1 : i) * (w + gap)), ends = rows.map(p => p.s ? yOf(p.s) : missY);
    const textOf = p => p.a ? `“${p.a}”` : 'NO ANSWER', wordy = text => Math.max(...text.split(' ').map(q => q.length));
    const sizeOf = text => clampN(Math.min((w - (small || pair ? 12 : 26)) / (wordy(text) * 0.45), pair ? 15 : text.length > 26 ? 20 : 29), small ? 9.5 : pair ? 11 : 15, 29);
    const tall = text => { // roughly how high a shared-column card is, name and points included
      const fs = sizeOf(text), fit = Math.max(1, Math.floor((w - 10) / (fs * 0.45))); let lines = 1, at = 0;
      for (const q of text.split(' ')) { if (at && at + 1 + q.length > fit) { lines++; at = 0; } at += (at ? 1 : 0) + q.length; while (at > fit) { lines++; at -= fit; } }
      return 46 + lines * fs * 0.95;
    };
    if (pair) for (let i = 0; i + 1 < n; i += 2) {
      const [a, b] = ends[i] <= ends[i + 1] ? [i, i + 1] : [i + 1, i], ha = tall(textOf(rows[a])), hb = tall(textOf(rows[b]));
      const push = (ha + hb) / 2 + 4 - (ends[b] - ends[a]); if (push <= 0) continue;
      ends[a] -= push / 2; ends[b] += push / 2;
      const shift = Math.max(0, (small ? 112 : 84) + ha / 2 - ends[a]) || -Math.max(0, ends[b] + hb / 2 - (H - 92)); ends[a] += shift; ends[b] += shift;
    }
    box.classList.toggle('crowd', pair); box.classList.toggle('many', n > 6);
    const lanes = $('#race-lanes'), landNow = !fresh || store.settings.motion === 'reduced';
    const have = new Map([...lanes.children].map(el => [el.dataset.id, el])); if (fresh) { lanes.innerHTML = ''; have.clear(); raceTimers.forEach(clearTimeout); raceTimers = []; }
    rows.forEach((p, i) => {
      const t = p.s ? tierOf(p.s) : null, text = textOf(p), late = !have.has(p.id), end = ends[i];
      const fs = sizeOf(text);
      const el = have.get(p.id) || document.createElement('div'); have.delete(p.id); el.dataset.id = p.id;
      el.style.cssText = `--w:${w}px;--x:${xs[i]}px;--fs:${fs}px;--tc:${t ? t.color : '#7887ad'};--y:${late && !landNow ? yOf(0) : end}px`;
      el.className = `lane${p.me ? ' me' : ''}${p.s ? '' : ' missed'}${!late || landNow ? ' landed' : ' go'}`;
      const card = `<div class="ln-in"><span class="ln-name">${esc(p.name)}</span><div class="ln-card">${esc(text)}</div><div class="ln-foot"><img class="ln-shrimp" src="${shrimpURL()}" alt=""><span class="ln-pts">+${p.s}<em>${p.total} total</em></span></div></div>`; if (el.card !== card) { el.innerHTML = card; el.card = card; } // only what changed
      if (late) lanes.appendChild(el);
      if (late && !landNow) {
        const cx = xs[i] + w / 2, dur = 500 + Math.max(0, raceStop(p.s)) * 2300;
        raceTimers.push(setTimeout(() => Ocean.ring(cx, top - 20, n > 3 ? 12 : 20, w * 0.4, 30), 160));
        raceTimers.push(setTimeout(() => { el.style.setProperty('--dur', `${dur}ms`); el.style.setProperty('--y', `${end}px`); if (p.me && !p.s) Sound.float(); }, 620));
        for (let k = 1; k < 5; k++) raceTimers.push(setTimeout(() => Ocean.ring(cx, el.getBoundingClientRect().top - 30, 3, w * 0.3, 10), 620 + dur * k / 5));
        raceTimers.push(setTimeout(() => { el.classList.replace('go', 'landed'); if (!p.s) return p.me && Sound.miss(); Sound.land(t.score); if (p.me) Sound.correct(t.score); }, 620 + dur));
        if (p.me && p.s) TIERS.slice().reverse().filter(x => x.score > 10 && x.score <= t.score).forEach((x, k) => raceTimers.push(setTimeout(() => Sound.pass(k), 620 + dur * (0.25 + 0.7 * raceStop(x.score) / Math.max(0.01, raceStop(p.s))))));
      }
    });
    have.forEach(el => el.remove());
    tickRace(Date.now());
  }
  let shrimpSrc = ''; const shrimpURL = () => shrimpSrc || (shrimpSrc = Ocean.sprite('shrimp').c.toDataURL());
  function hideRace() { if ($('#race').hidden) return; $('#race').hidden = true; raceTimers.forEach(clearTimeout); raceTimers = []; raceKey = ''; document.body.classList.remove('racing'); Ocean.hideShrimp(false); }
  function tickRace(now) {
    const boss = host(), wait = !boss && !settled(), shown = now - G.raceAt, last = G.idx === PER_GAME - 1, btn = $('#btn-race'), label = last ? 'FINAL SCORES' : 'NEXT PROMPT';
    btn.hidden = !!boss || wait; btn.disabled = shown < RACE_MIN_MS; if (btn.textContent !== label) btn.textContent = label;
    const note = boss ? `waiting for ${boss.name} to ${last ? 'show the final scores' : 'go to the next prompt'}` : ''; if ($('#race-note').textContent !== note) $('#race-note').textContent = note;
    if (boss && shown >= RACE_MIN_MS && movedOn(boss)) advance();
  }
  function advance() { if (G.idx === PER_GAME - 1) finish(); else beginQuestion(G.idx + 1); }
  function raceNext() { if (!G || G.phase !== 'race' || host() || !settled() || Date.now() - G.raceAt < RACE_MIN_MS) return; Sound.click(); advance(); }

  const matchTopic = code => 'kr2/' + ['a', 'b'].map(s => strHash(s + '|krillion-match|' + code).toString(16).padStart(8, '0')).join('');
  const randomId = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('');
  // Is anyone already using this code? Listens without announcing us; gives up (free) when the relays can't be reached.
  function codeTaken(code) {
    return new Promise(done => {
      let timer; const end = taken => { clearTimeout(timer); Net.leave(); done(taken); };
      timer = setTimeout(() => end(false), 5000);
      let live = false;
      Net.join({ base: matchTopic(code), pid: randomId(), onPeer: (id, s) => { if (s) end(true); },
        onStatus: st => { if (st === 'live' && !live) { live = true; clearTimeout(timer); timer = setTimeout(() => end(false), 1200); } } });
    });
  }
  async function createMatch() { // only 9,000 codes exist, so skip any that strangers are playing
    const btns = [$('#mp-create'), $('#mp-join-btn')], label = btns[0].textContent;
    btns.forEach(b => b.disabled = true); btns[0].textContent = 'GETTING CODE…';
    let code = makeCode();
    for (let i = 0; i < 5 && await codeTaken(code); i++) code = makeCode();
    btns.forEach(b => b.disabled = false); btns[0].textContent = label;
    if (G || document.body.dataset.screen !== 'multi') return; // they went elsewhere meanwhile
    store.mp.host = code; enterMatch(code); renderMatch();
  }
  function connectMatch() {
    peers = new Map(); warnedBank = false; liveAt = 0; connAt = Date.now(); lastHost = null;
    if (!(G && G.mode === 'multi' && store.mp.joined)) store.mp.joined = Date.now(); // a refresh mid-dive keeps your place in the line
    joinedAt = store.mp.joined; save();
    const { code, pid } = store.mp;
    Net.join({ base: matchTopic(code), pid, onPeer, onStatus: renderStatus });
    publishMe();
  }
  function enterMatch(code) {
    showDaily = false; lastDive = null;
    if (store.mp.code === code && Net.status() !== 'off') return;
    if (!store.mp.pid) store.mp.pid = randomId();
    store.mp.code = code;
    const room = store.rooms[code] || (store.rooms[code] = { boards: {} }); room.at = Date.now();
    const d = store.daily[todayKey()]; if (d) putBoard({ code, board: 'd' + d.key }, d.results, d.score, true);
    const old = Object.keys(store.rooms).sort((a, b) => store.rooms[b].at - store.rooms[a].at).slice(20); old.forEach(c => delete store.rooms[c]);
    save(); connectMatch();
  }
  function leaveMatch() {
    const { code } = store.mp; store.mp.host = '';
    if (!Object.keys(myBoards(code)).length) Net.publish(null); // never played: vanish from the standings
    else Net.publish({ name: store.mp.name, at: stamp(), joined: joinedAt, bank: BANK, where: 'away', d: null, boards: myBoards(code) });
    Net.leave(); peers = new Map(); store.mp.code = ''; lastDive = null; showDaily = false; save(); showMulti();
  }

  // ---------- standings ----------
  function standingsHtml(code, board) {
    const mine = myBoards(code)[board];
    const rows = [{ me: true, name: store.mp.name || 'You', b: mine }];
    if (code === store.mp.code) for (const p of peers.values()) rows.push({ name: p.name, b: p.boards[board], stale: p.bank !== BANK });
    if (board[0] === 'r') for (let i = rows.length - 1; i > 0; i--) if (!rows[i].b) rows.splice(i, 1); // only those who dived this round
    rows.sort((x, y) => !!y.b - !!x.b || (x.b && y.b.s - x.b.s) || x.name.localeCompare(y.name));
    return rows.map(({ me, name, b, stale }) => {
      const rank = b ? 1 + rows.filter(o => o.b && o.b.s > b.s).length : '–';
      const pips = Array.from({ length: PER_GAME }, (_, i) => { const x = b && b.p[i]; return `<i${x ? ` style="background:${tierOf(x).color}"` : x === 0 ? ' class="miss"' : ''}></i>`; }).join('');
      const note = stale ? 'needs refresh' : !b ? 'not started' : b.done ? 'finished' : `${b.p.length}/${PER_GAME}`;
      return `<li class="${me ? 'me' : ''}${b ? '' : ' idle'}"><span class="s-rank">${rank}</span><span class="s-name">${esc(name)}${me ? ' <em>YOU</em>' : ''}</span><span class="s-pips" aria-hidden="true">${pips}</span><span class="s-note">${note}</span><b>${b ? b.s : 0}</b></li>`;
    }).join('');
  }
  // the final board: every player's name and total, best first
  function boardHtml(code, board) {
    const rows = [{ me: true, name: store.mp.name || 'You', b: myBoards(code)[board] }];
    if (code === store.mp.code) for (const p of peers.values()) if (p.bank === BANK && p.boards[board]) rows.push({ name: p.name, b: p.boards[board], left: !isLive(p) });
    const sum = x => (x.b ? x.b.s : 0); rows.sort((x, y) => sum(y) - sum(x) || x.name.localeCompare(y.name));
    return rows.map(x => {
      const rank = 1 + rows.filter(o => sum(o) > sum(x)).length, done = x.b && x.b.done;
      return `<li class="${x.me ? 'me ' : ''}${rank === 1 ? 'top' : ''}"><span class="s-rank">${rank}</span><span class="s-name">${esc(x.name)}${x.me ? ' <em>YOU</em>' : ''}${done ? '' : ` <em class="still">${x.left ? 'LEFT' : 'STILL DIVING'}</em>`}</span><b>${sum(x)}</b></li>`;
    }).join('');
  }
  function renderAgain() {
    const same = parseInvite(resultsEntry.key).code === store.mp.code, boss = same ? host() : null;
    $('#again-label').textContent = boss ? 'BACK TO THE MATCH' : 'DIVE AGAIN TOGETHER'; $('#again-sub').textContent = boss ? `${boss.name} starts the next round` : 'starts for everyone in the match';
  }
  function renderStandings() {
    const sc = screenNow();
    if (sc === 'results' && resultsEntry) { const b = entryBoard(resultsEntry); if (b) { const el = $('#res-standings'); el.innerHTML = resultsEntry.mode === 'multi' ? boardHtml(b.code, b.board) : standingsHtml(b.code, b.board); el.classList.toggle('many', el.children.length > 6); } if (resultsEntry.mode === 'multi') renderAgain(); }
    if (sc === 'multi' && store.mp.code) $('#mp-standings').innerHTML = showDaily ? standingsHtml(store.mp.code, 'd' + todayKey()) : lobbyHtml();
  }
  function lobbyHtml() {
    const total = boards => Object.entries(boards).reduce((n, [k, b]) => n + (k[0] === 'r' ? b.s : 0), 0);
    const rows = [{ me: true, id: store.mp.pid, joined: joinedAt, name: store.mp.name || 'You', where: 'here', t: total(myBoards(store.mp.code)) }, ...crew().map(p => ({ ...p, t: total(p.boards) }))].sort(byJoin);
    const lead = (host() || { id: store.mp.pid }).id;
    return Array.from({ length: CREW_MAX }, (_, i) => { const p = rows[i];
      return p ? `<li class="lobby${p.me ? ' me' : ''}"><span class="s-rank">${i + 1}</span><span class="s-name">${esc(p.name)}${p.me ? ' <em>YOU</em>' : ''}${p.id === lead ? ' <em class="hst">HOST</em>' : ''}</span><span class="s-note">${p.where === 'dive' && p.d ? `diving · ${Math.min(PER_GAME, p.d.q + 1)}/${PER_GAME}` : p.t ? `${fmt(p.t)} pts` : 'ready'}</span></li>` : `<li class="lobby empty"><span class="s-rank">${i + 1}</span><span class="s-name">open</span><span></span></li>`; }).join('');
  }
  function renderStatus() {
    const st = Net.status(); if (st !== 'live') liveAt = 0; else if (!liveAt) liveAt = Date.now();
    const el = $('#mp-status'); el.dataset.st = st;
    el.textContent = st === 'live' ? 'CONNECTED' : 'CONNECTING…';
  }

  // ---------- match screen ----------
  function showMulti() {
    if (G) return showGame();
    show('multi'); Ocean.setView('menu');
    if (store.mp.code && Net.status() === 'off') connectMatch();
    joinStep(false); nameError('');
    renderMatch();
  }
  // a round that is already past its first prompt
  const diving = () => crew().find(p => p.where === 'dive' && p.d && !played(store.mp.code, p.d.r) && !(p.d.q === 0 && p.d.ph === 'ask'));
  function startRound() { if (!host() && settled() && !diving()) startGame('multi', `${store.mp.code}-${nextRound()}`); else showMulti(); }
  function renderMatch() {
    const code = store.mp.code; $('#mp-join').hidden = !!code; $('#mp-room').hidden = !code;
    if (!code) { if (document.activeElement !== $('#mp-name')) $('#mp-name').value = store.mp.name; return; }
    const n = nextRound(), day = todayKey(), others = crew(), boss = host(), ok = !boss && settled(), busy = diving(), miss = missedRound();
    $('#mp-code').textContent = code;
    // nobody else yet and nothing played: just the code
    $('#mp-room').classList.toggle('fresh', !others.length && !busy && !Object.keys(myBoards(code)).some(k => k[0] === 'r'));
    $('#mp-tab-round').classList.toggle('on', !showDaily); $('#mp-tab-daily').classList.toggle('on', showDaily);
    $('#mp-tab-daily').textContent = `DAILY DIVE #${dayIndex(day) + 1}`;
    $('#mp-hint').textContent = showDaily ? 'How everyone in this match did on the Daily Dive.' : busy ? `Round ${busy.d.r} is under way. You're in the next one.` : boss ? `${boss.name} is the host and starts each round.` : others.length ? 'You are the host. It starts for everybody at once.' : 'Share the code. When your friends are here, start the round.';
    $('#mp-dive').disabled = !showDaily && (!!busy || !ok);
    $('#mp-dive-label').textContent = showDaily ? (store.daily[day] ? 'DAILY DIVE - COMPLETED' : 'DIVE THE DAILY') : busy ? 'WAITING…' : boss ? `WAITING FOR ${boss.name.toUpperCase()}` : !ok ? 'CONNECTING…' : others.length ? `START ROUND ${n}` : `START ROUND ${n} ALONE`;
    $('#mp-solo').hidden = showDaily || !miss || miss === n || !!busy; $('#mp-solo').textContent = `PLAY ROUND ${miss} THAT YOU MISSED`; $('#mp-solo').dataset.r = miss || '';
    renderStatus(); renderStandings();
  }
  function joinStep(code) { $('#mp-step-name').hidden = code; $('#mp-join-form').hidden = !code; }
  function nameError(msg) { $('#mp-error').textContent = msg; $('#mp-name').classList.toggle('bad', !!msg); $('#mp-name').setAttribute('aria-invalid', String(!!msg)); }
  function takeName(btn) {
    const name = cleanName($('#mp-name').value);
    if (!name) { nameError('You need to enter a nickname first'); Sound.wrong(); shake($('#mp-name')); shake(btn); $('#mp-name').focus(); return false; }
    store.mp.name = name; save(); nameError(''); return true;
  }
  function wireMulti() {
    $('#mp-create').addEventListener('click', e => { if (!takeName(e.currentTarget)) return; Sound.click(); $('#mp-code-in').value = ''; createMatch(); });
    // the code goes in by itself once all 4 digits are there; an invite link has already filled it in
    const join = () => {
      const box = $('#mp-code-in'), m = parseInvite(box.value);
      if (!m) { box.classList.add('bad'); Sound.wrong(); shake(box); return box.focus(); }
      Sound.click(); box.value = ''; box.blur(); enterMatch(m.code); renderMatch();
    };
    $('#mp-join-btn').addEventListener('click', e => {
      if (!takeName(e.currentTarget)) return;
      if (parseInvite($('#mp-code-in').value)) return join();
      Sound.click(); joinStep(true); $('#mp-code-in').classList.remove('bad'); $('#mp-code-in').focus();
    });
    $('#mp-name').addEventListener('input', () => nameError(''));
    $('#mp-name').addEventListener('keydown', e => { if (e.key === 'Enter' && parseInvite($('#mp-code-in').value)) $('#mp-join-btn').click(); });
    $('#mp-code-in').addEventListener('input', e => {
      const box = e.currentTarget; box.classList.remove('bad'); box.value = box.value.replace(/\D/g, '').slice(0, 4);
      if (box.value.length === 4) join();
    });
    $('#mp-join-form').addEventListener('submit', e => { e.preventDefault(); join(); });
    $('#mp-back').addEventListener('click', () => { Sound.click(); $('#mp-code-in').value = ''; joinStep(false); });
    $('#mp-copy').addEventListener('click', () => {
      copyText(`Dive with me on Krillion 🦐 Code ${store.mp.code}\n${inviteUrl(store.mp.code)}`, 'Invite copied to clipboard');
    });
    $('#mp-tab-round').addEventListener('click', () => { showDaily = false; Sound.click(); renderMatch(); });
    $('#mp-tab-daily').addEventListener('click', () => { showDaily = true; Sound.click(); renderMatch(); });
    $('#mp-dive').addEventListener('click', () => { Sound.click(); if (showDaily) startGame('daily'); else startRound(); });
    $('#mp-solo').addEventListener('click', e => { Sound.click(); startGame('multi', `${store.mp.code}-${e.currentTarget.dataset.r}`); });
    $('#btn-race').addEventListener('click', raceNext);
    window.addEventListener('resize', () => { if (G && G.phase === 'race') renderRace(false); });
    window.addEventListener('pagehide', () => { if (store.mp.code && Net.status() !== 'off') Net.publish({ name: store.mp.name, at: stamp(), joined: joinedAt, bank: BANK, where: 'away', d: null, boards: myBoards(store.mp.code) }); });
    window.addEventListener('pageshow', e => { if (e.persisted && store.mp.code) publishMe(); });
    $('#mp-leave').addEventListener('click', () => { Sound.click(); leaveMatch(); });
  }
  function bootMatch() {
    const raw = new URLSearchParams(location.search).get('match'); const m = parseInvite(raw);
    if (raw !== null) history.replaceState(null, '', location.pathname);
    if (m && G) { $('#mp-code-in').value = m.code; toast('Finish this dive, then join from Multiplayer'); }
    else if (m && store.mp.name) { enterMatch(m.code); return showMulti(); }
    else if (m) { if (store.mp.code) store.mp.code = ''; showMulti(); $('#mp-code-in').value = m.code; setTimeout(() => $('#mp-name').focus({ preventScroll: true }), 80); return; }
    else if (raw !== null) toast("That invite link isn't valid");
    if (store.mp.code) connectMatch();
  }

  // ---------- overlays ----------
  let lastFocus = null;
  function openModal(title, html) {
    lastFocus = lastFocus || document.activeElement;
    $('#modal-title').textContent = title; $('#modal-body').innerHTML = html; $('#modal').hidden = false; $('#menu').hidden = true;
    $$('#modal [data-close]').forEach(b => b.onclick = closeModal);
    setTimeout(() => ($('#modal-body button, #modal-body input') || $('#modal [data-close]')).focus({ preventScroll: true }), 30);
  }
  function closeModal() { if (!$('#modal').hidden) Sound.close(); $('#modal').hidden = true; restoreFocus(); }
  function restoreFocus() {
    if (G && G.phase === 'answering' && document.body.dataset.screen === 'game') $('#answer').focus({ preventScroll: true });
    else if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
  }
  function confirmBox(msg, ok) {
    openModal('ARE YOU SURE?', `<p>${esc(msg)}</p><div class="modal-actions"><button class="btn btn-ghost" data-close>CANCEL</button><button class="btn btn-pink" id="confirm-ok">CONFIRM</button></div>`);
    $('#confirm-ok').onclick = () => { closeModal(); ok(); };
  }
  function openMenu() {
    lastFocus = document.activeElement;
    $('#menu').hidden = false; $('#menu-quit').hidden = !G; $('#menu-restart').hidden = !G || oneShot();
    $('#menu-acts').hidden = !G;
    setTimeout(() => $('#menu .tile').focus({ preventScroll: true }), 30);
  }
  function closeMenu() { if (!$('#menu').hidden) Sound.close(); $('#menu').hidden = true; restoreFocus(); }
  let toastT = null;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }

  function menuAction(act) {
    closeMenu();
    if (act === 'home') return leaveThen(showTitle);
    if (act === 'daily') return G && G.mode === 'daily' ? showGame() : leaveThen(() => startGame('daily'));
    if (act === 'multi') return leaveThen(showMulti);
    if (act === 'unlimited') return leaveThen(() => startGame('unlimited'));
    if (act === 'packs') return leaveThen(showPacks);
    if (act === 'archive') return leaveThen(showArchive);
    if (act === 'quit') return quitDive();
    if (act === 'restart') return restartDive();
    if (act === 'stats') return openStats();
    if (act === 'settings') return openSettings();
    if (act === 'help') return openHelp();
  }

  function updateCountdown() {
    const s = hms(msToMidnight());
    $$('.cd').forEach(e => e.textContent = s); $('#st-next').textContent = s;
    // roll over at midnight
    if (document.body.dataset.screen === 'title') { const k = todayKey(); if (k !== updateCountdown.k) { updateCountdown.k = k; updateTitle(); } }
  }

  // ---------- wiring ----------
  function wire() {
    $('#logo-word').innerHTML = [...'KRILLION'].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('');
    $('#mn-puffer').src = Ocean.sprite('puffer').c.toDataURL();
    $('#howto-tiers').innerHTML = TIERS.slice().reverse().map(t => `<span style="color:${t.color}">${t.name} +${t.score}</span>`).join('');
    $('#howto-toggle').addEventListener('click', e => { const box = $('#howto'); box.hidden = !box.hidden; e.currentTarget.setAttribute('aria-expanded', String(!box.hidden)); Sound.click(); });
    $('#btn-begin').addEventListener('click', () => { Sound.click(); if (G) showGame(); else startGame('daily'); });
    $$('[data-go]').forEach(b => b.addEventListener('click', () => {
      Sound.click(); const g = b.dataset.go;
      if (g === 'archive') showArchive(); else if (g === 'packs') showPacks(); else if (g === 'multi') showMulti(); else if (g === 'unlimited') startGame('unlimited'); else showTitle();
    }));
    $('#answer-form').addEventListener('submit', e => { e.preventDefault(); submit(); });
    $('#answer').addEventListener('input', e => { if (pendingSuggest && window.Match.norm(e.target.value) !== pendingSuggest.n) clearSuggest(); if (G) { G.input = e.target.value; save(); } if (store.settings.sound) Sound.key(); });

    $('#btn-skip').addEventListener('click', skip);
    $('#btn-descend').addEventListener('click', next);
    $('#btn-again').addEventListener('click', () => { const e = resultsEntry; Sound.click();
      if (e && e.mode === 'pack') startGame('pack', e.key);
      else if (e && e.mode === 'multi') { const m = parseInvite(e.key); enterMatch(m.code); startRound(); }
      else startGame('unlimited'); });
    $('#btn-res-match').addEventListener('click', () => { Sound.click(); showMulti(); });
    wireMulti();
    $('#btn-res-archive').addEventListener('click', () => { Sound.click(); showArchive(); });
    $('#btn-stats2').addEventListener('click', openStats);
    $('#btn-share').addEventListener('click', copyShare);
    $('#btn-share2').addEventListener('click', async () => { if (navigator.share && resultsEntry) { try { await navigator.share({ text: shareText(resultsEntry) }); return; } catch (e) { if (e.name === 'AbortError') return; } } copyShare(); });
    $('#btn-quit').addEventListener('click', quitDive);
    $('#btn-restart').addEventListener('click', restartDive);
    $('#btn-res-home').addEventListener('click', () => { Sound.click(); showTitle(); });
    $('#btn-settings').addEventListener('click', () => { Sound.click(); openSettings(); });
    $('#btn-menu').addEventListener('click', () => { Sound.click(); openMenu(); });
    $('#btn-sound').addEventListener('click', () => { store.settings.sound = !store.settings.sound; applySettings(); save(); Sound.click(); toast(store.settings.sound ? 'Sound on' : 'Sound off'); });
    $$('#menu [data-act]').forEach(b => b.addEventListener('click', () => menuAction(b.dataset.act)));
    $('#menu').addEventListener('click', e => { if (e.target.id === 'menu' || e.target.closest('[data-close]')) closeMenu(); });
    $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
    $('#cal-prev').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); renderCal(); });
    $('#cal-next').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); renderCal(); });

    document.addEventListener('keydown', e => {
      const typing = e.target.matches('input[type=text], textarea');
      if (e.key === 'Escape') {
        if (!$('#modal').hidden) return closeModal();
        if (!$('#menu').hidden) return closeMenu();
        if (['archive', 'packs', 'multi'].includes(document.body.dataset.screen)) return showTitle();
        return;
      }
      if (!$('#modal').hidden || !$('#menu').hidden) {
        if (e.key === 'Tab') trapFocus(e, !$('#modal').hidden ? $('#modal .modal') : $('#menu .menu-box'));
        return;
      }
      if (typing) return;
      if (e.key === 'm' || e.key === 'M') { e.preventDefault(); return openMenu(); }
      if (e.key === 's' || e.key === 'S') { return $('#btn-sound').click(); }
      if (e.key === 'Enter' && !e.target.matches('button, a, input')) {
        const sc = document.body.dataset.screen;
        if (sc === 'title') { e.preventDefault(); $('#btn-begin').click(); }
        else if (sc === 'game' && G && G.phase === 'race') { e.preventDefault(); raceNext(); }
        else if (sc === 'game' && G && G.phase === 'reveal' && !$('#btn-descend').disabled) { e.preventDefault(); next(); }
        else if (sc === 'game' && G && G.phase === 'reading' && e.shiftKey) skip();
      }
      if (document.body.dataset.screen === 'game' && G && G.phase === 'answering' && e.key.length === 1 && !e.metaKey && !e.ctrlKey) $('#answer').focus();
    });
    // anything pressed that made no sound of its own gets a click
    document.addEventListener('click', e => { const b = e.target.closest('button, a[href], summary, select, input[type=checkbox], input[type=range], [role=button]'); if (b && !b.disabled && Sound.quiet(60)) Sound.click(); });
    document.addEventListener('pointerover', e => { const b = e.pointerType === 'mouse' && e.target.closest('button, a[href]'); if (b && !b.disabled && !b.contains(e.relatedTarget)) Sound.hover(); });
    document.addEventListener('pointerdown', () => { Sound.unlock(); if (store.settings.sound && store.settings.ambience) Sound.startAmbience(); }, { once: true });
    document.addEventListener('keydown', () => { Sound.unlock(); if (store.settings.sound && store.settings.ambience) Sound.startAmbience(); }, { once: true });
    window.addEventListener('storage', e => { if (e.key === SKEY && !G) { load(); if (document.body.dataset.screen === 'title') updateTitle(); } });
  }
  function trapFocus(e, root) {
    const f = [...root.querySelectorAll('button:not([disabled]):not([hidden]), input, [tabindex]:not([tabindex="-1"])')].filter(x => x.offsetParent !== null);
    if (!f.length) return; const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  // ---------- boot ----------
  function boot() {
    load(); loadVotes(); setTimeout(syncVotes, 2500);
    Ocean.init($('#ocean'));
    applySettings(); wire(); buildGauge();
    if (!QS.length) { document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;bottom:8px;left:8px;color:#f66">Question database failed to load.</p>'); }
    // resume an in-progress dive (refresh never resets the timer: phase deadlines are absolute timestamps)
    const A = store.active;
    const fresh = A && (A.mode === 'daily' || A.mode === 'multi' || (Date.now() - (A.phaseEnd || 0) < 60000 && Date.now() - (A.startedAt || 0) < 3600000) || A.pausedLeft);
    if (A && fresh && A.ids && A.ids.every(id => BY_ID.has(id))) {
      if (A.pausedLeft && A.phase === 'answering') { A.phaseEnd = Date.now() + A.pausedLeft; delete A.pausedLeft; }
      G = store.active; Ocean.setView('game', true); showGame();
    } else {
      store.active = null; Ocean.setView('title', true); showTitle();
    }
    bootMatch();
    buildDepthLabels(); requestAnimationFrame(labelLoop);
    tickTimer = setInterval(tick, 100);
    setInterval(updateCountdown, 1000); setInterval(beat, 1000);
    document.addEventListener('visibilitychange', () => {
      // Practice dives pause while the tab is hidden; the Daily Dive and match dives keep running so they can't be paused to look things up.
      if (G && !oneShot() && G.phase === 'answering') {
        if (document.hidden) { G.pausedLeft = Math.max(0, G.phaseEnd - Date.now()); save(); }
        else if (G.pausedLeft !== undefined) { G.phaseEnd = Date.now() + G.pausedLeft; delete G.pausedLeft; save(); }
      }
      if (!document.hidden) tick();
    });
  }

  // test hooks (used by automated checks; harmless in play)
  window.__krillion = { BANK, randomIds, markSeen, seenBits, seenFrom, livePoints, castVote, roundPlan, get G() { return G; }, get store() { return store; }, get peers() { return peers; }, get joinedAt() { return joinedAt; }, set joinedAt(v) { joinedAt = v; }, crew, POOL, shareBelow, showResults, dailyIds, randomIds, seriesIds, makeCode, parseInvite, PACKS, inPack, QS, BY_ID, submit, next, skip, finish };
  // a dive that was under way needs its answers at once; otherwise the title comes up while they load
  let under = false; try { under = !!JSON.parse(localStorage.getItem(SKEY)).active; } catch (e) { /* first visit */ }
  if (under && !DB.ready) { document.body.classList.add('loading'); DB.whenReady(() => { document.body.classList.remove('loading'); boot(); }); } else boot();
})();

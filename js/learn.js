// Krillion — scores that learn. Every accepted answer is a vote; an answer people say more often than its tier
// predicts loses a few points, one they say less often gains a few. Works in browser and Node.
(function (root) {
  'use strict';
  // the share of players expected to give one particular answer of each tier
  const EXPECT = { 10: 0.08, 30: 0.025, 60: 0.006, 85: 0.002, 100: 0.0007 };
  const CALM = 4; // votes it takes before a surprise counts for much
  const NUDGE = 4, CROWD = 25; // at most this many points up or down until this many people have answered
  // base: the written score. n of N players gave this answer. Returns the points it is worth now.
  function adjust(base, n, N) {
    const e = EXPECT[base]; if (!e || !N) return base;
    const surprise = Math.log((n + CALM) / (e * N + CALM));
    const cap = N < CROWD ? NUDGE : Math.min(30, NUDGE + (N - CROWD) / 10); // with a real crowd it can drift into the next tier
    const move = Math.max(-cap, Math.min(cap, 5 * (1 + Math.max(0, N - CROWD) / 100) * surprise));
    return Math.max(5, Math.min(100, Math.round(base - move)));
  }
  // votes travel as "gen52.a1b2 new7.00zz …": question and a 4-character hash of the answer
  const shortId = id => id.replace(/-0*/, '');
  const pack = votes => Object.entries(votes).map(([q, h]) => `${q}.${h}`).join(' ');
  function unpack(text) {
    const out = {}; if (typeof text !== 'string') return out;
    for (const m of text.slice(0, 6000).matchAll(/(?:^| )([a-z]{3}\d{1,4})\.([0-9a-z]{4})(?= |$)/g)) out[m[1]] = m[2];
    return out;
  }
  const api = { adjust, shortId, pack, unpack };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Learn = api;
})(typeof window !== 'undefined' ? window : globalThis);

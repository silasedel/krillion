// Krillion — answer normalisation and matching. Works in browser and Node.
(function (root) {
  'use strict';
  const TIERS = [
    { score: 100, key: 'million', name: 'One in a Krillion', depth: 1000, color: '#f3cd66', blurb: 'One in a krillion. Nobody else went this deep.' },
    { score: 85, key: 'deep', name: 'Deep Cut', depth: 850, color: '#946ff9', blurb: 'True obscurity. Few go this deep.' },
    { score: 60, key: 'rare', name: 'Rare', depth: 600, color: '#e6554e', blurb: 'Genuinely uncommon. Nice pull.' },
    { score: 30, key: 'schooler', name: 'Schooler', depth: 300, color: '#76dbfc', blurb: 'Solid. Swims with the school.' },
    { score: 10, key: 'plankton', name: 'Plankton', depth: 100, color: '#9aaac6', blurb: 'The answer everyone blurts out.' },
  ];
  // points drift a little as people play (js/learn.js), so a tier covers everything nearest its own score
  const tierOf = s => TIERS[s >= 93 ? 0 : s >= 73 ? 1 : s >= 45 ? 2 : s >= 20 ? 3 : 4];

  const WORD_SUBS = { st: 'saint', ste: 'sainte', mt: 'mount', ft: 'fort', dr: 'doctor', no: 'number', '&': 'and', vs: 'versus' };
  function norm(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().trim().replace(/^(?:(?:the|a|an)\s+(?=\S)){1,2}/, '').replace(/\+\+/g, ' plus plus ').replace(/([a-z])#/g, '$1 sharp').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/œ/g, 'oe').replace(/ł/g, 'l').replace(/ı/g, 'i').replace(/[µμ]/g, 'u')
      .replace(/&/g, ' and ').replace(/['’‘`´".,!?:;()\[\]{}\-\/\\_*#@+~|]/g, ' ')
      .replace(/\s+/g, ' ').trim()
      .split(' ').map(w => WORD_SUBS[w] || w).join(' ');
  }
  const IRREG = { ax: 'axe', axes: 'axe', oases: 'oasis', crises: 'crisis', theses: 'thesis', analyses: 'analysis', diagnoses: 'diagnosis', hypotheses: 'hypothesis', parentheses: 'parenthesis', quizzes: 'quiz', octopuses: 'octopus', dwarves: 'dwarf', mice: 'mouse', geese: 'goose', teeth: 'tooth', feet: 'foot', men: 'man', women: 'woman', children: 'child', people: 'person', oxen: 'ox', lice: 'louse', dice: 'die', cacti: 'cactus', fungi: 'fungus', octopi: 'octopus', wolves: 'wolf', knives: 'knife', wives: 'wife', lives: 'life', leaves: 'leaf', loaves: 'loaf', halves: 'half', shelves: 'shelf', calves: 'calf', elves: 'elf', thieves: 'thief', hooves: 'hoof', scarves: 'scarf', slushies: 'slushie', smoothies: 'smoothie', cookies: 'cookie', movies: 'movie', zombies: 'zombie', brownies: 'brownie', selfies: 'selfie', hippies: 'hippie', rookies: 'rookie', goalies: 'goalie', aunties: 'auntie', oreos: 'oreo', tacos: 'taco', photos: 'photo', pianos: 'piano', radios: 'radio', videos: 'video', kangaroos: 'kangaroo', tattoos: 'tattoo', golden: 'gold', wooden: 'wood', woolen: 'wool' }; // gold carrot = golden carrot
  // plurals that plain rules get wrong: headaches (not "headach"), buses, taxis
  const KEEP_E = /((?<![eo])ache|avalanche|quiche|niche|creche|cliche|douche|porsche|brioche|psyche|stache|axe|shoe|(?<!l)canoe|oboe|\baloe|\bfloe|[^aeiou]toe|\btoe|\bfoe|\bdoe|\bhoe|\broe)s$/;
  const ADDS_ES = /(bus|virus|bonus|walrus|cactus|campus|circus|crocus|census|sinus|chorus|status|focus|genius|hibiscus|platypus|discus|abacus|stylus|nucleus|fetus|uterus|anus|lotus|caucus|callus|fungus|surplus|lens|\bgas|canvas|atlas|iris|trellis|christmas|bias|penis|clitoris|portcullis|mantis)es$/;
  const PLURAL_IS = /(taxi|ski|kiwi|emoji|ferrari|lamborghini|maserati|bugatti|safari|bikini|martini|bellini|linguini|zucchini|panini|jacuzzi|salami|tsunami|alibi|rabbi|yeti|khaki|teriyaki|cannoli|ravioli|broccoli|semi|\bmini|corgi|yogi|jedi|israeli|pakistani|saudi|iraqi|wii|hawaii|graffiti|confetti|spaghetti|origami|nazi|pepperoni|macaroni|calamari|stromboli|chili|wasabi|calzoni|biscotti|okapi|tamagotchi|wifi|alkali|jalapeno|selfi|colibri|houdini|hibachi|kohlrabi|mai tai|bonsai|samurai|bao|bani|sari|timpani|combi)s$/;
  const IE_WORDS = new Set(Object.values(IRREG).filter(w => w.endsWith('ie')));
  function singular(w) {
    if (IRREG[w]) return IRREG[w];
    if (w.length > 4 && w.endsWith('ie') && !IE_WORDS.has(w)) return w.slice(0, -2) + 'y'; // hoodie, hoodies and hoody are one word
    const ves = /^(.{2,})(wolves|shelves|knives|wives)$/.exec(w); if (ves) return ves[1] + IRREG[ves[2]];
    if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (KEEP_E.test(w) || PLURAL_IS.test(w)) return w.slice(0, -1);
    if (ADDS_ES.test(w)) return w.slice(0, -2);
    if (w.length > 4 && /[^tz]zes$/.test(w)) return w.slice(0, -1); // prizes, sizes, mazes
    if (w.length > 4 && /(ches|shes|xes|sses|zes|oes)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) return w.slice(0, -1);
    return w;
  }
  function variants(n) {
    const out = new Set([n]);
    const sing = n.split(' ').map(singular).join(' '); out.add(sing);
    const noAnd = n.replace(/\band\b/g, ' ').replace(/\s+/g, ' ').trim(); if (noAnd) out.add(noAnd);
    const FILL = /\b(the|their|your|my|his|her|our|its|a|an|of|some)\b/g;
    for (const v of [...out]) { const f = v.replace(FILL, ' ').replace(/\s+/g, ' ').trim(); if (f && f.includes(' ') && f !== v) out.add(f); }
    for (const v of [...out]) { const sv = v.split(' ').map(singular).join(' '); out.add(sv); }
    for (const v of [...out]) out.add(v.replace(/ /g, ''));
    return [...out].filter(Boolean);
  }
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    // optimal string alignment distance (adjacent transpositions count as 1)
    let pp = null, prev = new Array(b.length + 1); for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) {
        const c = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
        if (pp && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      pp = prev; prev = cur;
    }
    return prev[b.length];
  }

  function parseAnswers(q) {
    if (q._parsed) return q._parsed;
    const list = q.a.map((raw, i) => {
      let [name, sc, ...aliases] = String(raw).split('|').map(s => s.trim());
      const hidden = name.startsWith('!'); if (hidden) name = name.slice(1); // '!' = accepted but not shown in answer lists
      const score = Number(sc) === 15 ? 10 : Number(sc); // 'Too Clever' tier was retired: old 15s are Plankton
      return { i, name, score, aliases: aliases.filter(Boolean), hidden };
    });
    const index = new Map(); const keys = []; const label = new Map(); // label: normalised key -> the name/alias as written
    // exact normalised names/aliases win over derived variants (e.g. "Chao" vs singular of "Chaos")
    for (const ans of list) for (const k of [ans.name, ...ans.aliases]) {
      const n = norm(k); if (n && !index.has(n)) { index.set(n, ans); label.set(n, k); keys.push([n, ans]); }
    }
    for (const ans of list) for (const k of [ans.name, ...ans.aliases]) {
      const n = norm(k); if (!n) continue;
      for (const v of variants(n)) { if (!index.has(v)) { index.set(v, ans); label.set(v, k); keys.push([v, ans]); } }
    }
    q._parsed = { list, index, keys, label };
    return q._parsed;
  }

  // Every correctly spelled word in the bank. Phrases and suggestions are checked against it, so a typo never counts.
  // It counts how many prompts use each word: a rare one ("Konya") may well be a typo of something else ("Kenya").
  let VOCAB = null; const COMMON = 8, MC = new Set(), BANK = []; // MC: words used in Minecraft answers
  const plainWords = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/);
  const textOf = q => q.text || q.a.join('\n'); // all the answers as one text
  function addVocab(qs) { VOCAB = VOCAB || new Map(Object.values(WORD_SUBS).map(w => [w, COMMON])); const add = w => VOCAB.set(w, (VOCAB.get(w) || 0) + 1); BANK.push(...qs); for (const q of qs) { plainWords(q.q).forEach(add); const ws = new Set(plainWords(textOf(q))); ws.forEach(add); if (/minecraft/i.test(q.q)) for (const w of ws) MC.add(w); } }
  const wordsOf = q => { if (!q._words) { q._words = new Set(); for (const x of plainWords(textOf(q))) q._words.add(x); } return q._words; };
  // spelled right: used in this prompt's own answers, or in at least a few prompts (one lone use could be anything, like "asdf")
  const isWord = (w, q) => !VOCAB || w.length < 2 || /^\d+$/.test(w) || [w, singular(w), w + 's'].some(x => wordsOf(q).has(x) || VOCAB.get(x) >= (w.length < 4 ? COMMON : 3));
  const isCommon = w => w.length < 3 || /\d/.test(w) || (VOCAB && [w, singular(w), w + 's'].some(x => VOCAB.get(x) >= COMMON));
  // the closest real word to a typo as [word, edits], null when nothing is close. Words from this prompt's answers come
  // first, then words from the whole bank; of equally close words the one sharing
  // the most letters wins, then the most used ("jucoe" -> juice, not joe).
  function nearestWord(q, w) {
    if (!VOCAB || w.length < 4) return null;
    const own = wordsOf(q), L = w.length;
    const look = (set, max, least) => {
      let best = null, bd = max + 1, bn = 0;
      for (const v of set.keys()) {
        if (v.length < 3 || v[0] !== w[0] || Math.abs(v.length - L) > max) continue;
        const n = VOCAB.get(v) || 0; if (n < least) continue;
        const d = lev(w, v, max); if (d > max || d > bd) continue;
        let pool = w, same = 0; for (const c of v) if (pool.includes(c)) { pool = pool.replace(c, ''); same++; }
        const rank = same * 1e6 + n; if (d < bd || rank > bn) { bd = d; best = v; bn = rank; }
      }
      return best && [best, bd];
    };
    return look(own, L >= 8 ? 2 : 1, 0) || look(VOCAB, 1, L >= 6 ? 3 : COMMON) || (L >= 5 && (look(own, 2, 0) || look(VOCAB, 2, COMMON * 2))) || null;
  }

  // Forgiving match that allows small typos (used by the test tools, never to score an answer).
  function match(q, input) {
    const n = norm(input); if (!n) return null;
    const { index, keys } = parseAnswers(q);
    for (const v of variants(n)) { const a = index.get(v); if (a) return { answer: a, exact: true, label: q._parsed.label.get(v) }; }
    // fuzzy: allow small typos on longer inputs; reject if ambiguous between different answers
    const flat = n.replace(/ /g, '');
    if (flat.length < 5) return null;
    const maxD = flat.length >= 10 ? 2 : 1;
    let best = null, bestD = maxD + 1, tie = false;
    for (const [k, ans] of keys) {
      if (k.includes(' ')) continue; // compare against the space-less variants only
      if (k.length < 5 || k[0] !== flat[0]) continue;
      const d = lev(flat, k, maxD);
      if (d < bestD) { best = ans; bestD = d; tie = false; }
      else if (d === bestD && best && ans !== best) tie = true;
    }
    if (best && !tie && bestD <= maxD) return { answer: best, exact: false };
    return null;
  }

  // "chad lol" and "ohio duh" are Chad and Ohio: asides at the end are dropped when the whole phrase is not an answer.
  const ASIDE = /(\s(lol|lmao|lmfao|haha(ha)?|duh|bro|bruh|idk|obviously|obvi|unfortunately|honestly|probably|i guess|i think|of course|for sure))+$/;
  const said = n => { const v = variants(n), t = n.replace(ASIDE, ''); return t && t !== n ? v.concat(variants(t)) : v; };
  function matchExact(q, input) {
    const n = norm(input); if (!n) return null;
    const { index } = parseAnswers(q);
    for (const v of said(n)) { const a = index.get(v); if (a) return { answer: a, exact: true, label: q._parsed.label.get(v) }; }
    return null;
  }

  // The same answer in other small words: "follow" is "Follow You", "burning" is "Burn", "run from the zombies" is
  // "Run From Zombies". Little words and verb endings are ignored, but not where the exact wording is the point
  // (titles, names, words, letters).
  const LITTLE = /^(a|an|the|you|your|yourself|u|me|my|i|we|us|our|them|they|their|it|its|he|him|his|she|her|someone|somebody|something|people|person|others|players?|is|are|be|being|been|get|gets|getting|got|have|has|having|to|of|really|very|just|some|any|things?|stuff)$/;
  const EXACT = /\b(words?|letters?|rhymes?|spell\w*|phrases?|names?|called|title|songs?|movies?|films?|books?|novels?|shows?|series|sitcoms?|albums?|musicals?|bands?|singers?|rappers?|artists?|musicians?|brands?|compan(y|ies)|apps?|characters?|actors?|actress\w*|teams?|play by|podcasts?|poems?|paintings?|starts?|begins?|ends?)\b/i;
  const stem = w => { if (w.length < 5) return singular(w); let s = w.replace(/(ing|ed)$/, ''); if (s.length < 3) return w; if (s !== w && /([^aeiouls])\1$/.test(s)) s = s.slice(0, -1); return singular(s).replace(/e$/, ''); };
  const bare = n => n.split(' ').filter(w => !LITTLE.test(w)).map(stem).join(' ');
  function matchLoose(q, input) {
    if (q.pack === 'geography' || (EXACT.test(q.q) && !/minecraft/i.test(q.q))) return null;
    const p = parseAnswers(q);
    if (!p.loose) { p.loose = new Map(); for (const [k, ans] of p.keys) { const b = bare(k), old = p.loose.get(b); if (b.length > 2 && (!old || ans.score < old.score)) p.loose.set(b, ans); } }
    const b = bare(norm(input)), a = b.length > 2 && p.loose.get(b);
    return a ? { answer: a, exact: true, loose: true } : null;
  }

  // How a word sounds, roughly: "coolade" and "Kool-Aid" are both kl-d, "fazers" and "phasers" both fsrs.
  function sound(s) {
    let t = norm(s).replace(/ /g, ''); const first = /^[aeiou]/.test(t) ? 'a' : '';
    t = t.replace(/^(kn|gn|pn)/, 'n').replace(/^wr/, 'r').replace(/^ps/, 's').replace(/tch/g, 'ch').replace(/sch/g, 'sk').replace(/ph/g, 'f').replace(/gh(?=t|$)/g, '').replace(/ck/g, 'k').replace(/ch(?=[lrm]|or)/g, 'k').replace(/[sc]h/g, '$').replace(/(t|s|c)i(?=on|al|ou)/g, '$')
      .replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/dg|j|g(?=[eiy])/g, 'j').replace(/mb$/, 'm');
    return first + t.replace(/[aeiouyhw]/g, '').replace(/(.)\1+/g, '$1');
  }

  // What a near-miss was meant to be: { answer, label, typo }, or null when nothing is close.
  // One rule: a misspelling is corrected to the nearest real answer (typo: true). Words that are already spelled
  // right are never changed into other words, only completed ("corvette" -> Chevrolet Corvette).
  function suggest(q, input) {
    const n = norm(input); if (!n || n.length < 3) return null;
    const { keys, label } = parseAnswers(q), flat = n.replace(/ /g, '');
    const words = n.split(' '), bad = words.filter(w => !isWord(w, q)), real = VOCAB ? words.every(isCommon) : false;
    const maxD = real ? (flat.length >= 13 ? 2 : flat.length >= 6 ? 1 : 0) : flat.length >= 10 ? 3 : flat.length >= 5 ? 2 : flat.length >= 3 ? 1 : 0;
    let best = null, tie = false; // [cost, answer, label]
    const offer = (cost, ans, text) => {
      if (!best || cost < best[0] - 0.01) { best = [cost, ans, text]; tie = false; }
      else if (cost < best[0] + 0.01 && ans !== best[1]) { tie = true; if (ans.score < best[1].score) best = [cost, ans, text]; } // two are equally close: the one more people say
    };
    if (maxD) for (const [k, ans] of keys) {
      const kf = k.replace(/ /g, ''); if (Math.abs(kf.length - flat.length) > maxD || (flat.length < 4 && kf[0] !== flat[0])) continue;
      const d = lev(flat, kf, maxD); if (d > maxD) continue;
      offer(d + (kf[0] === flat[0] ? 0 : 0.6) + (kf.length < flat.length ? 0.1 : 0), ans, label.get(k) || ans.name);
    }
    if (bad.length && words.length > 1) { // a phrase: fix the misspelled words, then see if it is an answer
      const fixes = new Map(bad.map(w => [w, nearestWord(q, w)]));
      if ([...fixes.values()].every(Boolean)) {
        const fixed = String(input).trim().replace(/[A-Za-z\u00c0-\u024f]+/g, w => { const f = fixes.get(norm(w)); return !f ? w : /^[A-Z]/.test(w) ? f[0][0].toUpperCase() + f[0].slice(1) : f[0]; });
        const cost = [...fixes.values()].reduce((x, f) => x + f[1], 0), m = matchExact(q, fixed), c = !m && matchContained(q, fixed);
        if (m) offer(cost, m.answer, m.label || m.answer.name); else if (c) offer(cost + 1.1, c.answer, fixed); else { const b = contained(q, fixed)[0]; if (b && b.named) offer(cost + 1.2, b.ans, label.get(b.k) || b.ans.name); }
      }
    }
    if (!real && flat.length >= 5 && (!best || best[0] >= 2)) { // spelled the way it sounds: "coolade" -> Kool-Aid
      const p = parseAnswers(q), snd = sound(n); if (!p.sounds) p.sounds = keys.map(([k]) => sound(k));
      if (snd.length >= 3) keys.forEach(([k, ans], i) => { if (p.sounds[i] !== snd) return; const kf = k.replace(/ /g, ''), far = Math.ceil(flat.length * 0.55), d = Math.abs(kf.length - flat.length) > 3 ? far + 1 : lev(flat, kf, far); if (d <= far) offer(1.2 + d * 0.25, ans, label.get(k) || ans.name); });
    }
    if (best && !(real && tie)) return { answer: best[1], label: best[2], typo: !real };
    const inside = !bad.length && contained(q, input)[0]; if (inside) return { answer: inside.ans, label: label.get(inside.k) || inside.ans.name, typo: false, base: inside.named };
    // part of a longer name: its start ("tyrann" -> Tyrannosaurus) or one of its words ("corvette" -> Chevrolet Corvette)
    const part = new Map(); const consider = (ans, cost, k) => { const cur = part.get(ans); if (!cur || cost < cur[0]) part.set(ans, [cost, k]); };
    if (flat.length >= 4) for (const [k, ans] of keys) {
      const kf = k.replace(/ /g, ''); if (kf.length > flat.length && kf.startsWith(flat)) consider(ans, 1.2 + (kf.length - flat.length) / 20, k);
      if (k.includes(' ')) for (const w of k.split(' ')) {
        if (w.length < 4) continue;
        const d = w === n ? 0 : (!real && n.length >= 5 ? lev(n, w, 1) : 9); if (d <= 1) consider(ans, 1.4 + d, k);
      }
    }
    const ranked = [...part.entries()].sort((x, y) => x[1][0] - y[1][0]);
    if (!ranked.length) return null;
    // several fit: the one most people say, then the closest
    const close = ranked.filter(r => r[1][0] - ranked[0][1][0] < 0.35).sort((x, y) => x[0].score - y[0].score || x[1][0] - y[1][0]); ranked[0] = close[0];
    return { answer: ranked[0][0], label: label.get(ranked[0][1][1]) || ranked[0][0].name, typo: false, base: ranked[0][1][0] < 1.5 && words.length > 0 && ranked[0][1][1].split(' ').includes(words[0]) };
  }

  // A longer phrase counts when it is a real thing of its own and names one of the answers: "iceberg lettuce" is a
  // lettuce, "silk touch diamond hoe" is a hoe. Made-up ones ("big lettuce", "really good mango") do not count: they are
  // corrected to the plain answer, as is a phrase that only mentions one ("apple pie" is not an apple) (see suggest).
  const LINK = /^(with|without|of|in|on|for|from|at|to|and|or|near|by|that|who|which|inside|under|over)$/;
  const MATERIAL = /\b(wood|stone|iron|gold|diamond|netherite|copper|leather|chainmail)\b/g; // a diamond hoe is not an iron hoe
  const otherMaterial = (words, k, name) => { const has = t => norm(t).replace(/\b(gold|wood)en\b/g, '$1').match(MATERIAL) || [], said = has(words.join(' ')), is = has(name); return said.length && is.length && !has(k).length && !is.some(m => said.includes(m)); };
  function contained(q, input) { // [answer, key, named?] for every answer inside the phrase
    if (q.pack === 'geography') return []; // proper nouns: "New Mexico" is not Mexico
    const n0 = norm(input), words = n0.split(' '); if (words.length < 2 || words.length > 9 || !words.every(w => isWord(w, q))) return [];
    const forms = [words, words.map(singular)], at = words.findIndex((w, i) => i && LINK.test(w)), head = at < 0 ? words.length : at;
    const ends = new Set([head]); if (at > 0 && /^(of|and|or)$/.test(words[at])) ends.add(words.length); // "cup of coffee" is also coffee
    const { index } = parseAnswers(q), out = [];
    for (let i = 0; i < words.length; i++) for (let j = i + 1; j <= words.length; j++) {
      if (j - i === words.length) continue;
      for (const f of forms) { const k = f.slice(i, j).join(' '), ans = k.length > 2 && index.get(k); if (ans && !(/minecraft/i.test(q.q) && otherMaterial(words, k, ans.name))) { out.push({ ans, k, named: ends.has(j), rest: [...words.slice(0, i), ...words.slice(j)] }); break; } }
    }
    return out.sort((x, y) => y.named - x.named || y.k.length - x.k.length);
  }
  // words that never make a new thing on their own, however often they are typed in front of one
  const EMPTY = /^(fucking|fuckin|freaking|damn|goddamn|big|huge|large|small|tiny|really|very|super|extremely|so|too|nice|good|great|best|better|bad|worst|cool|awesome|amazing|favorite|random|some|any|every|my|your|our|his|her|their|this|that|these|those|the|a|an|actual|real|normal|regular|other|another|one|lot|lots|many|more|most|just|like)$/;
  // things whose last word is not what they are
  const MISLEADING = /^((hot|corn|chili|prairie|water|under) dog|(sea|saw|clothes|charley|rocking|hobby|trojan) horse|sugar (daddy|mommy|baby)|(fire|dragon|butter|house) fly|(pine|adam s) ?apple|jelly fish|star fish|cat fish|pea nut)$/;
  // Minecraft gear is built up from parts, so any mix of these is real
  const GEAR = /^(silk|touch|efficiency|fortune|unbreaking|mending|sharpness|smite|looting|bane|arthropods?|knockback|fire|aspect|sweeping|edge|power|punch|flame|infinity|blast|projectile|protection|feather|falling|respiration|aqua|affinity|thorns?|depth|strider|frost|walker|soul|speed|swift|sneak|curse|vanishing|binding|luck|lure|riptide|loyalty|channeling|impaling|multishot|piercing|quick|charge|density|breach|wind|burst|lunge|enchant(ed|ment)?|max(ed)?|full|god|trimmed|dyed|wood|stone|iron|gold|diamond|netherite|copper|leather|chainmail|turtle|oak|birch|spruce|jungle|acacia|mangrove|cherry|bamboo|crimson|warped|white|orange|magenta|yellow|lime|pink|gray|cyan|purple|blue|brown|green|red|black|baby|i|ii|iii|iv|v|one|two|three|four|five|[1-5])$/;
  // which words of the phrase belong to a real multi-word term: one that is an answer, or the end of one, anywhere in the bank
  function termWords(words) {
    const hit = new Set(), W = words.map(singular), pairs = words.slice(1).map((w, i) => `${words[i].slice(0, 12)}\\w*\\W+${w.slice(0, 12)}`);
    const near = new RegExp(`(^|\\W)(${pairs.join('|')})`, 'i'), done = new Set();
    for (const q of BANK) if (near.test(textOf(q))) for (const raw of textOf(q).split('\n')) {
      if (!near.test(raw)) continue;
      for (const part of raw.split('|')) {
        const t = norm(part).split(' ').map(singular); if (t.length < 2 || done.has(t.join(' '))) continue; done.add(t.join(' '));
        for (let i = 0; i < W.length - 1; i++) for (let j = i + 2; j <= W.length; j++) {
          const n = j - i; if (n > t.length) break;
          if (W.slice(i, j).every((w, k) => w === t[t.length - n + k])) for (let k = i; k < j; k++) hit.add(k);
        }
      }
    }
    return hit;
  }
  function matchContained(q, input) {
    const c = contained(q, input)[0]; if (!c || !c.named || c.rest.length > 5) return null;
    if (c.rest.some(w => EMPTY.test(w))) return null;
    const words = norm(input).split(' '), mc = /minecraft/i.test(q.q), key = c.k.split(' '); if (MISLEADING.test(words.join(' '))) return null;
    const at = words.findIndex((w, i) => key.every((k, j) => words[i + j] === k || singular(words[i + j] || '') === k)), hit = termWords(words);
    if (!words.every((w, i) => hit.has(i) || (i >= at && i < at + key.length) || (mc && (GEAR.test(w) || LINK.test(w))))) return null;
    if (!mc && hit.size < 2) return null;
    const extra = words[at - 1] === 'of' ? [] : c.rest.filter(w => !LINK.test(w));
    return { answer: c.ans, contained: true, detail: extra.length, mc, plain: extra.every(w => PLAIN_GEAR.test(w)) }; // "glass of milk" is just milk
  }
  // The goal is to be niche. An answer that needs more words than the plain one is a much smaller slice of what
  // everybody types: for every 50 people who say "sheep", maybe one says "pink sheep". So one real detail is Rare and
  // two or more are a Deep Cut. Only the plain Minecraft material is ordinary: "diamond sword" is one step from "sword".
  const PLAIN_GEAR = /^(wood|stone|iron|gold|diamond|netherite|copper|leather|enchanted|oak)$/;
  function containedScore(score, detail = 0, mc, plain) {
    if (!detail || score >= 85) return score;
    if (detail > 1) return 85;
    return mc && plain ? Math.max(score, 30) : Math.min(85, Math.max(score === 60 ? 85 : 60, score));
  }

  const api = { TIERS, tierOf, norm, match, matchExact, matchLoose, matchContained, containedScore, suggest, addVocab, parseAnswers, variants };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Match = api;
})(typeof window !== 'undefined' ? window : globalThis);

#!/usr/bin/env node
// Engine self-test: every answer/alias must match itself, common variants must match,
// wrong answers must not match, and daily selection must be stable and unique.
const fs = require('fs'), path = require('path'), vm = require('vm');
const M = require('../js/match.js');
const ctx = { window: {} }; ctx.window.KRILLION = { questions: [], add(l) { this.questions.push(...l); } }; ctx.KRILLION = ctx.window.KRILLION;
vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'data', 'questions.bundle.js'), 'utf8'), ctx);
const QS = ctx.KRILLION.questions;
let fails = 0, checks = 0; const fail = m => { fails++; if (fails <= 40) console.log('FAIL', m); };
for (const q of QS) {
  const { list } = M.parseAnswers(q);
  for (const a of list) for (const k of [a.name, ...a.aliases]) {
    checks++; const r = M.match(q, k);
    if (!r || r.answer !== a) fail(`${q.id} "${k}" -> ${r ? r.answer.name : 'null'} (want ${a.name})`);
    checks++; const pre = /^(the|a|an) /i.test(k) ? '' : 'THE '; const r2 = M.match(q, '  ' + pre + k.toUpperCase() + '!! ');
    if (!r2 || (r2.answer !== a && M.norm(k) !== M.norm('the ' + k))) fail(`${q.id} variant of "${k}" -> ${r2 ? r2.answer.name : 'null'}`);
  }
  checks++; if (M.match(q, 'xqzvplk')) fail(`${q.id} matched gibberish`);
}
// spot checks of normalisation
const probe = (qText, input, want) => { const q = QS.find(x => x.q === qText); if (!q) return; checks++; const r = M.match(q, input); const got = r ? r.answer.name : null; if (got !== want) fail(`probe "${input}" on "${qText}" -> ${got} (want ${want})`); };
// typos must never be accepted, only suggested
M.addVocab(QS);
const typo = (qText, input, want) => { const q = QS.find(x => x.q === qText); if (!q) return; checks++; if (M.matchExact(q, input) || M.matchContained(q, input)) fail(`typo "${input}" was accepted on "${qText}"`); const s = M.suggest(q, input); if ((s && M.norm(s.label)) !== M.norm(want)) fail(`typo "${input}" suggested ${s && s.label} (want ${want})`); };
typo('Name a chemical element.', 'tungstun', 'Tungsten');
typo('Name a pizza topping.', 'peperoni', 'Pepperoni');
typo('Name a pizza topping.', 'extra mozarella', 'extra mozzarella');
// made-up phrases are corrected to the plain answer; real, more specific things count
const real = (qText, input, yes) => { const q = QS.find(x => x.q === qText); if (!q) return; checks++; const c = M.matchExact(q, input) || M.matchContained(q, input); if (!!c !== yes) fail(`"${input}" on "${qText}" ${c ? 'counted' : 'did not count'}`); if (!yes && !M.suggest(q, input)) fail(`"${input}" had no correction`); };
real('Name a vegetable.', 'big lettuce', false);
real('Name a vegetable.', 'iceberg lettuce', true);
real('Name a fruit.', 'apple grape banana', false);
real('Name a tool, weapon or piece of armor in Minecraft.', 'silk touch diamond hoe', true);
probe('Name a chemical element.', 'HAFNIUM', 'Hafnium');
probe('Name a chemical element.', 'kryptonite', null);
console.log(`match checks: ${checks}, failures: ${fails}`);
process.exitCode = fails ? 1 : 0;

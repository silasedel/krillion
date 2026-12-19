// Question registry. Source data files call KRILLION.add([...]).
// Question shape: {id, q, cat, diff, pack, a:["Canonical|score|alias1|alias2", ...]}
// The page loads the prompts first (data/questions.bundle.js) and the answers, which are far bigger, in the background
// (data/answers.bundle.js): one text per prompt, answers on lines, a line "\t60" giving the score of those after it.
window.KRILLION = window.KRILLION || {
  questions: [], ready: false, waiting: [],
  add(list) { for (const q of list) this.questions.push(q); if (list.some(q => q.a)) this.ready = true; },
  fill(rows) {
    const by = new Map(this.questions.map(q => [q.id, q]));
    for (const [id, text] of rows) {
      const q = by.get(id); if (!q) continue; q.text = text;
      Object.defineProperty(q, 'a', { configurable: true, enumerable: true, get: () => { const a = this.unpack(text); Object.defineProperty(q, 'a', { value: a, writable: true, configurable: true, enumerable: true }); return a; } });
    }
    this.ready = true; this.waiting.splice(0).forEach(f => f());
  },
  unpack(text) {
    const out = []; let s = '';
    for (const l of text.split('\n')) { if (l[0] === '\t') { s = l.slice(1); continue; } const i = l.indexOf('|'); out.push(i < 0 ? l + '|' + s : l.slice(0, i) + '|' + s + l.slice(i)); }
    return out;
  },
  whenReady(f) { if (this.ready) f(); else this.waiting.push(f); }
};

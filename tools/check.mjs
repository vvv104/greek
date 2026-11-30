// Проверка данных и логики. Запуск:  node tools/check.mjs [сколько примеров на тему показать]
import fs from "node:fs";
import assert from "node:assert/strict";
import * as core from "../docs/js/core.js";
import * as g from "../docs/js/grammar.js";

const files = Object.fromEntries(core.DATA_FILES.map(n => [n, fs.readFileSync(new URL(`../docs/data/${n}.txt`, import.meta.url), "utf8")]));
const lib = new core.Library(files);
const errors = new Set();
let seed = 7;
const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const ACC = g.ACCENTED + "ΆΈΉΊΌΎΏ";
const noAccent = w => /^(για|γεια|γιος?|πιο|μια|ποι(α|ο|ος|ον))$/i.test(w); // один слог
const accents = w => [...w].filter(ch => ACC.includes(ch)).length;

// 1. Буквы и ударения
for (const name of ["words", "tables", "master", "proverbs", "sentences"]) {
  console.log(`${name}: ${lib[name].length}`);
  for (const c of lib[name]) {
    if (!c.gr || !c.ru) errors.add(`${name}: пусто «${c.gr}» | «${c.ru}»`);
    if (/[A-Za-z]|\p{Script=Cyrillic}/u.test(c.gr)) errors.add(`${name}: негреческая буква в «${c.gr}»`);
    if (/[A-Za-z]|\p{Script=Greek}/u.test(c.ru)) errors.add(`${name}: нерусская буква в «${c.ru}»`);
    if (name === "proverbs") continue;
    for (const w of c.gr.match(/\p{L}+/gu) || [])
      if (g.syllables(w).length >= 2 && !accents(w) && !noAccent(w)) errors.add(`${name}: нет ударения «${w}» в «${c.gr}»`);
  }
}
console.log("уроки:", lib.lessons[0], "…", lib.lessons.at(-1));
for (const c of [...lib.words, ...lib.tables]) if (c.hint) console.log(`  подсказка: ${c.ru} [${c.hint}] → ${c.gr}`);

// 2. Генератор: каждая тема на каждом уроке
const last = lib.lessons.at(-1), show = +process.argv[2] || 0;
for (let lesson = lib.lessons[0]; lesson <= last + 1; lesson++) {
  const m = new g.Maker(files, lesson, rng);
  for (const t of g.topicsFor(lesson, true)) for (let i = 0; i < 60; i++) {
    let c;
    try { c = m.make(t); } catch (e) { errors.add(`тема ${t}, урок ${lesson}: ${e.message}`); break; }
    if (/null|undefined|[~_@=]|[A-Za-z]|- |NaN/.test(c.gr + c.ru) || /\p{Script=Cyrillic}/u.test(c.gr) || /\p{Script=Greek}/u.test(c.ru))
      errors.add(`тема ${t}, урок ${lesson}: ${c.ru} → ${c.gr}`);
    for (const w of c.gr.match(/\p{L}+/gu)) {
      const a = accents(w);
      if ((g.syllables(w).length >= 2 && !a && !noAccent(w)) || a > 2) errors.add(`ударение «${w}»: ${c.gr}`);
    }
  }
}
if (show) {
  const m = new g.Maker(files, last, rng);
  for (const [k, t] of Object.entries(g.TOPICS)) {
    console.log(`[${t.lesson}] ${t.title}`);
    for (let i = 0; i < show; i++) { const c = m.make(k); console.log(`   ${c.ru} → ${c.gr}`); }
  }
}

// 3. Логика
const memory = () => { const d = new Map(); return { d, getItem: k => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)) }; };
const st = memory(), p = new core.Progress(st);
const cards = core.select(lib.words, 9, true);
const s = new core.Session(core.buildSession(cards, p, 20, rng), p, "тест");
assert.equal(s.total, 20);
assert(s.queue.every(c => c.lessons[0] === 1), "новые слова идут по порядку уроков");
const first = s.current;
s.answer(false, false); assert.deepEqual([s.log.ok, s.log.bad, s.log.unknown], [0, 1, 1]);
s.answer(true, false); assert.deepEqual([s.log.ok, s.log.bad, s.log.unknown], [0, 2, 1]);
while (s.current) s.answer(true, true);
assert.equal(core.percent(s.log.ok, s.log.bad), 90);
assert.equal(p.get(first.id).level, 0, "повтор внутри захода не меняет уровень");
assert.equal(p.get(first.id).ok, 0);
const p2 = new core.Progress(st);
assert.deepEqual(p2.items, p.items); assert.deepEqual(p2.sessions, p.sessions);
let hits = 0;
for (let i = 0; i < 50; i++) {
  const n = core.buildSession(cards, p2, 20, rng);
  assert.equal(new Set(n).size, 20);
  assert.equal(n.filter(c => !p2.seen(c.id)).length, 14, "новых слов больше всего");
  hits += n.includes(first);
}
assert.equal(hits, 50, "незапомненное слово есть в каждом заходе");
// один урок заново: новые и незапомненные — всегда, выученное на шаг — немного
{
  const q = new core.Progress(memory()), L = core.select(lib.words, 2, false);
  L.forEach((c, i) => q.record(c.id, i >= 3, 1000 + i));
  let n = core.buildSession(L, q, 20, rng, 5000);
  assert(L.slice(0, 3).every(c => n.includes(c)), "ошибочные в заходе");
  assert.equal(n.length, Math.min(L.length, 3 + 6));
  assert(n.includes(L[3]) && n.includes(L[8]), "давно не спрошенные — раньше");
  assert.equal(core.buildSession(L, q, 1000, rng, 5000).length, L.length, "«все» — весь урок");
  for (let k = 0; k < 3; k++) L.forEach((c, i) => i && q.record(c.id, true, 6000));
  n = core.buildSession(L, q, 20, rng, 7000);
  assert(n.includes(L[0])); assert.equal(n.length, 6, "выученное лишь дополняет короткий заход");
  q.record(L[5].id, false, 8000);
  assert(core.buildSession(L, q, 20, rng, 9000).includes(L[5]), "забытое возвращается");
  for (let k = 0; k < 3; k++) L.forEach(c => q.record(c.id, true, 9000));
  assert.equal(core.buildSession(L, q, 20, rng, 9500).length, Math.min(20, L.length), "всё выучено — повторяем всё");
}
// перенос на другое устройство
const p3 = new core.Progress(memory());
p3.merge(p2.dump()); p3.merge(p2.dump());
assert.deepEqual(p3.items, p2.items); assert.equal(p3.sessions.length, 1);
assert.throws(() => p3.merge('{"x":1}')); assert.throws(() => p3.merge("мусор"));
assert.deepEqual(p3.items, p2.items);
// мастер-класс
assert.equal(p2.unlocked(lib).size, 0);
for (const c of core.select(lib.words, 5, false)) for (let i = 0; i < 3; i++) p2.record(c.id, true);
assert(p2.unlocked(lib).has(5) && !p2.unlocked(lib).has(32), "открывается только свой урок");
for (const c of lib.words) for (let i = 0; i < 3; i++) p2.record(c.id, true);
assert.equal(p2.unlocked(lib).size, lib.lessons.length); p2.items = {}; assert.equal(p2.unlocked(lib).size, lib.lessons.length, "не закрывается после новых конспектов");
// сброс и возврат
{
  const q = new core.Progress(memory()), [a, b] = lib.words;
  q.storage.removeItem = k => q.storage.d.delete(k);
  q.settings.size = 30; q.settings.unlocked = [5]; q.record(a.id, true, 1000); q.sessions.push({ time: 1, title: "", ok: 1, bad: 0, unknown: 0 }); q.save();
  q.reset();
  assert.deepEqual([q.items, q.sessions, q.settings], [{}, [], { size: 30 }]); assert(q.canRestore);
  assert.deepEqual(new core.Progress(q.storage).items, {}, "сброс сохранён");
  q.record(b.id, true, 2000); q.restore();
  assert.equal(q.get(a.id).ok, 1); assert.equal(q.get(b.id).ok, 1); assert.deepEqual(q.settings.unlocked, [5]);
  assert.equal(q.sessions.length, 1); assert(!q.canRestore);
}
// повреждение записи
st.setItem("greek-progress-v1", "{мусор");
const p4 = new core.Progress(st);
assert(p4.warning && Object.keys(p4.items).length, "восстановление из копии");
p4.save(); assert(Object.keys(new core.Progress(st).items).length);
// орфография
assert.equal(g.withPossessive("το αυτοκίνητο", "μου"), "το αυτοκίνητό μου");
assert.equal(g.withPossessive("το βιβλίο", "μου"), "το βιβλίο μου");
assert.equal(g.withPossessive("το διαβατήριο", "σου"), "το διαβατήριό σου");
assert.equal(g.finalNu("τη~ πόρτα τη~ γιαγιά δε~ ντύνω μη~ διαβάσεις δε~ τη~ ξέρω δε~ άφησα"), "την πόρτα τη γιαγιά δεν ντύνω μη διαβάσεις δεν την ξέρω δεν άφησα");
for (const [l, u] of [...lib.lessons.map(n => [n, false]), [15, true], [32, false], [32, true], [33, false]]) {
  const b = g.buildSentences(lib, files, new core.Progress(memory()), l, u, 20, rng);
  assert(b.length >= 18, `предложений для урока ${l}: ${b.length}`);
}

console.log(errors.size ? "\nОШИБКИ:" : "\nВсё в порядке.");
for (const e of [...errors].sort()) console.log("  ", e);
process.exit(errors.size ? 1 : 0);

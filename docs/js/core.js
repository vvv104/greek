// Данные, прогресс и подбор карточек. Без интерфейса — проверяется через node tools/check.mjs

export const LEARNED = 3;            // столько верных ответов подряд — слово выучено
export const MAX_LEVEL = 6;
export const UNLOCK_PERCENT = 90;    // с этого процента слов урока открываются его мастер-класс и поговорки
const DAY = 86400000;
const REVIEW_DAYS = { 3: 2, 4: 5, 5: 12, 6: 30 }; // через сколько дней выученное пора повторить

export const DATA_FILES = ["words", "master", "proverbs", "sentences", "prayer", "nouns", "verbs", "places"];

export function parse(text, name = "") {
  const out = [];
  let lesson = 0, section = "";
  text.replace(/^﻿/, "").normalize("NFC").split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    if (line.startsWith("==")) { lesson = parseInt(line.replace(/[= ]/g, ""), 10); section = ""; }
    else if (line.startsWith("--")) section = line.replace(/^[- ]+|[- ]+$/g, "");
    else if (line.includes("|")) {
      const k = line.indexOf("|");
      out.push({ lesson, section, left: line.slice(0, k).trim(), right: line.slice(k + 1).trim() });
    } else throw new Error(`${name}.txt, строка ${i + 1}: нет знака «|»: ${line}`);
  });
  return out;
}

// Слово без артикля и пояснений — для сравнения и подсказок
export function headword(gr) {
  return gr.split("–")[0].split(",")[0].split("(")[0].trim()
    .replace(/^(ο\/η|ο|η|το|οι|τα|τον|την|τη) /, "").trim().toLowerCase();
}

// Одинаковый русский текст у разных слов — подсказываем начало греческого
function addHints(cards) {
  const groups = new Map();
  for (const c of cards) {
    const k = c.ru.toLowerCase();
    groups.set(k, [...(groups.get(k) || []), c]);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    for (const c of g) {
      const h = headword(c.gr);
      const others = g.map(x => headword(x.gr)).filter(x => x !== h);
      let n = 1;
      while (n < h.length && others.some(o => o.startsWith(h.slice(0, n)))) n++;
      c.hint = `начинается на «${h.slice(0, n)}…»`;
    }
  }
}

const card = (id, gr, ru, lesson, kind, topic = "") => ({ id, gr, ru, lessons: [lesson], kind, hint: "", topic });

export class Library {
  constructor(files) {
    const words = new Map();
    for (const { lesson, section, left: gr, right: ru } of parse(files.words, "words")) {
      const id = "w:" + gr, kind = section === "таблицы" ? "t" : "w", found = words.get(id);
      if (found) {
        if (!found.lessons.includes(lesson)) found.lessons.push(lesson);
        if (kind === "w") found.kind = "w"; // есть и в словарике — значит программное
      } else words.set(id, { ...card(id, gr, ru, lesson, kind), text: !!section && section !== "таблицы" });
    }
    const all = [...words.values()];
    addHints(all);
    this.words = all.filter(c => c.kind === "w");
    this.tables = all.filter(c => c.kind === "t");

    const known = new Set(all.map(c => headword(c.gr)));
    this.master = [];
    const seen = new Set();
    for (const { lesson, left: gr, right: ru } of parse(files.master, "master")) {
      if (known.has(headword(gr)) || seen.has(gr)) continue;
      seen.add(gr);
      this.master.push(card("m:" + gr, gr, ru, lesson, "m"));
    }
    addHints(this.master);
    this.proverbs = parse(files.proverbs, "proverbs").map(r => card("p:" + r.left, r.left, r.right, r.lesson, "p"));
    this.sentences = parse(files.sentences, "sentences")
      .map(r => card("s:" + r.right, r.right, r.left, r.lesson, "s", "Готовая фраза"));
    this.prayer = parse(files.prayer, "prayer").map(r => ({ gr: r.left, ru: r.right }));
    this.lessons = [...new Set([...all.flatMap(c => c.lessons), ...this.sentences.map(c => c.lessons[0])])]
      .sort((a, b) => a - b);
  }
}

export const select = (cards, lesson, upto) =>
  cards.filter(c => c.lessons.some(n => (upto ? n <= lesson : n === lesson)));

export const percent = (ok, bad) => (ok + bad ? Math.round((100 * ok) / (ok + bad)) : 0);

const KEY = "greek-progress-v1";
const EMPTY = { ok: 0, bad: 0, level: 0, last: 0 };

export class Progress {
  constructor(storage) {
    this.storage = storage;
    this.items = {}; this.sessions = []; this.settings = {}; this.warning = "";
    for (const key of [KEY, KEY + "-bak"]) {
      const raw = storage.getItem(key);
      if (!raw) continue;
      try {
        this.load(JSON.parse(raw));
        if (key !== KEY) this.warning = "Запись о прогрессе была повреждена, загружена резервная копия.";
        return;
      } catch {
        storage.setItem(`${KEY}-broken-${Date.now()}`, raw); // ничего не теряем
        this.warning = "Запись о прогрессе повреждена и отложена в сторону, начата новая.";
      }
    }
  }

  load(d) {
    const isObj = x => x && typeof x === "object" && !Array.isArray(x);
    if (!isObj(d) || !isObj(d.items) || !Array.isArray(d.sessions)) throw new Error("Это не файл прогресса");
    this.items = d.items; this.sessions = d.sessions; this.settings = isObj(d.settings) ? d.settings : {};
  }

  dump() { return JSON.stringify({ items: this.items, sessions: this.sessions, settings: this.settings }); }

  save() {
    const old = this.storage.getItem(KEY);
    if (old && !this.warning) this.storage.setItem(KEY + "-bak", old);
    this.storage.setItem(KEY, this.dump());
    this.warning = "";
  }

  // Объединить с прогрессом другого устройства: по каждому слову берём более свежую запись
  merge(text) {
    const other = new Progress({ getItem: () => null, setItem() {} });
    other.load(JSON.parse(text));
    for (const [id, it] of Object.entries(other.items)) {
      if (![it?.ok, it?.bad, it?.level, it?.last].every(Number.isFinite)) continue;
      if (it.last > this.get(id).last)
        this.items[id] = { ...it, level: Math.max(0, Math.min(MAX_LEVEL, Math.floor(it.level))) };
    }
    const have = new Set(this.sessions.map(s => s.time));
    this.sessions.push(...other.sessions.filter(s => Number.isFinite(s?.time) && !have.has(s.time)));
    this.sessions.sort((a, b) => a.time - b.time);
    if (Array.isArray(other.settings.unlocked))
      this.settings.unlocked = [...new Set([...(this.settings.unlocked || []), ...other.settings.unlocked.filter(Number.isInteger)])].sort((x, y) => x - y);
    this.save();
  }

  // Начать заново: настройки остаются, прежний прогресс откладывается, чтобы его можно было вернуть
  reset() {
    this.storage.setItem(KEY + "-old", this.dump());
    const { unlocked, ...settings } = this.settings;
    this.items = {}; this.sessions = []; this.settings = settings;
    this.save();
  }
  get canRestore() { return !!this.storage.getItem(KEY + "-old"); }
  restore() { // сделанное после сброса не теряется
    this.merge(this.storage.getItem(KEY + "-old"));
    this.storage.removeItem(KEY + "-old");
  }

  get(id) { return this.items[id] || EMPTY; }
  seen(id) { const it = this.get(id); return it.ok + it.bad > 0; }
  learned(id) { return this.get(id).level >= LEARNED; }

  record(id, correct, now = Date.now()) {
    const it = (this.items[id] ||= { ...EMPTY });
    it[correct ? "ok" : "bad"]++;
    it.level = correct ? Math.min(MAX_LEVEL, it.level + 1) : Math.max(0, Math.min(it.level, LEARNED) - 2);
    it.miss = !correct; // последний ответ неверный
    it.last = now;
  }

  summary(cards) {
    const s = { total: cards.length, learned: 0, seen: 0, ok: 0, bad: 0, steps: 0 }; // steps — пройденные шаги к «выучено»
    for (const c of cards) {
      const it = this.get(c.id);
      s.steps += Math.min(it.level, LEARNED); s.learned += it.level >= LEARNED; s.seen += it.ok + it.bad > 0; s.ok += it.ok; s.bad += it.bad;
    }
    return s;
  }

  // Уроки, где выучено 90% слов: их мастер-класс и поговорки открыты. Открытое уже не закрывается
  unlocked(lib) {
    const open = new Set(this.settings.unlocked || []), before = open.size;
    for (const n of lib.lessons) {
      const s = this.summary(select(lib.words, n, false));
      if (s.total && s.learned * 100 >= s.total * UNLOCK_PERCENT) open.add(n);
    }
    if (open.size > before) { this.settings.unlocked = [...open].sort((x, y) => x - y); this.save(); }
    return open;
  }
}

// Чем больше, тем хуже знаем
export function weakness(it) {
  const n = it.ok + it.bad;
  return LEARNED - Math.min(it.level, LEARNED) + (n ? (3 * it.bad) / n : 0);
}

export function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const weightedOrder = (cards, weight, rng) => cards
  .map(c => [rng() ** (1 / Math.max(weight(c), 1e-6)), c]).sort((a, b) => b[0] - a[0]).map(p => p[1]);

// Не запомнилось: последний ответ неверный или ошибок много
const isHard = it => it.level < LEARNED && (it.level === 0 || it.miss || 3 * it.bad >= it.ok + it.bad);

// Заход — прежде всего новые и незапомненные слова. Слова, на которые уже отвечали верно, — только закрепление:
// не больше 30% захода (или столько же, сколько новых и трудных), даже если заход выйдет короче заданного.
export function buildSession(cards, progress, size, rng = Math.random, now = Date.now()) {
  let hard = [], fresh = [], growing = [], due = [], rest = [];
  for (const c of cards) {
    const it = progress.get(c.id);
    if (!progress.seen(c.id)) fresh.push(c);
    else if (isHard(it)) hard.push(c);
    else if (it.level < LEARNED) growing.push(c);
    else if (now - it.last > REVIEW_DAYS[it.level] * DAY) due.push(c);
    else rest.push(c);
  }
  const weak = c => weakness(progress.get(c.id)), last = c => progress.get(c.id).last;
  hard = weightedOrder(hard, weak, rng);
  growing = shuffle(growing, rng).sort((x, y) => last(x) - last(y)); // кого давно не спрашивали — раньше
  due.sort((x, y) => last(x) - last(y));
  rest = weightedOrder(rest, c => 0.2 + weak(c), rng);
  fresh = shuffle(fresh, rng).sort((x, y) => x.lessons[0] - y.lessons[0] || !!x.text - !!y.text); // в уроке сначала словарик

  const all = size >= 1000; // «все» — без ограничений
  const known = [...growing, ...due], share = f => Math.round(size * f);
  const take = [...hard.slice(0, share(0.4)), ...known.slice(0, share(0.2))];
  const add = (pool, n) => { // n — до скольких карточек можно дополнить заход
    const chosen = new Set(take);
    take.push(...pool.filter(c => !chosen.has(c)).slice(0, Math.max(0, Math.min(n, size) - take.length)));
  };
  add(fresh, size);
  add(hard, size);
  const goal = hard.length + fresh.length; // новых и трудных (все они уже взяты, если заход не заполнен)
  const limit = all || !goal ? size : goal + Math.max(share(0.3), goal);
  add(growing, limit);
  add(due, limit);
  // выученное и недавно спрошенное — когда учить больше нечего или заход вышел совсем коротким
  add(rest, all || !take.length ? size : share(0.3));
  return shuffle(take, rng);
}

// Один заход. Ошибочная карточка возвращается позже, но в статистику идёт только первый ответ
export class Session {
  constructor(cards, progress, title, now = Date.now()) {
    this.queue = [...cards]; this.total = cards.length; this.progress = progress;
    this.mistakes = []; this.answered = new Set();
    this.log = { time: now, title, ok: 0, bad: 0, unknown: 0 };
  }
  get current() { return this.queue[0] || null; }
  get isRepeat() { return this.answered.has(this.queue[0]); }
  get done() { return this.answered.size; }

  // named — «да, знаю»; correct — после показа подтвердил, что назвал верно
  answer(named, correct) {
    const c = this.queue.shift(), good = named && correct;
    if (!this.answered.has(c)) {
      if (!this.answered.size) this.progress.sessions.push(this.log);
      this.answered.add(c);
      this.progress.record(c.id, good);
      if (good) this.log.ok++;
      else { this.log.bad++; this.log.unknown += named ? 0 : 1; this.mistakes.push(c); }
      this.progress.save();
    }
    if (!good) this.queue.splice(Math.min(this.queue.length, 4), 0, c);
    return good;
  }
}

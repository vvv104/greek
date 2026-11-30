import { Library, Progress, Session, DATA_FILES, LEARNED, UNLOCK_PERCENT, buildSession, select, percent, weakness } from "./core.js";
import { buildSentences, TOPICS } from "./grammar.js";

const root = document.getElementById("app");
let files, lib, progress, onKey = null;

// ---------------------------------------------------------------- мелочи
function h(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...children.flat().filter(c => c != null && c !== false));
  return e;
}
function show(...nodes) {
  onKey = null;
  root.replaceChildren(...nodes.flat().filter(Boolean));
  scrollTo(0, 0);
}
// value — готово, partial — ещё в работе (светлая часть полоски)
const meter = (value, total, thin, partial = 0) => {
  const p = x => (total ? (100 * x) / total : 0);
  const bar = h("i"), rest = h("i", { class: "partial" });
  bar.style.width = p(value) + "%";
  rest.style.width = p(partial) + "%";
  return h("div", { class: "meter" + (thin ? " thin" : ""), role: "img", "aria-label": `${Math.floor(p(value + partial))}%` }, bar, rest);
};
// полоска по словам: выученные + доля пути остальных
const wordMeter = (s, thin) => meter(s.learned, s.total, thin, s.steps / LEARNED - s.learned);
const share = (a, b) => (b ? Math.floor((100 * a) / b) : 0);
const button = (label, onclick, cls = "", extra = {}) => h("button", { class: cls, onclick, type: "button", ...extra }, label);
const header = title => h("div", { class: "row between" }, h("h1", {}, title), button("← На главную", home, "link"));
const set = (k, v) => { progress.settings[k] = v; progress.save(); };
const opt = (k, def) => progress.settings[k] ?? def;
const lessonNow = () => (lib.lessons.includes(opt("lesson")) ? opt("lesson") : lib.lessons[0]);
const lessonTitle = (n, upto) => (upto && n > lib.lessons[0] ? `уроки ${lib.lessons[0]}–${n}` : `урок ${n}`);

document.addEventListener("keydown", e => {
  if (!onKey || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
  if (onKey(e.key.toLowerCase())) e.preventDefault();
});

// ---------------------------------------------------------------- главная
function home() {
  const lesson = lessonNow(), upto = opt("upto", false), tables = opt("tables", false), size = opt("size", 20);
  const total = progress.summary(lib.words), unlocked = progress.masterUnlocked(lib);
  const pool = select(tables ? [...lib.words, ...lib.tables] : lib.words, lesson, upto);
  const ps = progress.summary(pool), name = lessonTitle(lesson, upto);
  const lockText = `🔒 откроется при ${UNLOCK_PERCENT}% (сейчас ${share(total.learned, total.total)}%)`;

  const choose = (label, value, key, cur) => button(label, () => { set(key, value); home(); }, "", { "aria-pressed": String(cur === value) });
  const sizes = h("select", { "aria-label": "Сколько карточек", onchange: e => { set("size", +e.target.value); home(); } },
    [10, 20, 30, 50, 1000].map(n => h("option", { value: n, selected: n === size }, n === 1000 ? "все" : n)));

  show(
    h("div", { class: "row between" }, h("h1", {}, "Греческий: слова"), button("Статистика", statistics, "link")),
    progress.warning && h("div", { class: "notice" }, progress.warning),
    h("section", { class: "card" },
      h("div", { class: "row between" }, h("b", {}, `Выучено ${total.learned} из ${total.total}` + (total.seen > total.learned ? `, в работе ${total.seen - total.learned}` : "")),
        h("span", {}, `${share(total.learned, total.total)}%`)),
      wordMeter(total),
      h("p", { class: "muted" }, total.ok + total.bad
        ? `Правильных ответов: ${percent(total.ok, total.bad)}% (${total.ok} верно, ${total.bad} неверно). `
        : "", `Слово считается выученным после ${LEARNED} верных ответов подряд.`)),
    h("section", { class: "card" },
      h("div", { class: "row" },
        h("div", { class: "seg", role: "group", "aria-label": "Какие уроки" },
          choose(`Только урок ${lesson}`, false, "upto", upto), choose(`Все до ${lesson}-го`, true, "upto", upto)),
        h("label", { class: "row" }, "Карточек:", sizes)),
      h("label", { class: "check" }, h("input", { type: "checkbox", checked: tables, onchange: e => { set("tables", e.target.checked); home(); } }),
        "добавить слова из таблиц урока (числа, местоимения, …)"),
      h("div", { class: "actions" },
        h("button", { class: "primary", type: "button", disabled: !pool.length, onclick: () => start(() => buildSession(pool, progress, size), `Слова, ${name}`, { pool, name, lesson: upto ? 0 : lesson }) },
          "Учить слова", h("small", {}, `${name}: выучено ${ps.learned} из ${ps.total}` + (ps.seen > ps.learned ? `, в работе ${ps.seen - ps.learned}` : ""))),
        h("button", { type: "button", onclick: () => start(() => buildSentences(lib, files, progress, lesson, upto, Math.min(size, 50)), `Предложения, ${name}`) },
          "Переводить предложения", h("small", {}, `грамматика и слова: ${name}`)),
        button("Список слов", () => wordList(lesson, upto, pool)))),
    h("section", { class: "card" },
      h("h2", {}, "Урок"),
      h("div", { class: "lessons" }, lib.lessons.map(n => {
        const s = progress.summary(select(lib.words, n, false));
        return h("button", {
          class: "lesson", type: "button", "aria-pressed": String(n === lesson),
          "aria-label": `Урок ${n}, выучено ${s.learned} из ${s.total}, в работе ${s.seen - s.learned}`, onclick: () => { set("lesson", n); home(); },
        }, h("b", {}, String(n)), h("small", {}, `${s.learned}/${s.total}`),
          s.seen > s.learned && h("small", {}, `начато ${s.seen - s.learned}`), wordMeter(s, true));
      }))),
    h("section", { class: "card" },
      h("h2", {}, "Отдельно"),
      h("div", { class: "actions" },
        h("button", { type: "button", disabled: !unlocked, onclick: () => start(() => buildSession(masterPool(), progress, size), "Мастер-класс") },
          "Мастер-класс", h("small", {}, unlocked ? `слова из диалогов: ${progress.summary(lib.master).learned} из ${lib.master.length}` : lockText)),
        h("button", { type: "button", disabled: !unlocked, onclick: () => start(() => buildSession(lib.proverbs, progress, size), "Поговорки") },
          "Поговорки", h("small", {}, unlocked ? `${progress.summary(lib.proverbs).learned} из ${lib.proverbs.length}` : lockText)),
        button("Отче наш", prayer))),
    h("section", { class: "card" },
      h("h2", {}, "Компьютер и телефон"),
      h("p", { class: "muted" }, "Прогресс хранится на этом устройстве. Чтобы перенести его, сохраните файл здесь и загрузите на другом устройстве: записи объединятся."),
      h("div", { class: "row" }, button("Сохранить прогресс в файл", exportProgress), button("Загрузить из файла", importProgress))),
  );
}

// Алфавитные слова вводного занятия (урок 0) — в самый конец мастер-класса
const masterPool = () => lib.master.map(c => (c.lessons[0] ? c : { ...c, lessons: [1000] }));

// ---------------------------------------------------------------- тренировка
// scope — слова урока (уроков), по которым после захода показать общий результат
function start(build, title, scope = null) {
  const cards = build();
  if (!cards.length) return;
  const s = new Session(cards, progress, title);
  s.scope = scope;
  ask(s, () => start(build, title, scope));
}

function frame(s, card, body, question, buttons) {
  const sentence = card.kind === "s" || card.kind === "g" || card.kind === "p";
  return h("div", { class: "study" + (sentence ? " sentence" : "") },
    h("div", { class: "row between" },
      h("span", { class: "muted" }, `${s.log.title}: ${Math.min(s.done + (s.isRepeat ? 0 : 1), s.total)} из ${s.total}`),
      h("span", { class: "muted" }, s.done ? `верно ${s.log.ok}, неверно ${s.log.bad} — ${percent(s.log.ok, s.log.bad)}%` : ""),
      button("Закончить", () => summary(s), "link")),
    meter(s.done, s.total, true),
    h("div", { class: "face" }, s.isRepeat && h("span", { class: "tag" }, "повторение ошибки"), body),
    h("p", { class: "ask muted" }, question), buttons);
}

function pair(yesLabel, noLabel, yes, no) {
  onKeyPending = k => {
    if (["arrowright", "y", "д"].includes(k)) yes();
    else if (["arrowleft", "n", "н"].includes(k)) no();
    else return false;
    return true;
  };
  return h("div", { class: "big" }, button(noLabel, no, "no"), button(yesLabel, yes, "yes"));
}
let onKeyPending = null;
function showWithKeys(node) { const k = onKeyPending; onKeyPending = null; show(node); onKey = k; }

let again = null;
function ask(s, restart) {
  if (restart) again = restart;
  const c = s.current;
  if (!c) return summary(s);
  const many = c.kind === "g" || c.kind === "s";
  const body = [h("div", { class: "ru" }, c.ru), c.hint && h("div", { class: "muted" }, c.hint)];
  const q = many ? "Переведите предложение вслух. Получилось?" : "Скажите по-гречески вслух. Получилось?";
  const buttons = pair("Да", "Нет", () => reveal(s, true), () => reveal(s, false));
  showWithKeys(frame(s, c, body, [q, h("span", { class: "keys" }, " Клавиши: ← нет, → да.")], buttons));
}

function reveal(s, named) {
  const c = s.current;
  const many = c.kind === "g" || c.kind === "s";
  const body = [h("div", { class: "ru" }, c.ru), h("div", { class: "gr", lang: "el" }, c.gr),
    c.topic && h("span", { class: "tag" }, c.topic),
    many && h("p", { class: "muted" }, "Другой порядок слов или лишнее местоимение (εγώ, εσύ …) — не ошибка.")];
  const next = correct => { s.answer(named, correct); ask(s); };
  if (named) {
    const buttons = pair("Да, верно", "Нет, ошибся", () => next(true), () => next(false));
    return showWithKeys(frame(s, c, body, "Было правильно?", buttons));
  }
  onKeyPending = k => (["arrowright", "enter", " "].includes(k) ? (next(false), true) : false);
  showWithKeys(frame(s, c, body, "Прочитайте вслух — слово ещё вернётся.", h("div", { class: "big one" }, button("Дальше", () => next(false), "primary"))));
}

// Средний результат по уроку на данный момент — за все заходы; в режиме «Все до» ещё и по урокам этого захода
function scopeResult({ pool, name, lesson }, answered) {
  const t = progress.summary(pool), num = x => [x, "num"];
  const touched = lesson ? [] : lib.lessons.filter(n => [...answered].some(c => c.lessons[0] === n));
  return h("section", { class: "card" }, h("h2", {}, `Сейчас по всем заходам: ${name}`),
    h("div", { class: "stats" },
      h("div", {}, h("b", {}, percent(t.ok, t.bad) + "%"), "верных ответов в среднем"),
      h("div", {}, h("b", {}, `${share(t.learned, t.total)}%`), `выучено: ${t.learned} из ${t.total}`),
      h("div", {}, h("b", {}, String(t.seen - t.learned)), "в работе"),
      h("div", {}, h("b", {}, String(t.total - t.seen)), "ещё не спрашивали")),
    wordMeter(t),
    touched.length && table([["Урок"], ["Верно в среднем", "num"], ["Выучено", "num"]], touched.map(n => {
      const x = progress.summary(select(pool, n, false));
      return [n, num(percent(x.ok, x.bad) + "%"), num(`${x.learned} из ${x.total}`)];
    })));
}

function summary(s) {
  if (!s.done) return home();
  const { ok, bad, unknown } = s.log;
  show(header("Итог захода"),
    h("section", { class: "card" },
      h("p", { class: "muted" }, s.log.title),
      h("div", { class: "stats" },
        h("div", {}, h("b", {}, percent(ok, bad) + "%"), "правильно"),
        h("div", {}, h("b", {}, String(ok)), "верно"),
        h("div", {}, h("b", {}, String(unknown)), "не вспомнил"),
        h("div", {}, h("b", {}, String(bad - unknown)), "ошибся")),
      h("div", { class: "actions" }, button("Ещё заход", () => again(), "primary"), button("На главную", home))),
    s.scope && scopeResult(s.scope, s.answered),
    s.mistakes.length && h("section", { class: "card" }, h("h2", {}, "Повторите"),
      table([["По-русски"], ["По-гречески"]], s.mistakes.map(c => [c.ru, [c.gr, "g"]]))),
  );
}

// ---------------------------------------------------------------- списки и статистика
function table(heads, rows) {
  return h("div", { class: "scroll" }, h("table", {},
    h("thead", {}, h("tr", {}, heads.map(([t, cls]) => h("th", { class: cls || "" }, t)))),
    h("tbody", {}, rows.map(r => h("tr", {}, r.map(c => (Array.isArray(c)
      ? h("td", { class: c[1], lang: c[1] === "g" ? "el" : null }, String(c[0])) : h("td", {}, String(c)))))))));
}

function status(id) {
  const it = progress.get(id);
  return it.level >= LEARNED ? "выучено" : progress.seen(id) ? `${it.level} из ${LEARNED}` : "новое";
}

function wordList(lesson, upto, pool) {
  show(header(`Слова: ${lessonTitle(lesson, upto)}`), h("section", { class: "card" },
    table([["По-гречески"], ["По-русски"], ["Состояние"]], pool.map(c => [[c.gr, "g"], c.ru, status(c.id)]))));
}

function statistics() {
  const started = [...lib.words, ...lib.tables, ...lib.master, ...lib.proverbs].filter(c => progress.seen(c.id));
  const hard = started.filter(c => !progress.learned(c.id) && progress.get(c.id).bad)
    .sort((a, b) => weakness(progress.get(b.id)) - weakness(progress.get(a.id))).slice(0, 30);
  const all = progress.sessions.reduce((a, x) => ({ ok: a.ok + x.ok, bad: a.bad + x.bad }), { ok: 0, bad: 0 });
  const w = progress.summary(lib.words), num = x => [x, "num"];
  const topics = Object.entries(TOPICS).map(([k, t]) => [t, progress.get("g:" + k)]).filter(([, it]) => it.ok + it.bad);
  show(header("Статистика"),
    h("section", { class: "card" }, h("div", { class: "stats" },
      h("div", {}, h("b", {}, `${share(w.learned, w.total)}%`), `выучено: ${w.learned} из ${w.total}`),
      h("div", {}, h("b", {}, percent(all.ok, all.bad) + "%"), "правильных ответов"),
      h("div", {}, h("b", {}, String(all.ok)), "верно"),
      h("div", {}, h("b", {}, String(all.bad)), "неверно"))),
    h("section", { class: "card" }, h("h2", {}, "По урокам"),
      table([["Урок"], ["Слов", "num"], ["Выучено", "num"], ["Верно", "num"], ["Неверно", "num"], ["Верно, %", "num"]],
        lib.lessons.map(n => {
          const s = progress.summary(select(lib.words, n, false));
          return [n, num(s.total), num(`${s.learned} (${share(s.learned, s.total)}%)`), num(s.ok), num(s.bad), num(s.ok + s.bad ? percent(s.ok, s.bad) + "%" : "—")];
        }))),
    hard.length && h("section", { class: "card" }, h("h2", {}, "Трудные слова"),
      table([["По-гречески"], ["По-русски"], ["Верно", "num"], ["Неверно", "num"]],
        hard.map(c => [[c.gr, "g"], c.ru, num(progress.get(c.id).ok), num(progress.get(c.id).bad)]))),
    topics.length && h("section", { class: "card" }, h("h2", {}, "Грамматика в предложениях"),
      table([["Урок"], ["Тема"], ["Верно", "num"], ["Неверно", "num"], ["%", "num"]],
        topics.map(([t, it]) => [t.lesson, t.title, num(it.ok), num(it.bad), num(percent(it.ok, it.bad) + "%")]))),
    h("section", { class: "card" }, h("h2", {}, "Последние заходы"),
      progress.sessions.length
        ? table([["Когда"], ["Что"], ["Верно", "num"], ["Неверно", "num"], ["%", "num"]],
          progress.sessions.slice(-50).reverse().map(s => [new Date(s.time).toLocaleString("ru", { dateStyle: "short", timeStyle: "short" }),
            s.title, num(s.ok), num(s.bad), num(percent(s.ok, s.bad) + "%")]))
        : h("p", { class: "muted" }, "Заходов пока не было.")),
  );
}

function prayer() {
  let ru = true;
  const list = h("section", { class: "card prayer" });
  const draw = () => list.replaceChildren(...lib.prayer.map(l => h("p", {}, h("span", { class: "g", lang: "el" }, l.gr), ru && h("br"), ru && h("span", { class: "muted" }, l.ru))));
  draw();
  show(header("Отче наш"), h("label", { class: "check" },
    h("input", { type: "checkbox", checked: true, onchange: e => { ru = e.target.checked; draw(); } }), "показывать перевод"), list);
}

// ---------------------------------------------------------------- перенос прогресса
function exportProgress() {
  const a = h("a", { href: URL.createObjectURL(new Blob([progress.dump()], { type: "application/json" })),
    download: `greek-progress-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function importProgress() {
  const input = h("input", { type: "file", accept: ".json,application/json" });
  input.addEventListener("change", async () => {
    if (!input.files[0]) return;
    let msg = "Прогресс объединён.";
    try { progress.merge(await input.files[0].text()); } catch { msg = "Этот файл не похож на сохранённый прогресс. Ничего не изменено."; }
    home();
    root.prepend(h("div", { class: "notice", role: "status" }, msg));
  });
  input.click();
}

// ---------------------------------------------------------------- запуск
try {
  files = Object.fromEntries(await Promise.all(DATA_FILES.map(async n => {
    const r = await fetch(`data/${n}.txt`);
    if (!r.ok) throw new Error(`не загрузился файл ${n}.txt`);
    return [n, await r.text()];
  })));
  lib = new Library(files);
  progress = new Progress(localStorage);
  home();
  navigator.storage?.persist?.().catch(() => {}); // просим браузер не очищать прогресс
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
} catch (e) {
  show(h("h1", {}, "Не удалось запустить"), h("p", {}, e.message));
}

// Составление предложений: грамматическая тема + слова пройденных уроков
import { parse, buildSession, weakness, shuffle, select } from "./core.js";

// ---------------------------------------------------------------- орфография
export const ACCENTED = "άέήίόύώΐΰ";
const VOWELS = "αεηιουωϊϋ" + ACCENTED;
const PLAIN = "αεηιουωϊϋ";
const DIGRAPHS = new Set(["αι", "ει", "οι", "υι", "ου", "αυ", "ευ", "ηυ", "αί", "εί", "οί", "υί", "ού", "αύ", "εύ", "ηύ"]);

export function syllables(word) {
  const w = word.toLowerCase(), out = [];
  for (let i = 0; i < w.length;) {
    if (VOWELS.includes(w[i])) {
      const j = DIGRAPHS.has(w.slice(i, i + 2)) ? i + 2 : i + 1;
      out.push([i, j]); i = j;
    } else i++;
  }
  return out;
}

// το αυτοκίνητο + μου → το αυτοκίνητό μου (второе ударение)
export function withPossessive(noun, poss) {
  const parts = noun.split(" ");
  let word = parts.pop();
  const syl = syllables(word);
  let stressed = -1;
  syl.forEach(([a, b], k) => { if ([...word.slice(a, b).toLowerCase()].some(ch => ACCENTED.includes(ch))) stressed = k; });
  if (stressed >= 0 && syl.length - stressed === 3) {
    const b = syl[syl.length - 1][1];
    word = word.slice(0, b - 1) + ACCENTED[PLAIN.indexOf(word[b - 1])] + word.slice(b);
  }
  return [...parts, word, poss].join(" ");
}

// «τη~ πόρτα» → «την πόρτα», «δε~ διαβάζω» → «δε διαβάζω»
const NU = new RegExp(`~(?= ?(?:[${VOWELS}κπτξψ]|μπ|ντ|γκ|γγ))`, "gi");
export const finalNu = t => t.replace(NU, "ν").replace(/~/g, "");

const cap = s => s.replace(/\p{L}/u, ch => ch.toUpperCase());
const tidy = s => s.replace(/\s+/g, " ").replace(/ ([.,;!?])/g, "$1").trim();
const capAll = s => cap(s).replace(/([.?!;] )(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

// ---------------------------------------------------------------- словарь форм
const DEF = {
  m: { nom: "ο", gen: "του", acc: "τον", pnom: "οι", pgen: "των", pacc: "τους" },
  f: { nom: "η", gen: "της", acc: "τη~", pnom: "οι", pgen: "των", pacc: "τις" },
  n: { nom: "το", gen: "του", acc: "το", pnom: "τα", pgen: "των", pacc: "τα" },
};
const INDEF = { m: { nom: "ένας", acc: "έναν" }, f: { nom: "μία", acc: "μία" }, n: { nom: "ένα", acc: "ένα" } };
const forms = s => s.split(/\s+/).map(x => (x === "-" ? null : x.replace(/_/g, " ")));

class Noun {
  constructor(f) {
    this.key = f[0]; this.lesson = +f[1]; this.g = f[2];
    const [gen, acc] = forms(f[3]), [pnom, pgen, pacc] = forms(f[4]);
    this.gr = { nom: acc ? f[0] : null, gen, acc, pnom, pgen, pacc };
    this.rg = f[5];
    const r = forms(f[6]), p = forms(f[7]);
    this.ru = { nom: r[0], gen: r[1], acc: r[2], pnom: p[0], pgen: p[1], pacc: p[2] };
    this.tags = new Set(f[8].split(","));
  }
  art(c) { return `${DEF[this.g][c]} ${this.gr[c]}`; }
  has(...cs) { return cs.every(c => this.gr[c] && this.ru[c]); }
}

const PRES = ["ω", "εις", "ει", "ουμε", "ετε", "ουν"];
const PAST = ["α", "ες", "ε", "αμε", "ατε", "αν"];
const isWe = p => p === 3 || p === 4; // «мы», «вы» — ударение и приставка ведут себя иначе

class Verb {
  constructor(f) {
    this.key = f[0]; this.lesson = +f[1]; this.aorLesson = +f[2];
    [this.stem, this.imp, this.aorS, this.aorP] = f[3].split(/\s+/);
    [this.impS, this.impP] = f[4].split(/\s+/);
    const ru = s => {
      const [inf, pres, past, imper] = s.split(";").map(x => x.trim().split(/\s+/));
      return { inf: inf[0], pres, past, imper };
    };
    this.ipf = ru(f[5]); this.pf = ru(f[6]); this.objects = f[7].split(",");
  }
  present(p) { return this.stem + PRES[p]; }
  imperfect(p) { return (isWe(p) ? this.stem : this.imp) + PAST[p]; }
  aorist(p) { return (isWe(p) ? this.aorP : this.aorS) + PAST[p]; }
  subj(p) { return this.aorP + PRES[p]; }               // να γράψω, θα γράψω
  imperPresent(plural) {
    if (plural) return this.stem + "ετε";
    const augment = syllables(this.imp).length > syllables(this.stem).length; // έγραφ- → γράφε
    return (augment ? this.stem : this.imp) + "ε";
  }
}

class Place {
  constructor(f) {
    this.acc = f[0]; this.lesson = +f[1]; [this.where, this.to, this.from] = f.slice(2, 5);
    this.tags = new Set(f[5].split(",")); this.se = "σ" + this.acc;
  }
}

const RU_PRON = ["я", "ты", null, "мы", "вы", null];

// Лицо 0..5; для 2 и 5 — существительное
class Subj {
  constructor(p, noun = null) {
    this.p = p; this.noun = noun;
    const c = p === 2 ? "nom" : "pnom";
    this.ru = noun ? noun.ru[c] : RU_PRON[p];
    this.gr = noun ? noun.art(c) : "";
  }
  past([m, f, pl]) {
    if (this.p >= 3) return pl;
    if (this.noun) return this.noun.rg === "f" ? f : m;
    return f === m + "а" ? `${m}(а)` : `${m}/${f}`;
  }
  get pronoun() { return this.noun ? (this.p === 5 ? "они" : this.noun.rg === "f" ? "она" : "он") : this.ru; }
}

const WANTED = ["хотел", "хотела", "хотели"], WAS = ["был", "была", "были"];
const WANT = ["хочу", "хочешь", "хочет", "хотим", "хотите", "хотят"];
const GO = ["иду", "идёшь", "идёт", "идём", "идёте", "идут"];
const RIDE = ["еду", "едешь", "едет", "едем", "едете", "едут"];
const PAO = ["πάω", "πας", "πάει", "πάμε", "πάτε", "πάνε"];
const BE_PAST = ["ήμουν", "ήσουν", "ήταν", "ήμαστε", "ήσαστε", "ήταν"];
const HAVE = ["έχω", "έχεις", "έχει", "έχουμε", "έχετε", "έχουν"];
const HAD = ["είχα", "είχες", "είχε", "είχαμε", "είχατε", "είχαν"];
const U_WHOM = ["у меня", "у тебя", null, "у нас", "у вас"];
const DAT = ["мне", "тебе", null, "нам", "вам"];
const WILL = ["буду", "будешь", "будет", "будем", "будете", "будут"];
const TIMES = [["утром", "το πρωί"], ["днём", "το μεσημέρι"], ["после обеда", "το απόγευμα"], ["вечером", "το βράδυ"]];
const PASTS = [["вчера", "χθες"], ["позавчера", "προχθές"], ["утром", "το πρωί"], ["вчера вечером", "χθες το βράδυ"]];
const POSS = [["мой", "моя", "моё", "мои", "μου"], ["твой", "твоя", "твоё", "твои", "σου"], ["его", "его", "его", "его", "του"],
  ["её", "её", "её", "её", "της"], ["наш", "наша", "наше", "наши", "μας"], ["ваш", "ваша", "ваше", "ваши", "σας"],
  ["их", "их", "их", "их", "τους"]];
const GI = { m: 0, f: 1, n: 2, p: 3 };
const DATIVE = [["мне", "μου"], ["тебе", "σου"], ["ему", "του"], ["ей", "της"], ["нам", "μας"], ["вам", "σας"], ["им", "τους"]];
const COLORS = [["красный", "красная", "красное", "красного", "κόκκινος", "κόκκινη", "κόκκινο"],
  ["белый", "белая", "белое", "белого", "λευκός", "λευκή", "λευκό"],
  ["зелёный", "зелёная", "зелёное", "зелёного", "πράσινος", "πράσινη", "πράσινο"],
  ["чёрный", "чёрная", "чёрное", "чёрного", "μαύρος", "μαύρη", "μαύρο"],
  ["жёлтый", "жёлтая", "жёлтое", "жёлтого", "κίτρινος", "κίτρινη", "κίτρινο"]];
const ADJ = [[24, "большой", "большую", "большое", "μεγάλο", "μεγάλη", "μεγάλο"],
  [24, "маленький", "маленькую", "маленькое", "μικρό", "μικρή", "μικρό"],
  [24, "хороший", "хорошую", "хорошее", "καλό", "καλή", "καλό"],
  [25, "новый", "новую", "новое", "καινούργιο", "καινούργια", "καινούργιο"],
  [25, "старый", "старую", "старое", "παλιό", "παλιά", "παλιό"]];
const TRANSPORT = [["на автобусе", "με το λεωφορείο"], ["на машине", "με το αυτοκίνητο"], ["на трамвае", "με το τραμ"],
  ["на троллейбусе", "με το τρόλεϊ"], ["на метро", "με το μετρό"], ["на мотоцикле", "με τη μηχανή"],
  ["на велосипеде", "με το ποδήλατο"]];
const CITIES = [["в Афинах", "στην Αθήνα"], ["в России", "στη Ρωσία"], ["на Кипре", "στην Κύπρο"],
  ["в Салониках", "στη Θεσσαλονίκη"], ["в Москве", "στη Μόσχα"], ["в Греции", "στην Ελλάδα"]];
// час, по-русски, по-гречески, «часов», часть суток рус., греч.
const HOURS = [["1", "", "μία", "час", "дня", "το μεσημέρι"], ["2", "два", "δύο", "часа", "дня", "το μεσημέρι"],
  ["3", "три", "τρεις", "часа", "дня", "το απόγευμα"], ["4", "четыре", "τέσσερις", "часа", "дня", "το απόγευμα"],
  ["5", "пять", "πέντε", "часов", "вечера", "το απόγευμα"], ["6", "шесть", "έξι", "часов", "вечера", "το απόγευμα"],
  ["7", "семь", "επτά", "часов", "утра", "το πρωί"], ["8", "восемь", "οκτώ", "часов", "утра", "το πρωί"],
  ["9", "девять", "εννέα", "часов", "утра", "το πρωί"], ["10", "десять", "δέκα", "часов", "утра", "το πρωί"],
  ["11", "одиннадцать", "έντεκα", "часов", "утра", "το πρωί"]];
const MIN_ADD = [["05", "πέντε"], ["10", "δέκα"], ["15", "τέταρτο"], ["20", "είκοσι"], ["25", "είκοσι πέντε"]];
const MIN_SUB = [["5", "πέντε"], ["10", "δέκα"], ["15", "τέταρτο"], ["20", "είκοσι"]];

export class Maker {
  constructor(files, lesson, rng = Math.random) {
    this.lesson = lesson; this.rng = rng;
    const load = (name, C) => parse(files[name], name)
      .map(r => new C([r.left, ...r.right.split("|").map(x => x.trim())]));
    this.nouns = Object.fromEntries(load("nouns", Noun).map(n => [n.key, n]));
    this.verbs = load("verbs", Verb).filter(v => v.lesson <= lesson);
    this.places = load("places", Place).filter(p => p.lesson <= lesson);
  }
  pick(a) {
    if (!a.length) throw new Error("пустой выбор");
    return a[Math.floor(this.rng() * a.length)];
  }
  chance(x) { return this.rng() < x; }
  neg(p = 0.25) { return this.chance(p) ? ["не ", "δε~ "] : ["", ""]; }
  tagged(tag, c = "nom") {
    return Object.values(this.nouns).filter(n => n.lesson <= this.lesson && n.tags.has(tag) && n.has(c));
  }
  person(plural = false) { return this.pick(this.tagged("S", plural ? "pnom" : "nom")); }
  subject(avoid = null) {
    const p = this.pick(this.lesson < 14 ? [0, 1, 2, 2, 3, 4] : [0, 1, 2, 2, 3, 4, 5]); // мн. число — с урока 14
    if (p !== 2 && p !== 5) return new Subj(p);
    let n;
    do n = this.person(p === 5); while (n.key === avoid);
    return new Subj(p, n);
  }
  place(tag) { return this.pick(this.places.filter(p => !tag || p.tags.has(tag))); }
  // случайный глагол с дополнением
  act(test = v => v.key !== "χάνω") { // «терять» годится только в аористе
    for (const v of shuffle(this.verbs.filter(test), this.rng)) {
      const opts = [];
      for (const o of v.objects) {
        if (o.startsWith("@")) {
          const [ru, gr] = o.slice(1).split("=");
          opts.push({ ru: ru.replace(/_/g, " "), gr, key: null });
        } else {
          const n = this.nouns[o.replace("+", "")], c = o.endsWith("+") ? "pacc" : "acc";
          if (!n) throw new Error(`verbs.txt: нет существительного ${o}`);
          if (n.lesson <= this.lesson && n.has(c)) opts.push({ ru: n.ru[c], gr: n.art(c), key: n.key });
        }
      }
      if (opts.length) return { v, o: this.pick(opts) };
    }
    throw new Error("нет подходящих глаголов");
  }
  owned(exclude = null) { // «моя сумка»
    const n = this.pick(this.tagged("P")), ps = this.pick(POSS.filter(p => p[4] !== exclude));
    return { n, ru: `${ps[GI[n.rg]]} ${n.ru.nom}`, gr: withPossessive(n.art("nom"), ps[4]) };
  }
  make(name) {
    const t = TOPICS[name], [ru, gr] = t.fn(this);
    return {
      id: "g:" + name, ru: capAll(tidy(ru)), gr: capAll(tidy(finalNu(gr))),
      lessons: [t.lesson], kind: "g", hint: "", topic: t.title,
    };
  }
}

// ---------------------------------------------------------------- темы
export const TOPICS = {};
const topic = (name, lesson, title, fn) => { TOPICS[name] = { lesson, title, fn }; };
const isGenO = n => /[οό]$/.test(n.key);
const hasAorist = v => v.aorLesson && v.key !== "χάνω";
const hasImper = v => v.impS !== "-";

// ---------------- уроки 1–12: είμαι, артикли, где и откуда
// урок, по-русски, по-гречески, род
const JOBS = [[2, "учительница", "δασκάλα", "f"], [2, "бухгалтер", "λογιστής", "m"], [2, "бухгалтер (ж.р.)", "λογίστρια", "f"],
  [2, "ученик", "μαθητής", "m"], [2, "ученица", "μαθήτρια", "f"], [2, "преподаватель (ж.р.)", "καθηγήτρια", "f"],
  [2, "инженер", "μηχανικός", "m"], [2, "рабочий", "εργάτης", "m"], [3, "учитель", "δάσκαλος", "m"],
  [3, "преподаватель", "καθηγητής", "m"], [3, "рабочая", "εργάτρια", "f"], [4, "студент", "φοιτητής", "m"],
  [4, "студентка", "φοιτήτρια", "f"], [4, "парикмахер (ж.р.)", "κομμώτρια", "f"], [4, "электрик", "ηλεκτρολόγος", "m"],
  [4, "сантехник", "υδραυλικός", "m"], [4, "врач", "γιατρός", "m"], [4, "фармацевт", "φαρμακοποιός", "m"],
  [5, "продавщица", "πωλήτρια", "f"], [5, "капитан", "καπετάνιος", "m"], [5, "матрос", "ναύτης", "m"], [8, "продавец", "πωλητής", "m"]];
// откуда, где, винительный с артиклем
const LANDS = [["из Греции", "в Греции", "την Ελλάδα"], ["из России", "в России", "τη~ Ρωσία"], ["из Украины", "в Украине", "την Ουκρανία"],
  ["из Афин", "в Афинах", "την Αθήνα"], ["из Москвы", "в Москве", "τη~ Μόσχα"], ["с Кипра", "на Кипре", "την Κύπρο"],
  ["из Пирея", "в Пирее", "τον Πειραιά"], ["из Канады", "в Канаде", "τον Καναδά"], ["из Киева", "в Киеве", "το Κίεβο"],
  ["из Санкт-Петербурга", "в Санкт-Петербурге", "την Αγία Πετρούπολη"], ["из Салоник", "в Салониках", "τη~ Θεσσαλονίκη"]];
const AM = ["είμαι", "είσαι", "είναι", "είμαστε", "είστε", "είναι"];
const LIVE = ["живу", "живёшь", "живёт", "живём", "живёте", "живут"];
const IT = { m: "он", f: "она", n: "оно", p: "они" };
const FLOORS = [["на первом этаже", "στον πρώτο όροφο"], ["на втором этаже", "στον δεύτερο όροφο"], ["на третьем этаже", "στον τρίτο όροφο"],
  ["на четвёртом этаже", "στον τέταρτο όροφο"], ["на пятом этаже", "στον πέμπτο όροφο"], ["на нулевом этаже", "στο ισόγειο"],
  ["в полуподвале", "στο ημιυπόγειο"]];
const SURFACES = [["столе", "столом", "το τραπέζι"], ["стуле", "стулом", "την καρέκλα"], ["письменном столе", "письменным столом", "το γραφείο"],
  ["кровати", "кроватью", "το κρεβάτι"]];

const names = m => m.tagged("N");
const things = m => Object.values(m.nouns).filter(n => n.lesson <= m.lesson && n.has("nom") && ["P", "D", "W", "G", "C", "L"].some(t => n.tags.has(t)));
const jobs = (m, g) => JOBS.filter(j => j[0] <= m.lesson && (!g || j[3] === g));

topic("what_is_it", 1, "Что это? (без артикля)", m => {
  const [a, b] = shuffle(things(m), m.rng);
  return m.chance(0.6) ? [`Что это? Это ${a.ru.nom}.`, `Τι είναι αυτό; Αυτό είναι ${a.gr.nom}.`]
    : [`Это ${a.ru.nom}? Нет, это ${b.ru.nom}.`, `Είναι ${a.gr.nom}; Όχι, είναι ${b.gr.nom}.`];
});
topic("where_from", 1, "Откуда? από + винительный", m => {
  const l = m.pick(LANDS), k = m.pick([0, 1, 2]);
  return [[`Откуда ты? Я ${l[0]}.`, `Από πού είσαι; Είμαι από ${l[2]}.`], [`Откуда вы? Мы ${l[0]}.`, `Από πού είστε; Είμαστε από ${l[2]}.`],
    [`Ты ${l[0]}? Нет, я не ${l[0]}.`, `Είσαι από ${l[2]}; Όχι, δεν είμαι από ${l[2]}.`]][k];
});
topic("my_name", 1, "Как зовут? (имя в винительном, без -ς)", m => {
  const n = m.pick(names(m));
  return m.chance(0.5) ? [`Как тебя зовут? Меня зовут ${n.ru.nom}.`, `Πώς σε λένε; Με λένε ${n.gr.acc}.`]
    : [`Как вас зовут? Меня зовут ${n.ru.nom}.`, `Πώς σας λένε; Με λένε ${n.gr.acc}.`];
});

topic("be_job", 2, "Είμαι + профессия (без артикля)", m => {
  if (m.chance(0.5)) {
    const n = m.pick(names(m)), j = m.pick(jobs(m, n.g)), no = m.chance(0.3);
    return [`${n.ru.nom} — ${no ? "не " : ""}${j[1]}.`, `${n.art("nom")} ${no ? "δε~ " : ""}είναι ${j[2]}.`];
  }
  const j = m.pick(jobs(m)), p = m.pick([0, 1]), no = m.chance(0.3);
  return [`${RU_PRON[p]} ${no ? "не " : ""}${j[1]}.`, `${no ? "δε~ " : ""}${AM[p]} ${j[2]}.`];
});
topic("where_live_short", 2, "Πού μένεις; Μένω σε …", m => {
  const l = m.pick(LANDS);
  return m.chance(0.5) ? [`Где ты живёшь? Я живу ${l[1]}.`, `Πού μένεις; Μένω σ${l[2]}.`]
    : [`Где вы живёте? Мы живём ${l[1]}.`, `Πού μένετε; Μένουμε σ${l[2]}.`];
});

topic("where_here_it_is", 3, "Πού είναι …; Να, …", m => {
  const n = m.pick(things(m));
  return [`Где ${n.ru.nom}? Вот ${n.ru.nom}.`, `Πού είναι ${n.art("nom")}; Να, ${n.art("nom")}.`];
});
topic("job_question", 3, "Вопрос о профессии: Ναι / Όχι", m => {
  const n = m.pick(names(m)), [a, b] = shuffle(jobs(m, n.g), m.rng), it = n.g === "f" ? "она" : "он";
  return m.chance(0.5) ? [`${n.ru.nom} — ${a[1]}? Нет, ${it} ${b[1]}.`, `${n.art("nom")} είναι ${a[2]}; Όχι, είναι ${b[2]}.`]
    : [`${n.ru.nom} — ${a[1]}? Да, ${it} ${a[1]}.`, `${n.art("nom")} είναι ${a[2]}; Ναι, είναι ${a[2]}.`];
});

topic("his_name", 4, "Πώς τον / τη λένε;", m => {
  const n = m.pick(names(m)), [ru, gr] = n.g === "f" ? ["её", "τη~"] : ["его", "τον"];
  return m.chance(0.6) ? [`Как ${ru} зовут? ${cap(ru)} зовут ${n.ru.nom}.`, `Πώς ${gr} λένε; ${cap(gr)} λένε ${n.gr.acc}.`]
    : [`${cap(ru)} не зовут ${n.ru.nom}.`, `Δε~ ${gr} λένε ${n.gr.acc}.`];
});

topic("here_there", 5, "Εδώ / εκεί, есть / нет", m => {
  const n = m.pick([...things(m), ...m.tagged("S")]), p = m.pick([["здесь", "εδώ"], ["там", "εκεί"]]);
  return m.chance(0.5) ? [`${n.ru.nom} ${p[0]}.`, `${n.art("nom")} είναι ${p[1]}.`]
    : [`${n.ru.gen} ${p[0]} нет.`, `${n.art("nom")} δεν είναι ${p[1]}.`];
});

topic("where_in", 6, "Где? στον / στην / στο", m => {
  const n = m.person(), p = m.place();
  return m.chance(0.5) ? [`Где ${n.ru.nom}? ${cap(IT[n.rg])} ${p.where}.`, `Πού είναι ${n.art("nom")}; Είναι ${p.se}.`]
    : [`${n.ru.nom} ${p.where}.`, `${n.art("nom")} είναι ${p.se}.`];
});
topic("on_under", 6, "Πάνω σε / κάτω από", m => {
  const n = m.pick(m.tagged("D").filter(x => x.key !== "καρέκλα")), s = m.pick(SURFACES);
  return m.chance(0.5) ? [`${n.ru.nom} на ${s[0]}.`, `${n.art("nom")} είναι πάνω σ${s[2]}.`]
    : [`${n.ru.nom} под ${s[1]}.`, `${n.art("nom")} είναι κάτω από ${s[2]}.`];
});

topic("we_you_they", 7, "Είμαστε, είστε, είναι: я и …, ты и …", m => {
  const [a, b] = shuffle(names(m), m.rng), p = m.place(), no = m.neg();
  return m.pick([[`Я и ${a.ru.nom} ${no[0]}${p.where}.`, `Εγώ κι ${a.art("nom")} ${no[1]}είμαστε ${p.se}.`],
    [`Ты и ${a.ru.nom} ${no[0]}${p.where}.`, `Εσύ κι ${a.art("nom")} ${no[1]}είστε ${p.se}.`],
    [`${a.ru.nom} и ${b.ru.nom} ${no[0]}${p.where}.`, `${a.art("nom")} κι ${b.art("nom")} ${no[1]}είναι ${p.se}.`]]);
});

topic("who_is", 8, "Ποιος; Ποια;", m => {
  const fem = m.chance(0.5), j = m.pick(jobs(m, fem ? "f" : "m"));
  return fem ? [`Кто эта госпожа? Это ${j[1]}.`, `Ποια είναι η κυρία; Είναι η ${j[2]}.`]
    : [`Кто этот господин? Это ${j[1]}.`, `Ποιος είναι ο κύριος; Είναι ο ${j[2]}.`];
});

topic("live_conj", 9, "Μένω: все лица", m => {
  const s = m.subject(), no = m.neg();
  const w = m.pick([...LANDS.map(l => [l[1], "σ" + l[2]]), ["в деревне", "στο χωριό"], ["на даче", "στο εξοχικό"], ["в многоэтажном доме", "σε πολυκατοικία"]]);
  return [`${s.ru} ${no[0]}${LIVE[s.p]} ${w[0]}.`, `${s.gr} ${no[1]}μέν${PRES[s.p]} ${w[1]}.`];
});

topic("floors", 10, "Этажи (порядковые числительные)", m => {
  const s = m.subject(), [a, b] = shuffle([...FLOORS], m.rng);
  return m.chance(0.6) ? [`${s.ru} ${LIVE[s.p]} ${a[0]}.`, `${s.gr} μέν${PRES[s.p]} ${a[1]}.`]
    : [`Ты живёшь ${a[0]}? Нет, я живу ${b[0]}.`, `Μένεις ${a[1]}; Όχι, μένω ${b[1]}.`];
});
topic("inside_outside", 10, "Μέσα σε / έξω σε", m => {
  const n = m.person();
  const p = m.pick([["внутри, в классе", "μέσα στην τάξη"], ["внутри, в спальне", "μέσα στην κρεβατοκάμαρα"], ["внутри, в кабинете", "μέσα στο γραφείο"],
    ["снаружи, в коридоре", "έξω στον διάδρομο"], ["снаружи, на балконе", "έξω στο μπαλκόνι"]]);
  return [`${n.ru.nom} ${p[0]}.`, `${n.art("nom")} είναι ${p[1]}.`];
});

topic("speak_know", 11, "Μιλάω / ξέρω + язык", m => {
  const [a, b] = shuffle([["греческий", "Ελληνικά"], ["русский", "Ρωσικά"], ["английский", "Αγγλικά"], ["французский", "Γαλλικά"],
    ["немецкий", "Γερμανικά"], ["итальянский", "Ιταλικά"], ["испанский", "Ισπανικά"], ["украинский", "Ουκρανικά"]], m.rng);
  const po = x => "по-" + x[0].slice(0, -1);
  return m.pick([() => [`Ты говоришь ${po(a)}? Нет, я говорю ${po(b)}.`, `Μιλάς ${a[1]}; Όχι, μιλάω ${b[1]}.`],
    () => [`Вы говорите ${po(a)}? Да, мы говорим ${po(a)}.`, `Μιλάτε ${a[1]}; Ναι, μιλάμε ${a[1]}.`],
    () => [`Я не знаю ${a[0]}, знаю только ${b[0]}.`, `Δε~ ξέρω ${a[1]}, ξέρω μόνο ${b[1]}.`],
    () => {
      const adv = m.pick([["хорошо", "καλά"], ["очень хорошо", "πολύ καλά"], ["немного", "λίγο"], ["достаточно хорошо", "αρκετά καλά"], ["в совершенстве", "άπταιστα"]]);
      const n = m.pick(names(m));
      return [`${n.ru.nom} ${adv[0]} говорит ${po(a)}.`, `${n.art("nom")} μιλάει ${adv[1]} τα ${a[1]}.`];
    }])();
});

topic("near_far", 12, "Κοντά σε / μακριά από", m => {
  const refs = ["πόρτα", "παράθυρο", "δέντρο", "αυτοκίνητο", "σπίτι"].map(k => m.nouns[k]).concat(m.tagged("L"));
  const a = m.pick([...m.tagged("L"), ...m.tagged("S")]), b = m.pick(refs.filter(x => x.key !== a.key));
  return m.chance(0.5) ? [`${a.ru.nom} около ${b.ru.gen}.`, `${a.art("nom")} είναι κοντά σ${b.art("acc")}.`]
    : [`${a.ru.nom} далеко от ${b.ru.gen}.`, `${a.art("nom")} είναι μακριά από ${b.art("acc")}.`];
});

topic("present_object", 13, "Настоящее время (Ενεστώτας) + винительный падеж", m => {
  const { v, o } = m.act(), s = m.subject(o.key), n = m.neg();
  return [`${s.ru} ${n[0]}${v.ipf.pres[s.p]} ${o.ru}.`, `${s.gr} ${n[1]}${v.present(s.p)} ${o.gr}.`];
});
// Спряжение: глаголы, записанные на уроке. Урок, основа настоящего времени, русские формы
const CONJ = [
  [13, "διαβάζ", "читаю читаешь читает читаем читаете читают"], [13, "πηγαίν", "иду идёшь идёт идём идёте идут"],
  [13, "ζωγραφίζ", "рисую рисуешь рисует рисуем рисуете рисуют"], [13, "γράφ", "пишу пишешь пишет пишем пишете пишут"],
  [13, "παίζ", "играю играешь играет играем играете играют"], [13, "μέν", "живу живёшь живёт живём живёте живут"],
  [13, "τρέχ", "бегу бежишь бежит бежим бежите бегут"], [13, "κάν", "делаю делаешь делает делаем делаете делают"],
  [13, "ξέρ", "знаю знаешь знает знаем знаете знают"], [13, "δουλεύ", "работаю работаешь работает работаем работаете работают"],
  [13, "μαγειρεύ", "готовлю готовишь готовит готовим готовите готовят", "обед"],
  [13, "χαϊδεύ", "глажу гладишь гладит гладим гладите гладят", "кошку", "τη~ γάτα"],
  [13, "ταΐζ", "кормлю кормишь кормит кормим кормите кормят", "кошку", "τη~ γάτα"],
  [13, "ψωνίζ", "хожу ходишь ходит ходим ходите ходят", "за покупками"], [13, "βόσκ", "- - пасётся - - пасутся"],
  [14, "βλέπ", "вижу видишь видит видим видите видят", "ребёнка", "το παιδί"],
  [14, "μεταφράζ", "перевожу переводишь переводит переводим переводите переводят"],
  [14, "διδάσκ", "преподаю преподаёшь преподаёт преподаём преподаёте преподают"],
  [14, "σπουδάζ", "учусь учишься учится учимся учитесь учатся", "в университете", "στο Πανεπιστήμιο"],
  [14, "μαθαίν", "учу учишь учит учим учите учат", "греческий язык", "Ελληνικά"],
  [14, "καταλαβαίν", "понимаю понимаешь понимает понимаем понимаете понимают"],
  [14, "προλαβαίν", "успеваю успеваешь успевает успеваем успеваете успевают"],
  [14, "πλέν", "мою моешь моет моем моете моют", "окно", "το παράθυρο"],
  [14, "δέν", "завязываю завязываешь завязывает завязываем завязываете завязывают"],
  [14, "περιμέν", "жду ждёшь ждёт ждём ждёте ждут", "автобус", "το λεωφορείο"],
];
for (const n of new Set(CONJ.map(v => v[0]))) topic("conj_" + n, n, `Спряжение глаголов урока ${n}`, m => {
  const [, stem, ru, objRu = "", objGr = ""] = m.pick(CONJ.filter(v => v[0] === n)), f = ru.split(" "), no = m.neg();
  if (stem === "βόσκ") return m.chance(0.5) ? [`Корова ${f[2]}.`, "Η αγελάδα βόσκει."] : [`Коровы ${f[5]}.`, "Οι αγελάδες βόσκουν."];
  const s = m.subject();
  if (stem === "κάν") return [`Что ${f[s.p]} ${s.ru}?`.replace(/(делаю|делаешь|делаем|делаете) (я|ты|мы|вы)/, "$2 $1"), `Τι ${stem}${PRES[s.p]} ${s.gr};`];
  return [`${s.ru} ${no[0]}${f[s.p]} ${objRu}.`, `${s.gr} ${no[1]}${stem}${PRES[s.p]} ${objGr}.`];
});
topic("request_give", 15, "Просьба: δώστε μου / δώσε μου", m => {
  const n = m.pick(m.tagged("D", "acc"));
  return m.chance(0.5)
    ? [`Дайте мне, пожалуйста, ${n.ru.acc}.`, `Δώστε μου, σας παρακαλώ, ${n.art("acc")}.`]
    : [`Дай мне, пожалуйста, ${n.ru.acc}.`, `Δώσε μου, σε παρακαλώ, ${n.art("acc")}.`];
});
topic("request_tell", 15, "Просьба: πείτε μου / πες μου", m => {
  const n = m.pick([...m.tagged("G"), ...m.tagged("P")]);
  return m.chance(0.5)
    ? [`Скажите мне, пожалуйста, где ${n.ru.nom}?`, `Πείτε μου, σας παρακαλώ, πού είναι ${n.art("nom")};`]
    : [`Скажи мне, пожалуйста, где ${n.ru.nom}?`, `Πες μου, σε παρακαλώ, πού είναι ${n.art("nom")};`];
});

topic("go_transport", 16, "Πάω + винительный, транспорт (με …)", m => {
  const s = m.subject(), p = m.place("T");
  if (m.chance(0.25)) return [`${s.ru} ${GO[s.p]} ${p.to} пешком.`, `${s.gr} ${PAO[s.p]} ${p.se} με τα πόδια.`];
  const t = m.pick(TRANSPORT);
  return [`${s.ru} ${RIDE[s.p]} ${p.to} ${t[0]}.`, `${s.gr} ${PAO[s.p]} ${p.se} ${t[1]}.`];
});
topic("enter_exit", 16, "Μπαίνω σε / βγαίνω από", m => {
  const s = m.subject(), p = m.place("I");
  const suf = ["жу", "дишь", "дит", "дим", "дите", "дят"][s.p];
  return m.chance(0.5)
    ? [`${s.ru} вхо${suf} ${p.to}.`, `${s.gr} μπαίν${PRES[s.p]} ${p.se}.`]
    : [`${s.ru} выхо${suf} ${p.from}.`, `${s.gr} βγαίν${PRES[s.p]} από ${p.acc}.`];
});

topic("when_present", 17, "Когда? (το πρωί, το βράδυ …)", m => {
  const { v, o } = m.act(), s = m.subject(o.key), t = m.pick(TIMES);
  return [`${t[0]} ${s.ru} ${v.ipf.pres[s.p]} ${o.ru}.`, `${t[1]} ${s.gr} ${v.present(s.p)} ${o.gr}.`];
});
topic("languages", 17, "Изучаю язык (μαθαίνω την … γλώσσα)", m => {
  const [a, b] = shuffle([["греческий", "την ελληνική"], ["английский", "την αγγλική"], ["французский", "τη γαλλική"],
    ["итальянский", "την ιταλική"], ["испанский", "την ισπανική"], ["русский", "τη ρωσική"]], m.rng);
  const s = m.subject(), ru = ["учу", "учишь", "учит", "учим", "учите", "учат"][s.p], gr = "μαθαίν" + PRES[s.p];
  return m.chance(0.5)
    ? [`${s.ru} ${ru} ${a[0]} язык.`, `${s.gr} ${gr} ${a[1]} γλώσσα.`]
    : [`${s.ru} не ${ru} ${a[0]} язык, ${s.pronoun} ${ru} ${b[0]} язык.`, `${s.gr} δε~ ${gr} ${a[1]} γλώσσα, ${gr} ${b[1]} γλώσσα.`];
});
topic("have_things", 17, "Έχω: «у меня есть» (без артикля)", m => {
  const [a, b] = shuffle(m.tagged(m.pick(["Y1", "Y2", "Y3"]), "acc"), m.rng), [p, q] = m.pick([[1, 0], [4, 3]]);
  return [`${U_WHOM[p]} есть ${a.ru.nom}? Нет, ${U_WHOM[q]} ${b.ru.nom}.`, `${HAVE[p]} ${a.gr.acc}; Όχι, ${HAVE[q]} ${b.gr.acc}.`];
});
topic("weather", 17, "Погода", m => {
  const c = m.pick(CITIES), w = m.pick([["жарко", "κάνει ζέστη"], ["холодно", "κάνει κρύο"], ["туман", "έχει ομίχλη"],
    ["гроза", "έχει καταιγίδα"], ["облачность", "έχει νεφώσεις"]]);
  return [`Сегодня ${c[0]} ${w[0]}.`, `Σήμερα ${c[1]} ${w[1]}.`];
});

topic("genitive_o", 18, "Родительный падеж, ср. род на -ο", m => {
  const n = m.pick(m.tagged("G", "gen").filter(isGenO)), x = m.nouns[m.pick(["πόρτα", "παράθυρο"])];
  const t = m.pick([["здесь", "είναι εδώ"], ["там", "είναι εκεί"], ["не здесь", "δεν είναι εδώ"], ["напротив", "είναι απέναντι"]]);
  return [`${x.ru.nom} ${n.ru.gen} ${t[0]}.`, `${x.art("nom")} ${n.art("gen")} ${t[1]}.`];
});
topic("genitive_plural", 18, "Родительный падеж мн. числа", m => {
  const n = m.pick(m.tagged("G", "pgen").filter(isGenO)), x = m.nouns[m.pick(["πόρτα", "παράθυρο"])];
  const t = m.pick([["здесь", "είναι εδώ"], ["там", "είναι εκεί"]]);
  return [`${x.ru.pnom} ${n.ru.pgen} ${t[0]}.`, `${x.art("pnom")} ${n.art("pgen")} ${t[1]}.`];
});
topic("plural_subject", 14, "Множественное число", m => {
  const { v, o } = m.act();
  const n = m.pick(m.tagged("S", "pnom").filter(x => x.key !== o.key));
  return [`${n.ru.pnom} ${v.ipf.pres[5]} ${o.ru}.`, `${n.art("pnom")} ${v.present(5)} ${o.gr}.`];
});

topic("possessive", 19, "Притяжательные местоимения, второе ударение", m => {
  const { ru, gr } = m.owned();
  return m.pick([[`Где ${ru}?`, `Πού είναι ${gr};`], [`Это ${ru}? Да, это ${ru}.`, `Είναι ${gr}; Ναι, είναι ${gr}.`],
    [`Это не ${ru}.`, `Δεν είναι ${gr}.`]]);
});
topic("future_continuous", 19, "Будущее длительное (Εξακολουθητικός Μέλλοντας)", m => {
  const { v, o } = m.act(), s = m.subject(o.key);
  const t = m.pick([["каждый день", "κάθε μέρα"], ["каждое утро", "κάθε πρωί"], ["каждый вечер", "κάθε βράδυ"], ["каждую неделю", "κάθε εβδομάδα"]]);
  return [`${t[0]} ${s.ru} ${WILL[s.p]} ${v.ipf.inf} ${o.ru}.`, `${t[1]} ${s.gr} θα ${v.present(s.p)} ${o.gr}.`];
});

topic("imperfect", 20, "Παρατατικός: что я делал", m => {
  const { v, o } = m.act(), s = m.subject(o.key), n = m.neg();
  const t = m.pick([["вчера вечером", "χθες το βράδυ"], ["вчера", "χθες"], ["позавчера", "προχθές"],
    ["в прошлом году каждый день", "πέρσι κάθε μέρα"], ["утром", "το πρωί"]]);
  return [`${t[0]} ${s.ru} ${n[0]}${s.past(v.ipf.past)} ${o.ru}.`, `${t[1]} ${s.gr} ${n[1]}${v.imperfect(s.p)} ${o.gr}.`];
});

topic("was_where", 21, "Παρατατικός: είμαι", m => {
  const s = m.subject(), p = m.place(), t = m.pick(PASTS), n = m.neg();
  return [`${t[0]} ${s.ru} ${n[0]}${s.past(WAS)} ${p.where}.`, `${t[1]} ${s.gr} ${n[1]}${BE_PAST[s.p]} ${p.se}.`];
});
topic("wanted_knew", 21, "Παρατατικός: θέλω, ξέρω, έχω", m => {
  const s = m.subject(), k = m.pick([0, 1, 2]);
  if (k === 0) {
    const w = m.pick([["мороженое", "παγωτό"], ["чай", "τσάι"], ["кофе", "καφέ"], ["воду", "νερό"], ["шоколад", "σοκολάτα"]]), n = m.neg();
    return [`${s.ru} ${n[0]}${s.past(WANTED)} ${w[0]}.`, `${s.gr} ${n[1]}${isWe(s.p) ? "θέλ" : "ήθελ"}${PAST[s.p]} ${w[1]}.`];
  }
  if (k === 1) {
    const n = m.pick(m.tagged("G"));
    return [`${s.ru} не ${s.past(["знал", "знала", "знали"])}, где ${n.ru.nom}.`,
      `${s.gr} δε~ ${isWe(s.p) ? "ξέρ" : "ήξερ"}${PAST[s.p]} πού είναι ${n.art("nom")}.`];
  }
  const w = m.pick([["был кашель", "βήχα"], ["был насморк", "συνάχι"], ["была температура", "πυρετό"], ["был грипп", "γρίπη"]]);
  const p = m.pick([0, 1, 3, 4]);
  return [`Вчера ${U_WHOM[p]} ${w[0]}.`, `Χθες ${HAD[p]} ${w[1]}.`];
});

topic("colours", 22, "Прилагательные: цвет", m => {
  const n = m.pick(m.tagged("C")), ps = m.pick(POSS), c = m.pick(COLORS);
  const ru = `${ps[GI[n.rg]]} ${n.ru.nom}`, gr = withPossessive(n.art("nom"), ps[4]), adj = c[4 + "mfn".indexOf(n.g)];
  return m.chance(0.5)
    ? [`Какого цвета ${ru}? ${c[3]}.`, `Τι χρώμα είναι ${gr}; Είναι ${adj}.`]
    : [`${ru} — ${c[GI[n.rg]]}.`, `${gr} είναι ${adj}.`];
});
topic("all_day", 22, "Όλος, όλη, όλο", m => {
  const { v, o } = m.act(), s = m.subject(o.key);
  const t = m.pick([["всё утро", "όλο το πρωί"], ["весь вечер", "όλο το βράδυ"], ["всю неделю", "όλη την εβδομάδα"], ["весь день", "όλη την ημέρα"]]);
  return [`${t[0]} ${s.ru} ${s.past(v.ipf.past)} ${o.ru}.`, `${t[1]} ${s.gr} ${v.imperfect(s.p)} ${o.gr}.`];
});

topic("indefinite", 23, "Неопределённый артикль", m => {
  const n = m.pick(m.tagged("S").filter(x => !x.tags.has("N") && x.key !== "γιαγιά" && x.key !== "παππούς")), p = m.place("I");
  const one = n.rg === "f" ? "одна" : "один", who = `${INDEF[n.g].nom} ${n.gr.nom}`;
  return m.chance(0.5)
    ? [`${one} ${n.ru.nom} входит ${p.to}.`, `${who} μπαίνει ${p.se}.`]
    : [`${one} ${n.ru.nom} выходит ${p.from}.`, `${who} βγαίνει από ${p.acc}.`];
});
topic("numerals", 23, "Числительные по родам: три, четыре", m => {
  const n = m.pick(m.tagged("S", "pnom")), k = m.pick([0, 1]), p = m.place();
  const gr = [["τρεις", "τρία"], ["τέσσερις", "τέσσερα"]][k][n.g === "n" ? 1 : 0];
  const collective = { παιδί: "детей", κύριος: "господ", εργάτης: "рабочих" }[n.key];
  const ru = collective ? `${["трое", "четверо"][k]} ${collective}`
    : `${["три", "четыре"][k]} ${n.key === "κυρία" ? "дамы" : n.ru.gen}`;
  return [`${p.where} ${ru}.`, `${p.se} είναι ${gr} ${n.gr.pnom}.`];
});
topic("years_ago", 23, "Πριν … χρόνια (столько лет назад)", m => {
  const s = m.subject(), c = m.pick(CITIES);
  const t = m.pick([["год назад", "πριν ένα χρόνο"], ["два года назад", "πριν δύο χρόνια"], ["три года назад", "πριν τρία χρόνια"],
    ["пять лет назад", "πριν πέντε χρόνια"], ["полгода назад", "πριν μισό χρόνο"], ["десять лет назад", "πριν δέκα χρόνια"]]);
  return m.chance(0.5)
    ? [`${t[0]} ${s.ru} ${s.past(WAS)} ${c[0]}.`, `${t[1]} ${s.gr} ${BE_PAST[s.p]} ${c[1]}.`]
    : [`${t[0]} ${s.ru} ${s.past(["жил", "жила", "жили"])} ${c[0]}.`, `${t[1]} ${s.gr} ${isWe(s.p) ? "μέν" : "έμεν"}${PAST[s.p]} ${c[1]}.`];
});
topic("object_pronoun", 23, "Местоимения-дополнения: τον, την, το", m => {
  const n = m.pick(m.tagged("S", "acc"));
  const ru = n.rg === "f" ? "её" : "его", gr = { m: "τον", f: "τη~", n: "το" }[n.g];
  const [q, a] = m.pick([[["Ты знаешь", "Ξέρεις"], ["я", "ξέρω", "знаю"]], [["Вы знаете", "Ξέρετε"], ["мы", "ξέρουμε", "знаем"]]]);
  return m.chance(0.5)
    ? [`${q[0]} ${n.ru.acc}? Нет, ${a[0]} ${ru} не ${a[2]}.`, `${q[1]} ${n.art("acc")}; Όχι, δε~ ${gr} ${a[1]}.`]
    : [`${q[0]} ${n.ru.acc}? Да, ${a[0]} ${ru} ${a[2]}.`, `${q[1]} ${n.art("acc")}; Ναι, ${gr} ${a[1]}.`];
});

const aorist = lesson => m => {
  const { v, o } = m.act(x => x.aorLesson === lesson), s = m.subject(o.key), t = m.pick([...PASTS, ["", ""]]), n = m.neg();
  return [`${t[0]} ${s.ru} ${n[0]}${s.past(v.pf.past)} ${o.ru}.`, `${t[1]} ${s.gr} ${n[1]}${v.aorist(s.p)} ${o.gr}.`];
};
topic("aorist_s", 24, "Αόριστος на -σα: что я сделал", aorist(24));
topic("adjective_acc", 24, "Прилагательные в винительном падеже", m => {
  const n = m.pick(m.tagged("W", "acc")), a = m.pick(ADJ.filter(x => x[0] <= m.lesson)), s = m.subject();
  const ru = `${a[1 + GI[n.rg]]} ${n.ru.acc}`, gr = `${INDEF[n.g].acc} ${a[4 + "mfn".indexOf(n.g)]} ${n.gr.acc}`;
  return m.chance(0.5) ? [`${s.ru} ${WANT[s.p]} ${ru}.`, `${s.gr} θέλ${PRES[s.p]} ${gr}.`]
    : [`${s.ru} ${["вижу", "видишь", "видит", "видим", "видите", "видят"][s.p]} ${ru}.`, `${s.gr} βλέπ${PRES[s.p]} ${gr}.`];
});

topic("want_that", 25, "Θέλω να …: хочу, чтобы …", m => {
  const p1 = m.pick([0, 1, 3, 4]), past = m.chance(0.35), same = m.chance(0.4), place = m.place("T");
  const p2 = same ? p1 : m.pick([0, 1, 2, 3, 4, 5].filter(x => x % 3 !== p1 % 3));
  const s1 = new Subj(p1), s2 = p2 === 2 || p2 === 5 ? new Subj(p2, m.person(p2 === 5)) : new Subj(p2);
  const ru = past ? s1.past(WANTED) : WANT[p1];
  const gr = past ? (isWe(p1) ? "θέλ" : "ήθελ") + PAST[p1] : "θέλ" + PRES[p1];
  return same ? [`${s1.ru} ${ru} пойти ${place.to}.`, `${gr} να ${PAO[p1]} ${place.se}.`]
    : [`${s1.ru} ${ru}, чтобы ${s2.ru} ${s2.past(["пошёл", "пошла", "пошли"])} ${place.to}.`, `${gr} να ${PAO[p2]} ${s2.gr} ${place.se}.`];
});

topic("genitive_i", 26, "Родительный падеж, ср. род на -ι", m => {
  const kids = ["παιδί", "αγόρι", "κορίτσι"], owner = m.nouns[m.pick(kids)];
  const x = m.pick(m.tagged("E").filter(n => !kids.includes(n.key))), c = m.chance(0.3) ? "pgen" : "gen";
  const on = m.pick([["на стуле", "πάνω στην καρέκλα"], ["под столом", "κάτω από το τραπέζι"], ["в комнате", "στο δωμάτιο"], ["на столе", "πάνω στο τραπέζι"]]);
  return m.chance(0.5)
    ? [`${x.ru.nom} ${owner.ru[c]} ${{ m: "был", f: "была", n: "было" }[x.rg]} ${on[0]}.`, `${x.art("nom")} ${owner.art(c)} ήταν ${on[1]}.`]
    : [`${x.ru.nom} ${owner.ru[c]} ${on[0]}.`, `${x.art("nom")} ${owner.art(c)} είναι ${on[1]}.`];
});
topic("how_often", 26, "Как часто: πολλές / μερικές φορές, καμιά φορά", m => {
  const { v, o } = m.act(), s = m.subject(o.key);
  const t = m.pick([["часто (много раз)", "πολλές φορές"], ["иногда (довольно часто)", "μερικές φορές"], ["иногда (временами)", "καμιά φορά"],
    ["обычно", "συνήθως"], ["почти всегда", "σχεδόν πάντα"]]);
  return [`${t[0]} ${s.ru} ${v.ipf.pres[s.p]} ${o.ru}.`, `${t[1]} ${s.gr} ${v.present(s.p)} ${o.gr}.`];
});

topic("aorist_ps", 27, "Αόριστος на -ψα", aorist(27));
topic("nations", 27, "Национальности и профессии", m => {
  const fem = m.chance(0.5);
  const [a, b] = shuffle(fem
    ? [["русская", "Ρωσίδα"], ["гречанка", "Ελληνίδα"], ["украинка", "Ουκρανή"], ["итальянка", "Ιταλίδα"], ["испанка", "Ισπανίδα"], ["француженка", "Γαλλίδα"], ["немка", "Γερμανίδα"], ["англичанка", "Αγγλίδα"]]
    : [["русский", "Ρώσος"], ["грек", "Έλληνας"], ["украинец", "Ουκρανός"], ["итальянец", "Ιταλός"], ["испанец", "Ισπανός"], ["француз", "Γάλλος"], ["немец", "Γερμανός"], ["англичанин", "Άγγλος"]], m.rng);
  const j = m.pick(fem
    ? [["официантка", "η σερβιτόρα"], ["певица", "η τραγουδίστρια"], ["медсестра", "η νοσοκόμα"], ["студентка", "η φοιτήτρια"]]
    : [["официант", "ο σερβιτόρος"], ["певец", "ο τραγουδιστής"], ["водитель", "ο οδηγός"], ["адвокат", "ο δικηγόρος"], ["врач", "ο γιατρός"]]);
  return [`${j[0]} — ${a[0]}? Нет, ${fem ? "она" : "он"} ${b[0]}.`, `${j[1]} είναι ${a[1]}; Όχι, είναι ${b[1]}.`];
});

topic("must_go", 28, "Πρέπει να / έπρεπε να + πάω", m => {
  const p = m.place("T"), i = m.pick([0, 1, 3, 4]), n = m.neg();
  const go = n[0] ? "идти" : "пойти";
  if (m.chance(0.5)) {
    const t = m.pick([["завтра", "αύριο"], ["послезавтра", "μεθαύριο"], ["сегодня", "σήμερα"]]);
    return [`${t[0]} ${DAT[i]} ${n[0]}нужно ${go} ${p.to}.`, `${t[1]} ${n[1]}πρέπει να ${PAO[i]} ${p.se}.`];
  }
  const t = m.pick([["вчера", "χθες"], ["позавчера", "προχθές"]]);
  return [`${t[0]} ${DAT[i]} ${n[0]}нужно было ${go} ${p.to}.`, `${t[1]} ${n[1]}έπρεπε να ${PAO[i]} ${p.se}.`];
});
topic("subjunctive", 28, "Υποτακτική Αορίστου: να γράψω", m => {
  const { v, o } = m.act(hasAorist), i = m.pick([0, 1, 3, 4]), t = m.pick([["сегодня", "σήμερα"], ["завтра", "αύριο"], ["", ""]]);
  return m.chance(0.5)
    ? [`${t[0]} ${RU_PRON[i]} ${WANT[i]} ${v.pf.inf} ${o.ru}.`, `${t[1]} θέλ${PRES[i]} να ${v.subj(i)} ${o.gr}.`]
    : [`${t[0]} ${DAT[i]} нужно ${v.pf.inf} ${o.ru}.`, `${t[1]} πρέπει να ${v.subj(i)} ${o.gr}.`];
});

topic("imperative_aorist", 29, "Повелительное наклонение (Προστακτική Αορίστου)", m => {
  const { v, o } = m.act(hasImper), pl = m.pick([0, 1]), gr = [v.impS, v.impP][pl];
  return m.chance(0.3)
    ? [`Пожалуйста, ${v.pf.imper[pl]} ${o.ru}!`, `${pl ? "Σας" : "Σε"} παρακαλώ, ${gr} ${o.gr}!`]
    : [`${v.pf.imper[pl]} ${o.ru}!`, `${gr} ${o.gr}!`];
});
topic("imperative_present", 29, "Повелительное наклонение (Προστακτική Ενεστώτα): регулярно", m => {
  const { v, o } = m.act(x => hasImper(x) && x.key !== "ταΐζω"), pl = m.pick([0, 1]);
  const t = m.pick([["каждый день", "κάθε μέρα"], ["каждое утро", "κάθε πρωί"], ["каждый вечер", "κάθε βράδυ"]]);
  return [`${v.ipf.imper[pl]} ${o.ru} ${t[0]}!`, `${v.imperPresent(pl)} ${o.gr} ${t[1]}!`];
});
topic("prohibition", 29, "Запрет: μη(ν) + Υποτακτική", m => {
  const { v, o } = m.act(hasImper), pl = m.pick([0, 1]);
  return [`Не ${v.ipf.imper[pl]} ${o.ru}! (один раз)`, `Μη~ ${v.subj(pl ? 4 : 1)} ${o.gr}!`];
});

topic("likes", 30, "Μου αρέσει / μου άρεσε", m => {
  const d = m.pick(DATIVE), { n, ru, gr } = m.owned(d[1]), ng = m.neg();
  if (m.chance(0.35)) return [`${d[0]} ${ng[0]}${{ m: "понравился", f: "понравилась", n: "понравилось" }[n.rg]} ${ru}.`, `${ng[1]}${d[1]} άρεσε ${gr}.`];
  const q = m.chance(0.4);
  return [`${d[0]} ${ng[0]}нравится ${ru}${q ? "?" : "."}`, `${ng[1]}${d[1]} αρέσει ${gr}${q ? ";" : "."}`];
});
topic("saw_heard", 30, "Βλέπω – είδα, ακούω – άκουσα", m => {
  const n = m.person(), s = m.subject(n.key), ng = m.neg();
  if (m.chance(0.6)) {
    const w = m.pick([["на остановке", "στη στάση"], ["в школе", "στο σχολείο"], ["на площади", "στην πλατεία"], ["в театре", "στο θέατρο"]]);
    return [`${s.ru} ${ng[0]}${s.past(["увидел", "увидела", "увидели"])} ${n.ru.acc} ${w[0]}.`, `${s.gr} ${ng[1]}είδ${PAST[s.p]} ${n.art("acc")} ${w[1]}.`];
  }
  return [`${s.ru} ${ng[0]}${s.past(["услышал", "услышала", "услышали"])} ${n.ru.acc}.`, `${s.gr} ${ng[1]}${isWe(s.p) ? "ακούσ" : "άκουσ"}${PAST[s.p]} ${n.art("acc")}.`];
});

topic("aorist_x", 31, "Αόριστος на -ξα", aorist(31));
topic("clock_exact", 31, "Который час? (ровно)", m => {
  const h = m.pick(HOURS);
  return h[0] === "1" ? ["Который час? Час дня.", "Τι ώρα είναι; Είναι μία το μεσημέρι."]
    : [`Который час? ${h[1]} ${h[3]} ${h[4]}.`, `Τι ώρα είναι; Είναι ${h[2]} η ώρα ${h[5]}.`];
});

topic("future_simple", 32, "Будущее разовое (Στιγμιαίος Μέλλοντας)", m => {
  const { v, o } = m.act(hasAorist), s = m.subject(o.key), n = m.neg();
  const t = m.pick([["завтра", "αύριο"], ["послезавтра", "μεθαύριο"], ["сегодня вечером", "απόψε"], ["вскоре", "σε λίγο"]]);
  return [`${t[0]} ${s.ru} ${n[0]}${v.pf.pres[s.p]} ${o.ru}.`, `${t[1]} ${s.gr} ${n[1]}θα ${v.subj(s.p)} ${o.gr}.`];
});
topic("clock_minutes", 32, "Часы: και / παρά", m => {
  const h = m.pick(HOURS);
  if (m.chance(0.5)) {
    const a = m.pick(MIN_ADD);
    return [`Сейчас ${h[0]}:${a[0]} ${h[4]}.`, `Είναι ${h[2]} και ${a[1]} ${h[5]}.`];
  }
  const a = m.pick(MIN_SUB);
  return [`Сейчас без ${a[0]} минут ${h[0]} ${h[4]}.`, `Είναι ${h[2]} παρά ${a[1]} ${h[5]}.`];
});
topic("at_what_time", 32, "Во сколько? (στις … η ώρα)", m => {
  const h = m.pick(HOURS), e = m.pick([["начинается", "урок", "αρχίζει", "το μάθημα"], ["заканчивается", "фильм", "τελειώνει", "η ταινία"],
    ["начинается", "концерт", "αρχίζει", "η συναυλία"]]);
  const at = h[0] === "1" ? ["в час дня", "στη μία η ώρα το μεσημέρι"] : [`в ${h[1]} ${h[3]} ${h[4]}`, `στις ${h[2]} η ώρα ${h[5]}`];
  return [`Во сколько ${e[0]} ${e[1]}? ${e[1]} ${e[0]} ${at[0]}.`, `Τι ώρα ${e[2]} ${e[3]}; ${e[3]} ${e[2]} ${at[1]}.`];
});
topic("likes_plural", 32, "Μου αρέσουν (множественное число)", m => {
  const d = m.pick(DATIVE), n = m.pick(m.tagged("K", "pnom")), ng = m.neg(), q = m.chance(0.4);
  return [`${d[0]} ${ng[0]}нравятся ${n.ru.pnom}${q ? "?" : "."}`, `${ng[1]}${d[1]} αρέσουν ${n.art("pnom")}${q ? ";" : "."}`];
});

// ---------------------------------------------------------------- подбор захода
// Темы урока; если у нового урока своих тем ещё нет — все пройденные
export function topicsFor(lesson, upto) {
  const exact = Object.keys(TOPICS).filter(k => TOPICS[k].lesson === lesson);
  return exact.length && !upto ? exact : Object.keys(TOPICS).filter(k => TOPICS[k].lesson <= lesson);
}

// Треть — предложения из конспекта, остальное составляется. Слабые темы чаще
export function buildSentences(lib, files, progress, lesson, upto, size, rng = Math.random) {
  const cards = buildSession(select(lib.sentences, lesson, upto), progress, Math.round(size / 3), rng);
  const maker = new Maker(files, lesson, rng), seen = new Set(cards.map(c => c.gr));
  const fill = names => {
    const weights = names.map(n => 1 + weakness(progress.get("g:" + n)));
    const sum = weights.reduce((x, y) => x + y, 0);
    for (let tries = 0; names.length && cards.length < size && tries < size * 30; tries++) {
      let x = rng() * sum, k = 0;
      while (k < names.length - 1 && (x -= weights[k]) > 0) k++;
      const c = maker.make(names[k]);
      if (!seen.has(c.gr)) { seen.add(c.gr); cards.push(c); }
    }
  };
  fill(topicsFor(lesson, upto));
  fill(topicsFor(lesson, true)); // своих предложений не хватило — добираем из пройденного
  return shuffle(cards, rng);
}

"""Добавить слова из тетради (записи на уроках) в words.txt, раздел «-- записи».

Вход — текстовый файл:  == урок  /  греческий | русский
Слово уже в этом или более раннем уроке — пропускается; в более позднем — повторяется в этом
(прогресс у слова общий); только в таблицах — переносится из таблицы; иначе добавляется.
Запуск:  python tools/add_notes.py файл
"""
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
WORDS = Path(__file__).resolve().parent.parent / "docs/data/words.txt"


def head(g):
    g = g.split("–")[0].split(",")[0].split("(")[0].strip()
    g = re.sub(r"^(ο/η|ο|η|το|οι|τα|τον|την|τη) ", "", g)
    return re.sub(r"[!;…. ]+$", "", g).strip().lower()


def section_end(lines, name):
    """Номер строки, перед которой вставлять слово раздела; раздел создаётся при отсутствии."""
    if f"-- {name}" not in lines:
        while lines and not lines[-1].strip():
            lines.pop()
        lines.append(f"-- {name}")
        return len(lines)
    i = lines.index(f"-- {name}") + 1
    while i < len(lines) and "|" in lines[i]:
        i += 1
    return i


parts = [p.rstrip("\n").split("\n") for p in re.split(r"(?m)^(?=== \d+)", WORDS.read_text(encoding="utf-8"))]
lesson_of = {int(m.group(1)): p for p in parts if (m := re.match(r"== (\d+)", p[0]))}
where = {}  # слово → [(урок, раздел, строка)]
for n, p in lesson_of.items():
    sec = ""
    for l in p:
        if l.startswith("--"):
            sec = l.strip("- ")
        elif "|" in l and not l.startswith("#"):
            where.setdefault(head(l.split("|")[0]), []).append((n, sec, l))

n = None
for raw in Path(sys.argv[1]).read_text(encoding="utf-8").split("\n"):
    l = raw.strip()
    if l.startswith("=="):
        n = int(l.strip("= "))
    if n is None or "|" not in l:
        continue
    h = head(l.split("|")[0])
    found = where.get(h, [])
    program = [f for f in found if f[1] != "таблицы"]
    if program and min(f[0] for f in program) > n:
        l = program[0][2]
        p = lesson_of[n]
        p.insert(section_end(p, "записи"), l)
        where[h].append((n, "записи", l))
        print(f"повторено  {n}: {l}   (впервые было в уроке {program[0][0]})")
        continue
    if program:
        print(f"уже есть   {n}: {l}   ← урок {program[0][0]}: {program[0][2]}")
        continue
    p = lesson_of[n]
    if found:
        src, _, old = found[0]
        lesson_of[src].remove(old)
        l = old  # греческий текст не меняем: он ключ прогресса
        print(f"из таблицы {n}: {l}   (была в уроке {src})")
    else:
        print(f"добавлено  {n}: {l}")
    p.insert(section_end(p, "записи"), l)
    where[h] = [(n, "записи", l)]

out = []
for p in parts:
    p = [x for i, x in enumerate(p) if not (x == "-- таблицы" and (i + 1 == len(p) or "|" not in p[i + 1]))]
    while p and not p[-1].strip():
        p.pop()
    out.append("\n".join(p))
WORDS.write_text("\n\n".join(out) + "\n", encoding="utf-8", newline="\n")

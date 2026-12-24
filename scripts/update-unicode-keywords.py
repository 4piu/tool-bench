"""Build the Unicode search keyword indexes from pinned Unicode and CLDR data."""

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from functools import cache
import gzip
import html
import io
import json
from pathlib import Path
import re
import unicodedata
from urllib.request import urlopen
import xml.etree.ElementTree as ET
from zipfile import ZipFile

from unicode_romanization import icu_functions, romanize, transliterator


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src/tools/unicode/data"
CLDR = "1b98531561a28455c66522b7fdff24718433472a"  # CLDR 49.1
ORACC = "9b5f358c29636a3c23c505e19a2f58dd2e9687ef"
XML_ENTITIES = "2e5be48097319a2210cdfd19ea2da55586483f80"
LOCALES = ("en", "es", "fr", "ru", "zh", "ar")
ROMAJI = {
    "si": ("shi",), "ti": ("chi",), "tu": ("tsu",), "hu": ("fu",),
    "zi": ("ji",), "di": ("ji", "dji"), "du": ("zu", "dzu"), "wo": ("o",),
}
TONES = {"\u0304": 1, "\u0301": 2, "\u030c": 3, "\u0300": 4}
HAN_GLUE_WORDS = {"a", "an", "and", "as", "at", "by", "for", "from", "in", "is", "of", "on", "or", "the", "to", "with"}
HAN_FIELDS = {
    "kDefinition": "definition", "kMandarin": "mandarin", "kCantonese": "cantonese",
    "kJapanese": "japanese", "kJapaneseKun": "japaneseKun", "kJapaneseOn": "japaneseOn",
    "kHangul": "korean", "kKorean": "koreanYale", "kVietnamese": "vietnamese",
}
EGYPTIAN_FIELDS = {
    "kEH_Desc": "signDescription", "kEH_Func": "signFunction", "kEH_FVal": "signReading",
    "kEH_UniK": "signCatalog", "kEH_HG": "signCatalog", "kEH_JSesh": "signCatalog", "kEH_Cat": "signCatalog",
}


def download(url):
    with urlopen(url, timeout=30) as response:
        return response.read()


def normalize(value):
    value = unicodedata.normalize("NFKC", value).lower()
    # Match the browser's Latin accent folding while preserving non-Latin marks.
    value = "".join(
        "".join(mark for mark in unicodedata.normalize("NFD", char)
                if not unicodedata.category(mark).startswith("M"))
        if "LATIN" in unicodedata.name(char, "") else char for char in value
    )
    return " ".join("".join(
        char if unicodedata.category(char)[0] in "LNM" else " " for char in value
    ).split())


class Index:
    def __init__(self):
        self.rows = []
        self.terms = defaultdict(list)

    def add(self, point, label, kind, priority, aliases=()):
        terms = set()
        for phrase in (label, *aliases):
            key = normalize(phrase)
            if key:
                terms.add(key)
                terms.update(key.split())
        if not terms:
            return
        index = len(self.rows)
        self.rows.append([point, label, kind, priority])
        for term in terms:
            self.terms[term].append(index)

    def save(self, name, compressed=False):
        terms = sorted(self.terms.items(), key=lambda item: item[0].encode("utf-16-be"))
        suffix = "json.gz" if compressed else "json"
        path = OUT / f"keywords-{name}.{suffix}"
        payload = (json.dumps({"rows": self.rows, "terms": terms}, ensure_ascii=False,
                              separators=(",", ":")) + "\n").encode("utf-8")
        path.write_bytes(gzip.compress(payload, compresslevel=6, mtime=0) if compressed else payload)
        print(f"{name}: {len(self.rows):,} entries, {path.stat().st_size:,} bytes")


class ShardedIndex:
    def __init__(self):
        self.indexes = defaultdict(Index)

    def add(self, point, label, kind, priority, aliases=()):
        buckets = {han_bucket(word) for phrase in (label, *aliases) for word in normalize(phrase).split()
                   if kind not in ("signDescription", "signFunction") or word not in HAN_GLUE_WORDS}
        for bucket in buckets:
            self.indexes[bucket].add(point, label, kind, priority, aliases)

    def save(self, name):
        for bucket, index in sorted(self.indexes.items()):
            index.save(f"{name}-{bucket}", compressed=True)
        for previous in OUT.glob(f"keywords-{name}*.json.gz"):
            if previous.name.removeprefix(f"keywords-{name}-").removesuffix(".json.gz") not in self.indexes:
                previous.unlink()


def save_details(name, rows):
    path = OUT / f"details-{name}.json.gz"
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    path.write_bytes(gzip.compress(payload, compresslevel=6, mtime=0))


def save_detail_packs(name, details):
    packs = defaultdict(dict)
    for point, fields in sorted(details.items()):
        packs[point // 2048][point] = fields
    for pack, rows in packs.items():
        save_details(f"{name}-{pack:x}", rows)
    for previous in OUT.glob(f"details-{name}-*.json.gz"):
        suffix = previous.name.removeprefix(f"details-{name}-").removesuffix(".json.gz")
        if re.fullmatch("[0-9a-f]+", suffix) and int(suffix, 16) not in packs:
            previous.unlink()


def add_detail(details, point, field, text):
    values = details[point].setdefault(field, [])
    if text and text not in values:
        values.append(text)


def detail_ranges(points):
    ranges = []
    for point in sorted(points):
        if ranges and ranges[-1][1] + 1 == point:
            ranges[-1][1] = point
        else:
            ranges.append([point, point])
    return ranges


def emoji_index(locale, points):
    names = {}
    tags = {}
    for folder in ("annotationsDerived", "annotations"):
        url = f"https://raw.githubusercontent.com/unicode-org/cldr/{CLDR}/common/{folder}/{locale}.xml"
        for entry in ET.fromstring(download(url)).iterfind("./annotations/annotation"):
            text = (entry.text or "").strip()
            glyph = entry.get("cp", "").removesuffix("\ufe0f")
            if len(glyph) != 1 or ord(glyph) not in points or text in ("", "↑↑↑"):
                continue
            if entry.get("type") == "tts":
                names[ord(glyph)] = text
            else:
                tags[ord(glyph)] = tuple(tag.strip() for tag in text.split("|"))
    index = Index()
    for point, name in sorted(names.items()):
        index.add(point, name, "emoji", 0, tags.get(point, ()))
    if not names:
        raise ValueError(f"Missing CLDR annotations for {locale}")
    index.save(f"emoji-{locale}")
    save_details(f"emoji-{locale}", {
        point: {"emojiName": [name], "emojiKeywords": list(dict.fromkeys(tags.get(point, ())))}
        for point, name in sorted(names.items())
    })


def kana_index(names):
    index = Index()
    details = {}
    for first, last, name, _ in names:
        if first != last:
            continue
        match = re.fullmatch(r"(HIRAGANA|KATAKANA) LETTER (SMALL )?([A-Z]+)", name)
        if not match:
            continue
        script, small, syllable = match.groups()
        syllable = syllable.lower()
        options = (*ROMAJI.get(syllable, ()), syllable)
        prefix = "small " if small else ""
        readings = [prefix + option for option in options]
        index.add(first, readings[0], "reading", 0,
                  (*readings[1:], *(f"{script.lower()} {reading}" for reading in readings)))
        details[first] = {"kana": readings}
    index.save("kana")
    save_details("kana", details)
    return details.keys()


def unihan_fields(archive, filename):
    for line in archive.read(filename).decode("utf-8").splitlines():
        if line and not line.startswith("#"):
            point, prop, text = line.split("\t", 2)
            yield int(point[2:], 16), prop, text


def mandarin_aliases(reading):
    decomposed = unicodedata.normalize("NFD", reading)
    tone = next((TONES[char] for char in decomposed if char in TONES), 5)
    # Accept the common v input spelling for pinyin written with an umlaut.
    base = normalize(reading)
    aliases = [f"{base}{tone}"]
    if "\u0308" in decomposed:
        ascii_umlaut = normalize(decomposed.replace("u\u0308", "v"))
        aliases.extend((ascii_umlaut, f"{ascii_umlaut}{tone}"))
    return aliases


def han_bucket(word):
    initial = word[0]
    if "a" <= initial <= "z":
        # Group by the second letter so a two-letter prefix needs just one pack.
        next_char = word[1:2]
        group = (ord(next_char) - ord("a")) // 7 if next_char and "a" <= next_char <= "z" else 4
        return f"{initial}-{group}"
    if 0x3040 <= ord(initial) <= 0x30FF:
        return f"kana-{ord(initial) // 16:x}"
    if 0xac00 <= ord(initial) <= 0xd7a3:
        return f"hangul-{ord(initial) // 256:x}"
    return "other"


def han_index(version):
    indexes = defaultdict(Index)
    details = defaultdict(dict)

    def add(point, text, kind, priority, aliases=()):
        buckets = {han_bucket(word) for phrase in (text, *aliases) for word in normalize(phrase).split()
                   if kind != "definition" or word not in HAN_GLUE_WORDS}
        for bucket in buckets:
            indexes[bucket].add(point, text, kind, priority, aliases)

    contents = download(f"https://www.unicode.org/Public/{version}/ucd/Unihan.zip")
    with ZipFile(io.BytesIO(contents)) as archive, transliterator(icu_functions(), "Hangul-Latin") as korean_latin:
        romanize_hangul = cache(korean_latin)
        common = {point for point, prop, _ in unihan_fields(archive, "Unihan_DictionaryLikeData.txt")
                  if prop == "kUnihanCore2020"}
        for point, prop, text in unihan_fields(archive, "Unihan_Readings.txt"):
            if prop in HAN_FIELDS:
                values = [text] if prop == "kDefinition" else [word.split(":", 1)[0] for word in text.lower().split()]
                details[point][HAN_FIELDS[prop]] = list(dict.fromkeys(values))
            priority = 0 if point in common else 1
            if prop == "kDefinition":
                add(point, text, "definition", priority, re.split(r"[,;]", text))
            elif prop in HAN_FIELDS:
                for reading in details[point][HAN_FIELDS[prop]]:
                    aliases = mandarin_aliases(reading) if prop == "kMandarin" else (
                        (romanize_hangul(reading),) if prop == "kHangul" and len(reading) == 1 else ()
                    )
                    if prop == "kHangul" and aliases and aliases[0] != reading:
                        add_detail(details, point, "koreanLatin", aliases[0])
                    add(point, reading.lower(), "reading", priority, aliases)
        shapes = defaultdict(lambda: [[], []])
        for point, prop, text in unihan_fields(archive, "Unihan_IRGSources.txt"):
            if prop == "kRSUnicode":
                values = re.findall(r"(\d+)'*\.-?\d+", text)
                shapes[point][0] = sorted(set(map(int, values)))
                details[point]["hanRadical"] = [f"{int(value)} {chr(0x2f00 + int(value) - 1)}" for value in shapes[point][0]]
            if prop == "kTotalStrokes":
                shapes[point][1] = sorted(set(map(int, text.split())))
                details[point]["totalStrokes"] = list(map(str, shapes[point][1]))
        save_details("han-browse", [[point, *shape] for point, shape in sorted(shapes.items())])
        options = defaultdict(set)
        for radicals, strokes in shapes.values():
            for radical in [0, *radicals]:
                options[radical].update(strokes)
        (OUT / "han-browse-options.json").write_text(
            json.dumps({radical: sorted(strokes) for radical, strokes in sorted(options.items())}, separators=(",", ":")) + "\n",
            encoding="utf-8", newline="\n")
    for bucket, index in sorted(indexes.items()):
        index.save(f"han-{bucket}", compressed=True)
    for previous in OUT.glob("keywords-han-*.json.gz"):
        bucket = previous.name.removeprefix("keywords-han-").removesuffix(".json.gz")
        if bucket not in indexes:
            previous.unlink()

    save_detail_packs("han", details)
    return details.keys()


def names_list(source, assigned, index, details):
    point = None
    for line in source.splitlines():
        if match := re.match(r"^([0-9A-F]{4,6})\t", line):
            point = int(match[1], 16)
        elif not line.startswith("\t"):
            point = None
        elif point in assigned and line.startswith("\t= "):
            for alias in re.split(r", (?![^()]*\))", line[3:]):
                alias = alias.strip()
                add_detail(details, point, "chartAliases", alias)
                index.add(point, alias, "chartAlias", 0)
        elif point in assigned and line.startswith("\tx "):
            match = re.match(r"(?:\(.* - )?([0-9A-F]{4,6})\b", line[3:])
            if match and (related := int(match[1], 16)) in assigned and related != point:
                add_detail(details, point, "related", f"U+{related:04X}")


def oracc_signs(source, assigned, index, details):
    fields = {"@sign": "oraccName", "@form": "oraccName", "@v": "oraccReading", "@list": "oraccCatalog"}
    point = None
    entry = []

    def save():
        if point not in assigned:
            return
        for kind, value in dict.fromkeys(entry):
            add_detail(details, point, kind, value)
            aliases = (value.replace("š", "sh").replace("ṭ", "t").replace("ŋ", "ng").replace("ḫ", "h"),)
            index.add(point, value, kind, 0, aliases)

    for line in source.splitlines():
        words = line.split(maxsplit=1)
        if not words:
            continue
        key, *value = words
        if key in ("@sign", "@form", "@end", "@@"):
            save()
            point = None
            entry = []
        if key == "@ucun" and value and len(value[0]) == 1:
            point = ord(value[0])
        elif key in fields and value:
            term = value[0].split()[0]
            if term != "x" and not term.startswith("U+"):
                entry.append((fields[key], term))
    save()


def reference_index(version, assigned):
    base = f"https://www.unicode.org/Public/{version}/ucd"
    index = ShardedIndex()
    details = defaultdict(dict)
    names_list(download(f"{base}/NamesList.txt").decode("utf-8"), assigned, index, details)
    entities = download(f"https://raw.githubusercontent.com/w3c/xml-entities/{XML_ENTITIES}/docs/2007/htmlmathml-f.ent").decode("utf-8")
    for name, value in re.findall(r'<!ENTITY\s+(\w+)\s+"([^"]+)"', entities):
        glyph = html.unescape(html.unescape(value))
        if len(glyph) == 1 and (point := ord(glyph)) in assigned:
            label = f"&{name};"
            add_detail(details, point, "entities", label)
            index.add(point, label, "entity", 0)
    for line in download(f"{base}/Unikemet.txt").decode("utf-8").splitlines():
        if not line.startswith("U+"):
            continue
        code, prop, value = line.split("\t", 2)
        point = int(code[2:], 16)
        if point in assigned and (field := EGYPTIAN_FIELDS.get(prop)):
            for label in value.split("|") if field == "signReading" else [value]:
                label = label.strip()
                add_detail(details, point, field, label)
                index.add(point, label, field, 0, (label.replace("-", ""),))
    oracc_signs(download(f"https://raw.githubusercontent.com/oracc/osl/{ORACC}/00lib/osl.asl").decode("utf-8"),
                assigned, index, details)
    index.save("reference")
    return details


def romanization_index(data):
    index = ShardedIndex()
    details = defaultdict(dict)
    letters = {point for first, last, _, category in data["names"] if category.startswith(("L", "M"))
               for point in range(first, last + 1)}
    for point, script, transform, reading in romanize(data["scripts"], letters):
        aliases = (f"{script} {reading}",) if script != "Hangul" else ()
        index.add(point, reading, "romanization", 0, aliases)
        add_detail(details, point, "romanization", reading)
        add_detail(details, point, "transliterationSystem", transform)
    index.save("romanization")
    return details


if __name__ == "__main__":
    data = json.loads((OUT / "unicode.json").read_text(encoding="utf-8"))
    points = {point for first, last in data["emoji"] for point in range(first, last + 1)}
    assigned = {point for first, last, *_ in data["names"] for point in range(first, last + 1)}
    kana_points = kana_index(data["names"])
    with ThreadPoolExecutor() as executor:
        jobs = [executor.submit(emoji_index, locale, points) for locale in LOCALES]
        han_job = executor.submit(han_index, data["version"])
        reference_job = executor.submit(reference_index, data["version"], assigned)
        romanization_job = executor.submit(romanization_index, data)
        for job in jobs:
            job.result()
        han_points = han_job.result()
        reference = reference_job.result()
        for point, fields in romanization_job.result().items():
            reference[point].update(fields)
        save_detail_packs("reference", reference)
    (OUT / "details-coverage.json").write_text(
        json.dumps(detail_ranges(set(kana_points) | set(han_points) | reference.keys()), separators=(",", ":")) + "\n",
        encoding="utf-8", newline="\n"
    )
    license_url = f"https://raw.githubusercontent.com/unicode-org/cldr/{CLDR}/LICENSE"
    (ROOT / "public/licenses/cldr-keywords.txt").write_bytes(download(license_url))
    (ROOT / "public/licenses/unicode-search-sources.txt").write_text(
        f"Unicode {data['version']} NamesList, Unikemet, and Unihan. See unicode.txt.\n"
        "ICU script-to-Latin transforms based on CLDR. See cldr-keywords.txt.\n"
        f"Oracc Sign List, CC0 1.0, https://github.com/oracc/osl/blob/{ORACC}/00lib/osl.asl\n"
        "HTML-MathML entities, Copyright 1998–2016 W3C. Source:\n"
        f"https://github.com/w3c/xml-entities/blob/{XML_ENTITIES}/docs/2007/htmlmathml-f.ent\n"
        "Permission under the WHATWG HTML license: You are granted a license to use, reproduce and create "
        "derivative works of this document.\n",
        encoding="utf-8", newline="\n")

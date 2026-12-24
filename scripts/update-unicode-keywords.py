"""Build the Unicode search keyword indexes from pinned Unicode and CLDR data."""

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import gzip
import io
import json
from pathlib import Path
import re
import unicodedata
from urllib.request import urlopen
import xml.etree.ElementTree as ET
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src/tools/unicode/data"
CLDR = "1b98531561a28455c66522b7fdff24718433472a"  # CLDR 49.1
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


def save_details(name, rows):
    path = OUT / f"details-{name}.json.gz"
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    path.write_bytes(gzip.compress(payload, compresslevel=6, mtime=0))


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
    with ZipFile(io.BytesIO(contents)) as archive:
        common = {point for point, prop, _ in unihan_fields(archive, "Unihan_DictionaryLikeData.txt")
                  if prop == "kUnihanCore2020"}
        for point, prop, text in unihan_fields(archive, "Unihan_Readings.txt"):
            if prop in HAN_FIELDS:
                details[point][HAN_FIELDS[prop]] = [text] if prop == "kDefinition" else text.lower().split()
            priority = 0 if point in common else 1
            if prop == "kDefinition":
                add(point, text, "definition", priority, re.split(r"[,;]", text))
            elif prop in ("kMandarin", "kCantonese", "kJapanese", "kJapaneseKun", "kJapaneseOn"):
                for reading in text.split():
                    aliases = mandarin_aliases(reading) if prop == "kMandarin" else ()
                    add(point, reading.lower(), "reading", priority, aliases)
    for bucket, index in sorted(indexes.items()):
        index.save(f"han-{bucket}", compressed=True)
    for previous in OUT.glob("keywords-han-*.json.gz"):
        bucket = previous.name.removeprefix("keywords-han-").removesuffix(".json.gz")
        if bucket not in indexes:
            previous.unlink()

    detail_packs = defaultdict(dict)
    for point, fields in sorted(details.items()):
        detail_packs[point // 2048][point] = fields
    for pack, rows in detail_packs.items():
        save_details(f"han-{pack:x}", rows)
    for previous in OUT.glob("details-han-*.json.gz"):
        pack = int(previous.name.removeprefix("details-han-").removesuffix(".json.gz"), 16)
        if pack not in detail_packs:
            previous.unlink()
    return details.keys()


if __name__ == "__main__":
    data = json.loads((OUT / "unicode.json").read_text(encoding="utf-8"))
    points = {point for first, last in data["emoji"] for point in range(first, last + 1)}
    kana_points = kana_index(data["names"])
    with ThreadPoolExecutor() as executor:
        jobs = [executor.submit(emoji_index, locale, points) for locale in LOCALES]
        han_job = executor.submit(han_index, data["version"])
        for job in jobs:
            job.result()
        han_points = han_job.result()
    (OUT / "details-coverage.json").write_text(
        json.dumps(detail_ranges(set(kana_points) | set(han_points)), separators=(",", ":")) + "\n",
        encoding="utf-8", newline="\n"
    )
    license_url = f"https://raw.githubusercontent.com/unicode-org/cldr/{CLDR}/LICENSE"
    (ROOT / "public/licenses/cldr-keywords.txt").write_bytes(download(license_url))

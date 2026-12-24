"""Build the static Unicode preview assets from pinned upstream releases."""

import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import unicodedata
from urllib.parse import quote
from urllib.request import Request, urlopen
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
UNICODE = ROOT / "src/tools/unicode"
LICENSES = ROOT / "public/licenses"
JIGMO_SHA256 = "5744c7386d129475d87607ca66d043c8793c65448adeaedc921b6931890e5d0b"
HAN_REGIONAL_RELEASE = "Sans2.004"
HAN_REGIONAL_SHA256 = "68a3fc98800b2a27b371f2fb79991daf3633bd89309d4ffaa6946fd587f375b5"
HAN_REGIONS = ("zh-Hans", "zh-Hant-TW", "zh-Hant-HK", "ja", "ko")
PLANGOTHIC_RELEASE = "V2.9.5795"
PLANGOTHIC_FILES = {
    "PlangothicP1-Regular.ttf": "550b5d0775b15405946b18f4843df439a51e69508d7e6778d94c1f7a53dc5ad6",
    "PlangothicP2-Regular.ttf": "681933370adfe0fc7253f77735275a82fea09fe4f8adba907bdeb46c110daf8f",
}
TANGUT_REVISION = "be9ae8fb34cd762b94c8f5f9aa74f8058a42b632"
TANGUT_LICENSE_REVISION = "8a255e6b2c15a18949e9f44eacd640d6baaa0d85"
TANGUT_SHA256 = "33356a3db2843de97ecd1bca68a195199b1cf8a758400de8db97fdbcdd815e1b"
NOTO_REVISION = "e20cbc2bbec1926686be9f9bee7d1d2cfa1fea0e"
GLYPHWIKI_SNAPSHOT = "862206dc778723b3d2847358d698e0923db4d071"
FONT_CHUNK = 1024
EMOJI_CHUNK = 64


def unicode_data():
    return json.loads((UNICODE / "data/unicode.json").read_text(encoding="utf-8"))


def write_font_subsets(out, family, sources, *, keep_layout=False, chunk_size=FONT_CHUNK, reserved_name=None,
                       points=None, layout_features=None, exact_ranges=False):
    from fontTools import subset
    from fontTools.ttLib import TTFont

    out.mkdir(parents=True, exist_ok=True)
    generated = set()
    rules = []
    options = subset.Options()
    if layout_features is not None:
        options.layout_features = layout_features
    elif not keep_layout:
        options.layout_features = []
    reserved_names = (reserved_name,) if isinstance(reserved_name, str) else reserved_name
    claimed = set()
    for font_bytes, blocks in sources:
        with TTFont(io.BytesIO(font_bytes), lazy=True) as source:
            cmap = {point for point, glyph in source.getBestCmap().items() if glyph != ".notdef"}
        if points is not None:
            cmap.intersection_update(points)
        for block_first, block_last, prefix in blocks:
            for first in range(block_first, block_last + 1, chunk_size):
                last = min(first + chunk_size - 1, block_last)
                code_points = cmap.intersection(range(first, last + 1))
                if exact_ranges:
                    code_points.difference_update(claimed)
                if not code_points:
                    continue
                with TTFont(io.BytesIO(font_bytes), recalcTimestamp=False, lazy=True) as font:
                    font["cmap"].tables = [table for table in font["cmap"].tables if table.format != 14]
                    subsetter = subset.Subsetter(options=options)
                    subsetter.populate(unicodes=code_points)
                    subsetter.subset(font)
                    if reserved_names:
                        for record in font["name"].names:
                            if record.nameID in {1, 3, 4, 6, 16, 21}:
                                replacement = family.replace(" ", "") if record.nameID in {3, 6} else family
                                name = record.toUnicode()
                                for reserved in reserved_names:
                                    name = name.replace(reserved, replacement)
                                record.string = name
                    font.flavor = "woff2"
                    filename = f"{prefix}-{first:x}.woff2"
                    path = out / filename
                    font.save(path)
                generated.add(path)
                css_ranges = f"U+{min(code_points):X}-{max(code_points):X}"
                if exact_ranges:
                    claimed.update(code_points)
                    runs = []
                    for point in sorted(code_points):
                        if runs and point == runs[-1][1] + 1:
                            runs[-1][1] = point
                        else:
                            runs.append([point, point])
                    css_ranges = ", ".join(f"U+{a:X}-{b:X}" if a != b else f"U+{a:X}" for a, b in runs)
                rules.append(f"""@font-face {{
    font-family: "{family}";
    src: url("./{filename}") format("woff2");
    font-style: normal;
    font-weight: 400;
    font-display: block;
    unicode-range: {css_ranges};
}}""")
    (out / "index.css").write_text("\n\n".join(rules) + "\n", encoding="utf-8", newline="\n")
    for previous in out.glob("*.woff2"):
        if previous not in generated:
            previous.unlink()
    print(f"Built {len(rules)} subsets for {family}.")


def build_jigmo(source):
    if hashlib.sha256(source.read_bytes()).hexdigest() != JIGMO_SHA256:
        raise ValueError("Expected the pinned Jigmo-20250912.zip archive")
    blocks = {name: (first, last) for first, last, name in unicode_data()["blocks"]}
    sources = []
    with ZipFile(source) as archive:
        for face, extensions in (("Jigmo2.ttf", "BCDEFI"), ("Jigmo3.ttf", "GHJ")):
            ranges = [(*blocks[f"CJK Unified Ideographs Extension {suffix}"], f"jigmo-{suffix.lower()}")
                      for suffix in extensions]
            if face == "Jigmo2.ttf":
                ranges.append((*blocks["CJK Compatibility Ideographs Supplement"], "jigmo-compat"))
            entry = next(name for name in archive.namelist() if Path(name).name == face)
            sources.append((archive.read(entry), ranges))
    write_font_subsets(UNICODE / "fonts/jigmo", "ToolBench Jigmo", sources)
    (LICENSES / "jigmo.txt").write_text(
        "Jigmo2 and Jigmo3, release 2025-09-12, by Koichi Kamichi and GlyphWiki contributors.\n"
        "Source: https://kamichikoichi.github.io/jigmo/\n"
        "CC0 1.0 Universal: https://creativecommons.org/publicdomain/zero/1.0/\n"
        "Supplementary CJK subsets converted to WOFF2 for ToolBench.\n",
        encoding="utf-8", newline="\n"
    )


def build_jigmo_bmp(source):
    if hashlib.sha256(source.read_bytes()).hexdigest() != JIGMO_SHA256:
        raise ValueError("Expected the pinned Jigmo-20250912.zip archive")
    names = ("CJK Unified Ideographs", "CJK Unified Ideographs Extension A", "CJK Compatibility Ideographs")
    blocks = [(first, last, "jigmo-bmp") for first, last, name in unicode_data()["blocks"] if name in names]
    with ZipFile(source) as archive:
        entry = next(name for name in archive.namelist() if Path(name).name == "Jigmo.ttf")
        font_bytes = archive.read(entry)
    write_font_subsets(UNICODE / "fonts/jigmo-bmp", "ToolBench Jigmo", [(font_bytes, blocks)])
    (LICENSES / "jigmo-bmp.txt").write_text(
        "Jigmo, release 2025-09-12, by Koichi Kamichi and GlyphWiki contributors.\n"
        "Source: https://kamichikoichi.github.io/jigmo/\n"
        "CC0 1.0 Universal: https://creativecommons.org/publicdomain/zero/1.0/\n"
        "BMP CJK subsets converted to WOFF2 for ToolBench.\n",
        encoding="utf-8", newline="\n"
    )


def build_han_regional(source):
    import uharfbuzz as hb
    from fontTools.ttLib import TTFont

    font_bytes = source.read_bytes()
    if hashlib.sha256(font_bytes).hexdigest() != HAN_REGIONAL_SHA256:
        raise ValueError(f"Expected NotoSansCJKjp-Regular.otf from {HAN_REGIONAL_RELEASE}")
    with TTFont(io.BytesIO(font_bytes), lazy=True) as source_font:
        cmap = source_font.getBestCmap()
    font = hb.Font(hb.Face(font_bytes))

    def shape(point, language):
        buffer = hb.Buffer()
        buffer.add_codepoints([point])
        buffer.script = "Hani"
        buffer.direction = "ltr"
        buffer.language = language
        hb.shape(font, buffer, {"locl": True})
        glyphs = buffer.glyph_infos
        return glyphs[0].codepoint if len(glyphs) == 1 else 0

    blocks = [(first, last, "han-regional") for first, last, name in unicode_data()["blocks"]
              if name.startswith(("CJK Unified Ideographs", "CJK Compatibility Ideographs"))]
    points = set()
    ranges = []
    for first, last, _ in blocks:
        for point in range(first, last + 1):
            if point not in cmap:
                continue
            variants = {shape(point, language) for language in HAN_REGIONS}
            if 0 in variants or len(variants) < 2:
                continue
            points.add(point)
            chunk = first + (point - first) // FONT_CHUNK * FONT_CHUNK
            if ranges and ranges[-1][1] == point - 1 and ranges[-1][2] == chunk:
                ranges[-1][1] = point
            else:
                ranges.append([point, point, chunk])

    directory = UNICODE / "fonts/han-regional"
    write_font_subsets(directory, "ToolBench Han Regional", [(font_bytes, blocks)], points=points, layout_features=["locl"])
    (directory / "coverage.json").write_text(json.dumps(ranges, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    upstream = f"https://github.com/notofonts/noto-cjk/tree/{HAN_REGIONAL_RELEASE}"
    with urlopen(f"https://raw.githubusercontent.com/notofonts/noto-cjk/{HAN_REGIONAL_RELEASE}/LICENSE", timeout=30) as response:
        license_text = response.read().decode("utf-8")
    (LICENSES / "noto-sans-cjk-regional.txt").write_text(
        "Noto Sans CJK JP Regular. Copyright Adobe and the Noto Project Authors.\n"
        f"Source: {upstream}\n"
        "Subset to Han characters with localized forms, retaining locl, and converted to WOFF2 for ToolBench.\n\n"
        + license_text, encoding="utf-8", newline="\n"
    )
    print(f"Verified regional variants for {len(points):,} Han characters.")


def build_han_sans(source):
    from fontTools.ttLib import TTFont

    def read_font(filename, digest):
        payload = (source / filename).read_bytes()
        if hashlib.sha256(payload).hexdigest() != digest:
            raise ValueError(f"Unexpected source font for {filename}")
        return payload

    noto = read_font("NotoSansCJKjp-Regular.otf", HAN_REGIONAL_SHA256)
    plan = [read_font(name, digest) for name, digest in PLANGOTHIC_FILES.items()]
    points = {point for first, last, script in unicode_data()["scripts"] if script == "Han"
              for point in range(first, last + 1)}
    blocks = [(first, last) for first, last, name in unicode_data()["blocks"]
              if name.startswith(("CJK Unified Ideographs", "CJK Compatibility Ideographs"))]
    base = UNICODE / "fonts/han-sans"
    write_font_subsets(base / "noto", "ToolBench Han Sans JP",
                       [(noto, [(a, b, "jp") for a, b in blocks])], points=points, exact_ranges=True)
    with TTFont(io.BytesIO(noto), lazy=True) as font:
        points.difference_update(point for point, glyph in font.getBestCmap().items() if glyph != ".notdef")
    sources = [(font, [(a, b, f"han-{i}") for a, b in blocks]) for i, font in enumerate(plan, 1)]
    write_font_subsets(base / "fallback", "ToolBench Han Sans",
                       sources, points=points, exact_ranges=True, reserved_name=("Plangothic", "遍黑"))

    regional_notice = (LICENSES / "noto-sans-cjk-regional.txt").read_text(encoding="utf-8")
    (LICENSES / "noto-sans-cjk-han.txt").write_text(
        regional_notice.replace("Subset to Han characters with localized forms, retaining locl, and converted to WOFF2 for ToolBench.",
                                "Subset to default Japanese Han forms for ToolBench. Converted to WOFF2."),
        encoding="utf-8", newline="\n")
    base_url = "https://github.com/Fitzgerald-Porthmouth-Koenigsegg/Plangothic_Project"
    with urlopen(f"https://raw.githubusercontent.com/Fitzgerald-Porthmouth-Koenigsegg/Plangothic_Project/"
                 f"{PLANGOTHIC_RELEASE}/LICENSE-OFL.txt", timeout=30) as response:
        license_text = response.read().decode("utf-8-sig")
    (LICENSES / "plangothic.txt").write_text(
        f"Plangothic P1 and P2, {PLANGOTHIC_RELEASE}. Source: {base_url}/releases/tag/{PLANGOTHIC_RELEASE}\n"
        "Copyright (c) 2024 by Fitzgerald P. Köeingsegg. All rights reserved.\n"
        "Credit: The Plangothic Project and upstream contributors.\n"
        "Subset and renamed to ToolBench Han Sans. Converted to WOFF2.\n\n" + license_text,
        encoding="utf-8", newline="\n")


def build_han_radicals(source):
    font_bytes = source.read_bytes()
    if hashlib.sha256(font_bytes).hexdigest() != HAN_REGIONAL_SHA256:
        raise ValueError(f"Expected NotoSansCJKjp-Regular.otf from {HAN_REGIONAL_RELEASE}")
    points = {ord(unicodedata.normalize("NFKC", chr(point))) for point in range(0x2f00, 0x2fd6)}
    first, last = min(points), max(points)
    write_font_subsets(UNICODE / "fonts/han-radicals", "ToolBench Han Radicals",
                       [(font_bytes, [(first, last, "radicals")])], points=points,
                       chunk_size=last - first + 1, exact_ranges=True)


def build_tangut(source):
    font_bytes = source.read_bytes()
    if hashlib.sha256(font_bytes).hexdigest() != TANGUT_SHA256:
        raise ValueError(f"Expected the unhinted Noto Serif Tangut build from {TANGUT_REVISION}")
    license_url = f"https://raw.githubusercontent.com/notofonts/tangut/{TANGUT_LICENSE_REVISION}/OFL.txt"
    with urlopen(license_url, timeout=30) as response:
        license_text = response.read().decode("utf-8")
    blocks = [(first, last, "tangut") for first, last, name in unicode_data()["blocks"] if name.startswith("Tangut")]
    write_font_subsets(UNICODE / "fonts/tangut", "Noto Serif Tangut", [(font_bytes, blocks)], keep_layout=True)
    (LICENSES / "noto-serif-tangut.txt").write_text(
        "Noto Serif Tangut Regular, subset and converted to WOFF2 for ToolBench.\n"
        f"Source: https://github.com/notofonts/tangut/tree/{TANGUT_REVISION}\n\n"
        + license_text, encoding="utf-8", newline="\n"
    )


def build_script_fonts(source):
    from dataclasses import dataclass

    @dataclass(frozen=True)
    class ScriptFont:
        name: str
        repository: str
        font_revision: str
        font_path: str
        sha256: str
        block_names: tuple[str, ...]
        license_revision: str | None = None
        license_path: str = "OFL.txt"
        subset_name: str | None = None
        chunk_size: int = FONT_CHUNK
        credit: str = ""

    fonts = {
        "unihieroglyphica": ScriptFont(
            "UniHieroglyphica", "thesaurus-linguae-aegyptiae/unihieroglyphica",
            "9375eba4e2b626658e57e3a526118b8225c0581e", "font_files/UniHieroglyphica.ttf",
            "ad60bb2f469697837b556388d47b500a21d866370a49a8be770b206108aaf664",
            ("Egyptian Hieroglyphs", "Egyptian Hieroglyphs Extended-A"),
            subset_name="ToolBench Egyptian Hieroglyphs",
        ),
        "cuneiform": ScriptFont(
            "Noto Sans Cuneiform", "notofonts/cuneiform",
            "c1853f888adaca1414a1669365231a494f396ade", "fonts/NotoSansCuneiform/unhinted/ttf/NotoSansCuneiform-Regular.ttf",
            "ea393bbe32fea2d56c47ef7ff096719129894b186de66bd417390dac1081a746",
            ("Cuneiform", "Early Dynastic Cuneiform", "Cuneiform Numbers and Punctuation"),
            license_revision="1ce983e6fb016bddab9311703ea3cc44d767f858",
        ),
        "anatolian": ScriptFont(
            "Noto Sans Anatolian Hieroglyphs", "notofonts/anatolian-hieroglyphs",
            "64c52ce58905a6a5bb887b8a1bbe20cf7a0e4f66",
            "fonts/NotoSansAnatolianHieroglyphs/unhinted/ttf/NotoSansAnatolianHieroglyphs-Regular.ttf",
            "89146920e3453e69dc6a06ad50b7f3c614f9131f429cfb4b410bee06b11a8da2",
            ("Anatolian Hieroglyphs",),
            license_revision="4e85b05b14600848e5b4b2c529ca4279f2b9ad08",
        ),
        "bamum": ScriptFont(
            "Noto Sans Bamum", "notofonts/bamum",
            "4f5b061cbcb0fc8ce2cadad736bef02cd7d19b99", "fonts/NotoSansBamum/unhinted/ttf/NotoSansBamum-Regular.ttf",
            "bba01b98e6cf3babf63f2ea2e3269eddab4151b5e447bc32a434d45a05e5a5a4",
            ("Bamum Supplement",),
            license_revision="bc0b15faab39415700e6c6e743a27f853f058b9e",
        ),
        "sealie": ScriptFont(
            "Sealie", "iebb/sealie",
            "v1.4.0", "https://github.com/iebb/sealie/releases/download/v1.4.0/Sealie-Regular.ttf",
            "1c37cadc407130b9ae3ea9c6481bfcac58d57f417bf8e07c1dc8fe50e6c3e758",
            ("Seal",),
            license_path="https://github.com/iebb/sealie/releases/download/v1.4.0/LICENSE-OFL.txt",
            chunk_size=512,
        ),
        "archaic-cuneiform": ScriptFont(
            "PCSL", "oracc/pcsl",
            "e270b727b6b5150e0d449ccdc2ae567213d2a1c5", "fepc/PCSL.ttf",
            "b90d6827fce34ecdf54b4b9da188084c2c7e0e7ba3317ffd79bd295364ae78f2",
            ("Archaic Cuneiform Numerals",),
            license_path="LICENSE", subset_name="ToolBench Archaic Cuneiform",
            credit="Archaic Cuneiform Numerals glyphs by Robin Leroy. PCSL maintained by Steve Tinney.\n",
        ),
    }

    def fetch(repository, path, revision):
        url = path if path.startswith("https://") else f"https://raw.githubusercontent.com/{repository}/{revision}/{path}"
        with urlopen(url, timeout=60) as response:
            return response.read()

    source.mkdir(parents=True, exist_ok=True)
    blocks = {name: (first, last) for first, last, name in unicode_data()["blocks"]}
    for key, font in fonts.items():
        cached = source / Path(font.font_path).name
        font_bytes = cached.read_bytes() if cached.exists() else fetch(font.repository, font.font_path, font.font_revision)
        if hashlib.sha256(font_bytes).hexdigest() != font.sha256:
            raise ValueError(f"Unexpected {font.name} font bytes in {cached}")
        if not cached.exists():
            cached.write_bytes(font_bytes)
        license_text = fetch(font.repository, font.license_path, font.license_revision or font.font_revision).decode("utf-8")
        ranges = [(*blocks[name], key) for name in font.block_names]
        write_font_subsets(UNICODE / f"fonts/{key}", font.subset_name or font.name, [(font_bytes, ranges)],
                           chunk_size=font.chunk_size, reserved_name=font.name if font.subset_name else None)
        (LICENSES / f"{key}.txt").write_text(
            f"{font.name}, subset and converted to WOFF2 for ToolBench.\n"
            f"{font.credit}"
            f"Source: https://github.com/{font.repository}/tree/{font.font_revision}\n\n"
            + license_text, encoding="utf-8", newline="\n"
        )


def add_dotted_circle(font):
    from math import cos, pi, sin
    from fontTools.pens.ttGlyphPen import TTGlyphPen

    name = "toolbenchDottedCircle"
    em = font["head"].unitsPerEm
    advance = round(em * 0.62)
    radius = round(em * 0.032)
    pen = TTGlyphPen(None)
    for dot in range(8):
        angle = dot * pi / 4
        x = round(advance / 2 + em * 0.22 * cos(angle))
        y = round(em * (0.32 + 0.22 * sin(angle)))
        pen.moveTo((x + radius, y))
        pen.qCurveTo((x + radius, y + radius), (x, y + radius))
        pen.qCurveTo((x - radius, y + radius), (x - radius, y))
        pen.qCurveTo((x - radius, y - radius), (x, y - radius))
        pen.qCurveTo((x + radius, y - radius), (x + radius, y))
        pen.closePath()
    font.setGlyphOrder([*font.getGlyphOrder(), name])
    font["glyf"][name] = pen.glyph()
    font["hmtx"].metrics[name] = (advance, round(advance / 2 - em * 0.22) - radius)
    for table in font["cmap"].tables:
        if table.isUnicode() and table.format != 14:
            table.cmap[0x25CC] = name


def build_outline_fonts(cache, selected=()):
    from fontTools.pens.boundsPen import BoundsPen
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont

    catalog = json.loads((ROOT / "scripts/unicode-outline-fonts.json").read_text(encoding="utf-8"))
    revision = catalog["googleFontsRevision"]
    google_fonts = f"https://raw.githubusercontent.com/google/fonts/{revision}/ofl/"
    blocks = unicode_data()["blocks"]
    out = UNICODE / "fonts/outline"
    notices = LICENSES / "unicode-outline"
    cache.mkdir(parents=True, exist_ok=True)
    notices.mkdir(parents=True, exist_ok=True)
    imports = []
    credits = []
    unknown = set(selected).difference(catalog["fonts"])
    if unknown:
        raise ValueError(f"Unknown outline fonts: {', '.join(sorted(unknown))}")

    def download(url):
        request = Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urlopen(request, timeout=60) as response:
            return response.read()

    for key, spec in catalog["fonts"].items():
        family = f"ToolBench Outline {key}"
        imports.append(f'@import "./{key}/index.css";')
        credits.append({"name": spec["name"], "families": [family],
                        "credit": spec.get("credit", "The Noto Project Authors"),
                        "license": spec.get("licenseName", "SIL Open Font License 1.1"),
                        "notices": [f"unicode-outline/{key}.txt"]})
        if selected and key not in selected:
            if not (out / key / "index.css").is_file() or not (notices / f"{key}.txt").is_file():
                raise ValueError(f"Generate all outline fonts before selecting a subset. Missing {key} assets.")
            continue
        font_path = spec["font"]
        google_directory = Path(font_path).parent.as_posix()
        url = font_path if font_path.startswith("https://") else google_fonts + quote(font_path)
        cached = cache / Path(font_path).name
        downloaded = cached.read_bytes() if cached.exists() else download(url)
        if "archiveFont" in spec:
            with ZipFile(io.BytesIO(downloaded)) as archive:
                font_bytes = archive.read(spec["archiveFont"])
                license_text = archive.read(spec["archiveLicense"])
        elif "licenseNotice" in spec:
            font_bytes = downloaded
            license_text = (spec["licenseNotice"] + "\n").encode("utf-8")
        else:
            font_bytes = downloaded
            license_url = spec.get("license", f"{google_fonts}{google_directory}/OFL.txt")
            license_key = hashlib.sha256(license_url.encode()).hexdigest()[:12]
            cached_license = cached.with_name(f"{cached.name}.{license_key}.license.txt")
            license_text = cached_license.read_bytes() if cached_license.exists() else download(license_url)
            if not cached_license.exists():
                cached_license.write_bytes(license_text)
        if hashlib.sha256(font_bytes).hexdigest() != spec["sha256"]:
            raise ValueError(f"Unexpected {spec['name']} font bytes in {cached}")
        if not cached.exists():
            cached.write_bytes(downloaded)

        ranges = ([(first, last, key) for first, last in spec["ranges"]] if "ranges" in spec else
                  [(first, last, key) for first, last, name in blocks if name.startswith(tuple(spec["blocks"]))])
        with TTFont(io.BytesIO(font_bytes), recalcTimestamp=False) as font, io.BytesIO() as prepared:
            if spec.get("dottedCircle") and 0x25CC not in font.getBestCmap():
                add_dotted_circle(font)
            cmap = font.getBestCmap()
            glyphs = font.getGlyphSet()
            color_layers = getattr(font.get("COLR"), "ColorLayers", {})
            points = {point for first, last, _ in ranges for point in range(first, last + 1)}
            points.intersection_update(cmap)
            glyphs_with_ink = set()
            for glyph in {cmap[point] for point in points} - {".notdef"}:
                pen = BoundsPen(glyphs)
                layers = color_layers.get(glyph)
                for outline in (layer.name for layer in layers) if layers else (glyph,):
                    glyphs[outline].draw(pen)
                if pen.bounds is not None:
                    glyphs_with_ink.add(glyph)
            points = {point for point in points if cmap[point] in glyphs_with_ink}
            if not points:
                raise ValueError(f"No matching characters for {spec['name']}")
            if not spec.get("chunked"):
                # Keep combining marks and their dotted circle in the same face.
                if 0x25CC in cmap:
                    points.add(0x25CC)
                ranges = [(min(points), max(points), key)]
            if "fvar" in font:
                axes = {axis.axisTag: axis.defaultValue for axis in font["fvar"].axes}
                instantiateVariableFont(font, axes, inplace=True)
            postscript_name = f"ToolBenchOutline-{key}-Regular"
            for record in font["name"].names:
                if record.nameID in {1, 16, 21}:
                    record.string = family
                elif record.nameID == 4:
                    record.string = f"{family} Regular"
                elif record.nameID in {3, 6, 20, 25}:
                    record.string = postscript_name
            if "CFF " in font:
                cff = font["CFF "].cff
                cff.fontNames[0] = postscript_name
                top_dict = cff.topDictIndex[0]
                top_dict.FamilyName = family
                top_dict.FullName = f"{family} Regular"
            font.save(prepared)
            chunk_size = FONT_CHUNK if spec.get("chunked") else max(points) - min(points) + 1
            write_font_subsets(out / key, family, [(prepared.getvalue(), ranges)], points=points,
                               keep_layout=True, chunk_size=chunk_size)

        source = spec.get("source", f"https://github.com/google/fonts/tree/{revision}/ofl/{google_directory}")
        (notices / f"{key}.txt").write_text(
            f"{spec['name']}, subset and converted to WOFF2 for ToolBench.\nSource: {source}\n\n"
            + ("ToolBench added a dotted circle for standalone combining mark previews.\n\n" if spec.get("dottedCircle") else "")
            + license_text.decode("utf-8-sig"), encoding="utf-8", newline="\n"
        )

    (out / "credits.json").write_text(json.dumps(credits, indent=2) + "\n", encoding="utf-8", newline="\n")
    (out / "index.css").write_text("\n".join(imports) + "\n", encoding="utf-8", newline="\n")


def build_tangut_glyphwiki(source):
    import subprocess
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.cu2quPen import Cu2QuPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.svgLib.path import SVGPath

    if subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip() != GLYPHWIKI_SNAPSHOT:
        raise ValueError("Expected the pinned typdex/unicode-font snapshot")
    project = source / "experiments/jigmo"
    report = json.loads((project / "build-report.json").read_text(encoding="utf-8"))
    ranges = [(0x187F8, 0x187FF, "glyphwiki-tangut"), (0x18D09, 0x18D20, "glyphwiki-tangut"),
              (0x18D80, 0x18DF2, "glyphwiki-tangut")]
    entries = {item["codepoint"]: item for item in report["glyphs"] if item["status"] == "available"}
    cmap = {}
    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    metrics = {".notdef": (1024, 0)}
    for first, last, _ in ranges:
        for point in range(first, last + 1):
            svg = (project / "inputs/glyph" / f"u{point:x}.svg").read_bytes()
            if hashlib.sha256(svg).hexdigest() != entries[point]["sha256"]:
                svg = svg.replace(b"\r\n", b"\n")
            if hashlib.sha256(svg).hexdigest() != entries[point]["sha256"]:
                raise ValueError(f"Unexpected GlyphWiki SVG for U+{point:X}")
            pen = TTGlyphPen(None)
            transform = (5.376, 0, 0, -5.376, -25.6, 938.65)
            SVGPath.fromstring(svg).draw(TransformPen(Cu2QuPen(pen, max_err=1), transform))
            glyph = pen.glyph()
            if glyph.numberOfContours <= 0:
                raise ValueError(f"No outline for U+{point:X}")
            glyph.recalcBounds(None)
            name = f"u{point:X}"
            cmap[point] = name
            glyphs[name] = glyph
            metrics[name] = (1024, glyph.xMin)

    family = "ToolBench Tangut GlyphWiki"
    builder = FontBuilder(1024, isTTF=True)
    builder.setupGlyphOrder(list(glyphs))
    builder.setupCharacterMap(cmap)
    builder.setupGlyf(glyphs)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=880, descent=-144)
    builder.setupOS2(sTypoAscender=880, sTypoDescender=-144, usWinAscent=1024, usWinDescent=224)
    builder.setupNameTable({"familyName": family, "styleName": "Regular", "fullName": family,
                            "psName": "ToolBenchTangutGlyphWiki-Regular"})
    builder.setupPost()
    builder.font.recalcTimestamp = False
    builder.font["head"].created = builder.font["head"].modified = 0xE0000000
    with io.BytesIO() as output:
        builder.save(output)
        write_font_subsets(UNICODE / "fonts/glyphwiki-tangut", family, [(output.getvalue(), ranges)])
    notice = (project / "GLYPHWIKI-DATA-LICENSE.txt").read_text(encoding="utf-8")
    (LICENSES / "glyphwiki-tangut.txt").write_text(
        "Tangut outlines by GlyphWiki contributors, converted to WOFF2 for ToolBench.\n"
        f"Source snapshot: https://github.com/typdex/unicode-font/tree/{GLYPHWIKI_SNAPSHOT}/experiments/jigmo\n\n"
        + notice, encoding="utf-8", newline="\n"
    )


def build_emoji(source):
    import subprocess
    import xml.etree.ElementTree as ET

    revision = subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip()
    if revision != NOTO_REVISION or subprocess.check_output(
        ["git", "-C", str(source), "status", "--porcelain", "--", "2D/svg"], text=True
    ).strip():
        raise ValueError("Expected a clean Noto Emoji Unicode 18 source checkout at the pinned revision")
    svg_dir = source / "2D/svg"
    data = unicode_data()
    packs = {}
    for first, last in data["emoji"]:
        for point in range(first, last + 1):
            hex_point = f"{point:04x}"
            candidates = [svg_dir / f"emoji_u{hex_point}{suffix}.svg" for suffix in ("", "_fe0f")]
            asset = next((path for path in candidates if path.is_file()), None)
            if asset is None:
                print(f"Missing upstream emoji artwork for U+{point:X}")
                continue
            svg = asset.read_text(encoding="utf-8-sig")
            if ET.fromstring(svg).tag != "{http://www.w3.org/2000/svg}svg":
                raise ValueError(f"Invalid Noto Emoji asset {asset.name}")
            packs.setdefault(point // EMOJI_CHUNK, {})[str(point)] = svg

    out = UNICODE / "emoji"
    out.mkdir(exist_ok=True)
    generated = set()
    for pack, assets in sorted(packs.items()):
        path = out / f"glyphs-{pack:x}.json.gz"
        payload = (json.dumps(assets, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
        path.write_bytes(gzip.compress(payload, mtime=0))
        generated.add(path)
    for previous in out.glob("glyphs-*.json*"):
        if previous not in generated:
            previous.unlink()
    notice = (svg_dir / "LICENSE").read_text(encoding="utf-8")
    with urlopen("https://www.apache.org/licenses/LICENSE-2.0.txt", timeout=30) as response:
        license_text = response.read().decode("utf-8")
    (LICENSES / "noto-emoji-artwork.txt").write_text(
        "Noto Emoji 2D artwork, Unicode 18.0. Copyright 2013 Google, Inc.\n"
        f"Source: https://github.com/googlefonts/noto-emoji/tree/{NOTO_REVISION}/2D/svg\n"
        "Original SVG artwork collected into code-point packs and rasterized as preview sheets for ToolBench.\n\n"
        + notice + "\n" + license_text,
        encoding="utf-8", newline="\n"
    )
    print(f"Packed {sum(map(len, packs.values()))} color emoji in {len(packs)} packs.")


def build_emoji_thumbnails():
    from PIL import Image
    from resvg_py import svg_to_bytes

    directory = UNICODE / "emoji"
    tile = 48
    sides = 8
    generated = set()
    for pack in sorted(directory.glob("glyphs-*.json.gz")):
        index = pack.name.split(".")[0].split("-")[1]
        canvas = Image.new("RGBA", (tile * sides, tile * sides))
        for point, svg in json.loads(gzip.decompress(pack.read_bytes())).items():
            slot = int(point) % EMOJI_CHUNK
            png = svg_to_bytes(svg_string=svg, width=tile, height=tile, skip_system_fonts=True)
            with Image.open(io.BytesIO(png)) as source:
                image = source.convert("RGBA")
                if image.size != (tile, tile) or not image.getbbox():
                    raise ValueError(f"Invalid emoji thumbnail for U+{int(point):X}")
                canvas.paste(image, ((slot % sides) * tile, (slot // sides) * tile))
        path = directory / f"thumbnails-{index}.webp"
        canvas.save(path, lossless=True, method=6)
        generated.add(path)
    for previous in directory.glob("thumbnails-*.webp"):
        if previous not in generated:
            previous.unlink()
    print(f"Built {len(generated)} emoji thumbnail sheets.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    builders = {"jigmo": build_jigmo, "jigmo-bmp": build_jigmo_bmp, "han-regional": build_han_regional, "han-sans": build_han_sans,
                "han-radicals": build_han_radicals,
                "tangut": build_tangut, "script-fonts": build_script_fonts, "outline-fonts": build_outline_fonts,
                "tangut-glyphwiki": build_tangut_glyphwiki, "emoji": build_emoji}
    parser.add_argument("kind", choices=[*builders, "emoji-thumbnails"])
    parser.add_argument("source", type=Path, nargs="?")
    parser.add_argument("--font", action="append", default=[], help="Rebuild a named outline font. Repeat for multiple fonts.")
    arguments = parser.parse_args()
    if arguments.font and arguments.kind != "outline-fonts":
        parser.error("--font applies only to outline-fonts")
    if arguments.kind == "emoji-thumbnails":
        build_emoji_thumbnails()
    elif arguments.source is None:
        parser.error(f"{arguments.kind} requires a source path")
    elif arguments.kind == "outline-fonts":
        build_outline_fonts(arguments.source, arguments.font)
    else:
        builders[arguments.kind](arguments.source)

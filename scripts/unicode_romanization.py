"""Apply ICU's CLDR-backed script-to-Latin transforms to individual characters."""

from contextlib import contextmanager
import ctypes as C
from ctypes.util import find_library
import os
import unicodedata


def icu_functions():
    library = C.CDLL("icu.dll" if os.name == "nt" else find_library("icui18n") or "libicui18n.dylib")

    def declare(name, result, *args):
        function = getattr(library, name, None)
        if function is None:
            for version in range(100, 49, -1):
                function = getattr(library, f"{name}_{version}", None)
                if function is not None:
                    break
        if function is None:
            raise RuntimeError(f"ICU function {name} is unavailable")
        function.argtypes = args
        function.restype = result
        return function

    text = C.POINTER(C.c_uint16)
    integer = C.POINTER(C.c_int32)
    return (
        declare("utrans_openU", C.c_void_p, text, C.c_int32, C.c_int, text, C.c_int32, C.c_void_p, integer),
        declare("utrans_transUChars", None, C.c_void_p, text, integer, C.c_int32, C.c_int32, integer, integer),
        declare("utrans_close", None, C.c_void_p),
    )


def utf16(value, capacity=None):
    units = value.encode("utf-16-le")
    array = (C.c_uint16 * (capacity or len(units) // 2))()
    C.memmove(array, units, len(units))
    return array


@contextmanager
def transliterator(functions, name):
    open_transform, convert, close = functions
    identifier = utf16(name)
    status = C.c_int32()
    transform = open_transform(identifier, len(identifier), 0, None, 0, None, C.byref(status))
    if not transform or status.value > 0:
        raise RuntimeError(f"Cannot open ICU transform {name} (error {status.value})")

    def latin(glyph):
        buffer = utf16(glyph, 64)
        length = C.c_int32(len(glyph.encode("utf-16-le")) // 2)
        limit = C.c_int32(length.value)
        status = C.c_int32()
        convert(transform, buffer, C.byref(length), len(buffer), 0, C.byref(limit), C.byref(status))
        if status.value > 0:
            raise RuntimeError(f"ICU {name} failed for U+{ord(glyph):04X} (error {status.value})")
        return bytes(buffer)[:length.value * 2].decode("utf-16-le")

    try:
        yield latin
    finally:
        close(transform)


def romanize(scripts, assigned):
    supported = ("Arabic", "Armenian", "Bengali", "Cyrillic", "Devanagari", "Georgian", "Greek", "Gujarati",
                 "Gurmukhi", "Hangul", "Hebrew", "Kannada", "Malayalam", "Tamil", "Telugu", "Thai")
    transforms = [(script, f"{script}-Latin") for script in supported]
    transforms.append(("Cyrillic", "Russian-Latin/BGN"))
    functions = icu_functions()
    for script, name in transforms:
        with transliterator(functions, name) as latin:
            for first, last, writing_system in scripts:
                if writing_system != script:
                    continue
                for point in range(first, last + 1):
                    if point not in assigned:
                        continue
                    glyph = chr(point)
                    reading = latin(glyph)
                    latin_letters = ["LATIN" in unicodedata.name(char, "") for char in reading
                                     if char.isalpha() and unicodedata.category(char) != "Lm"]
                    if reading != glyph and latin_letters and all(latin_letters):
                        yield point, script, name, reading

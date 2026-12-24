# ToolBench
Just a web page of some handy utilities

## Stack

- Bun
- Vite
- React 19
- TypeScript
- Tailwind CSS
- MUI 9

## Development

```sh
bun install --ignore-scripts
bun run dev
```

## Build

```sh
bun run typecheck
bun run build
```

The active app is written in TypeScript and uses MUI's modern `sx` styling. Some legacy source files remain parked in the repo for reference, but they are no longer part of the Vite runtime path.

## Unicode font coverage

Run `bun run test:unicode-fonts` to check bundled fonts, color emoji artwork, and which characters need the pixel-style fallback. Pass code points such as `bun run test:unicode-fonts -- U+1B002 U+18E00` to inspect specific characters. Use `--strict` to fail on any coverage gap.

When font or Unicode data changes, run `bun run update:unicode-fonts` to refresh the coverage manifest. It checks that existing previews retain their coverage and that outline glyphs keep an outline font.

`scripts/prepare-unicode-assets.py` builds the Jigmo and Tangut WOFF2 subsets and packages the pinned Noto Emoji artwork. Use `python scripts/prepare-unicode-assets.py jigmo Jigmo-20250912.zip` or `python scripts/prepare-unicode-assets.py tangut NotoSerifTangut-Regular.ttf` with the versions pinned in the script. The font steps use Python FontTools and Brotli.

Run `python scripts/prepare-unicode-assets.py script-fonts <download-cache>` to regenerate the other script fonts from pinned upstream files. Run `python scripts/prepare-unicode-assets.py tangut-glyphwiki <typdex-checkout>` with the pinned [typdex/unicode-font](https://github.com/typdex/unicode-font) checkout to regenerate the supplemental Tangut outlines.

Run `python scripts/prepare-unicode-assets.py outline-fonts <download-cache>` to regenerate the outline fallback subsets listed in `scripts/unicode-outline-fonts.json`. Pass `--font <id>` to rebuild a single family. The generator uses the default weight from existing fonts and splits the Hangul syllables into Unicode ranges so the browser can load them as needed. Run `bun run update:unicode-fonts` after regenerating subsets.

For Han previews, run `python scripts/prepare-unicode-assets.py han-sans <source-directory>` with `NotoSansCJKjp-Regular.otf` from Noto CJK Sans2.004 and `PlangothicP1-Regular.ttf` and `PlangothicP2-Regular.ttf` from Plangothic V2.9.5795. Plangothic supplies Han glyphs outside the Noto font's coverage. For the regional showcase, run `python scripts/prepare-unicode-assets.py han-regional NotoSansCJKjp-Regular.otf`. The regional step uses uharfbuzz to identify characters with different localized forms and retains the font's OpenType `locl` substitutions.

After changing the Noto Emoji artwork packs, run `python scripts/prepare-unicode-assets.py emoji-thumbnails` to refresh the WebP sheets used by the grid, search results, and history. The thumbnail step uses Pillow 12.2.0 and resvg-py 0.6.0.

## Unicode keyword search

Run `bun run update:unicode-keywords` after changing the Unicode data or a pinned search source. The Python generator reads Unicode NamesList, Unikemet and Unihan, CLDR emoji annotations, W3C HTML/MathML entity names, and the Oracc Sign List. It also generates script transliterations using ICU’s CLDR-backed transforms. The committed data was generated with ICU 72.1. The generator uses Windows ICU or a system installation of ICU on macOS and Linux.

The dictionary indexes single-code-point entity names and sign entries. The worker fetches the relevant keyword packs on demand, reads the Han shape data when a radical or stroke count is selected, and fetches sources and related characters when Details opens. Run `bun run test:unicode-keywords` for ranking, localized queries, exact lookup, details, combined Han filters, and pagination.

To rebuild the font used in the Kangxi radical menu, run `python scripts/prepare-unicode-assets.py han-radicals NotoSansCJKjp-Regular.otf` with Noto CJK Sans2.004.

## Adding Tools

Tools are modular and lazy-loaded:

1. Create a new component under `src/tools/<tool-name>/<ToolName>Tool.tsx`.
2. Reuse shared browser helpers from `src/tools/shared/browser.ts`.
3. Reuse `ToolSurface` and `ActionRow` from `src/tools/shared/ToolScaffold.tsx` where they fit. The app bar supplies the tool heading.
4. Register metadata and a dynamic import in `src/tools/registry.tsx`.

Only the registry metadata ships on initial page load. Tool implementation code is loaded when the user opens that tool.

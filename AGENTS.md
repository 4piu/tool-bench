# ToolBench agent guide

These instructions apply across the repository. Follow the user's current request and preserve unrelated work already in the tree.

## Project structure

- ToolBench is a static React 19 and TypeScript app built with Bun and Vite. Use Material UI 9 for shared controls and theming.
- Put each tool in `src/tools/<id>/`. Add new tool IDs in `src/tools/types.ts` and register the title, description, icon, and lazy loader in `src/tools/registry.tsx`. Keep large tool dependencies and data behind the lazy loader.
- Reuse `ToolSurface`, shared actions, and browser helpers in `src/tools/shared/`. Full-width tools such as the ruler and spectrum analyzer can use a specialized layout when their working area requires it.
- Preserve existing hash routes and stored preferences when renaming or restyling a tool. The Unicode Dictionary remains at `#/unicode`.
- Keep static files that need stable URLs, such as the favicon and license notices, in `public/`. Use `%BASE_URL%` in HTML and `import.meta.env.BASE_URL` in runtime URLs for those files so GitHub Pages works under `/tool-bench/`. Keep generated `dist/` output out of Git. The Pages workflow builds and deploys it.

## Interface and styling

- On the home page, keep cards equal in height. Use short descriptions with secondary text color and a two-line visual limit. Shorten the copy before relying on clipping. Keep the tool title and icon prominent.
- On a tool page, use the shared app bar for the tool icon and page heading. The icon links back to the tool list. Skip repeated titles and introductory descriptions inside the tool surface. Keep task instructions, field labels, error messages, and attribution where users need them.
- Prefer MUI buttons, fields, menus, tabs, dialogs, accordions, and other controls when they fit the interaction. Reuse theme defaults in `src/lib/theme.tsx`. Use responsive `sx` and palette values such as `background.paper`, `divider`, and `action.selected`. For MUI `Typography` props, use `color="textSecondary"`. In `sx`, use `color: "text.secondary"`.
- Reduce margins, padding, and gaps on small screens before reducing control sizes. Let controls wrap or fold as space runs out. Keep focus visible, touch targets usable, and page-level horizontal scrolling limited to layouts that need it. Give icon-only controls accessible names and keep transient feedback from moving the layout.
- Use prefilled values for meaningful defaults. Put examples in placeholders for fields where users paste or type their own data. Keep labels visible and put rules users need while typing, such as accepted separators or ranges, in helper text. Preserve saved values when changing defaults.
- Keep app-facing copy in all six UTF-8 locale catalogs under `src/locales/`. Check translated labels for wrapping and use logical layout properties when the direction matters. Verify Arabic right-to-left layout when changing shared navigation or alignment.

## Unicode Dictionary

- Keep search and dictionary data loading on demand. Keep the index virtualized and result updates steady during typing and pagination. Selecting a search result should reveal the same character in the dictionary.
- Use the bundled glyph fonts and emoji artwork for previews. Keep font and artwork loading and failure states within fixed preview bounds. Preserve the font license notices and credits when changing assets.
- Show regional Han tiles inline when the card has room, with labels beside the glyphs. Keep the folded selector on narrow screens and secondary metadata in the Details dialog. Only successful copies add to history, including copies of the `U+…` label. Keep the copy checkmark and accessible label without adding a tooltip.

## Verification and Git

- Use `bun run start` to start the local Vite server without opening a browser. Use `bun run typecheck` and `bun run build` for code changes.
- For interface changes, check the affected pages in a browser in light and dark themes at narrow and desktop sizes. For shared changes, check the home grid and tools with different layouts. Exercise keyboard navigation and check for clipped labels and page overflow.
- For Unicode changes, run `bun run test:unicode-keywords` and `bun run test:unicode-fonts --strict` as relevant. Follow the [README](README.md) for regenerating Unicode data and font assets.
- Review `git status` and the diff before finishing. Keep commits focused when asked to commit. Keep temporary browser scripts and captures out of the change.

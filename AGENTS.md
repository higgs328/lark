# Lark

Lark is a static, browser-based map app built with Vue 3, TypeScript, and Vite. OpenLayers renders the map using Esri satellite and topographic tiles. PrimeVue, PrimeIcons, and the Aura-based PrimeUI theme provide UI primitives and styling. Vue Router is initialized with hash history and an empty route table.

## Architecture

- `src/main.ts` mounts Vue and registers PrimeVue and the router. `src/App.vue` owns the responsive header, layers panel, and map layout.
- `src/components/MapCanvas.vue` owns the OpenLayers map, basemap layers, and geolocation overlay. `MapControls.vue` and `BasemapToggle.vue` emit user actions. Basemap URLs, attributions, and defaults live in `src/config/basemaps.ts`.
- `src/theme/lark.ts` defines the PrimeVue preset. `src/assets/main.css` holds global CSS. Branding, icons, and the web app manifest live in `public/`.
- Vite uses `/lark/` as the base path for GitHub Pages. Use `import.meta.env.BASE_URL` when constructing public asset URLs in app code.

## Conventions

- Use Vue single-file components with `<script setup lang="ts">`, typed props and emits, and scoped styles for component-specific CSS. Use `@/` for imports rooted in `src/`.
- Follow EditorConfig and Prettier defaults. Use two spaces, LF line endings, single quotes, no semicolons, and a 100-column print width.

## Development

Use npm and the committed lockfile. The Node engine is `^22.18.0 || >=24.12.0`, and CI uses Node 24.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install locked dependencies |
| `npm run dev` | Start the Vite dev server with hot reload |
| `npm run type-check` | Run `vue-tsc --build` |
| `npm run lint` | Run Oxlint then ESLint with autofix |
| `npm run format` | Rewrite files in `src/` with Prettier |
| `npm run build` | Type-check and build `dist/` in parallel |
| `npm run build-only` | Run the Vite build directly |
| `npm run preview` | Serve the production build locally |

Verify changes with the build and a browser check of affected behavior. The project has no automated test script. The GitHub Actions workflow builds with `npm ci` and `npm run build`, then deploys `dist/` to GitHub Pages on pushes to `main` or manual dispatch.

## Development Principles

- Keep the application lightweight, responsive, and map-centric.
- Treat mobile field use and desktop research as equally important.
- Prefer simple, maintainable solutions over premature abstractions.
- Reuse existing components, styling, and dependencies where practical.
- Avoid introducing new dependencies unless they provide meaningful value.
- Maintain strong TypeScript typing and separation of concerns.
- Preserve existing functionality when implementing new features.
- Maintain compatibility with static hosting on GitHub Pages.
- Do not introduce backend services, authentication, or external persistence without explicit approval.

## Agent Workflow

- Inspect relevant existing code before implementing changes.
- Keep changes focused on the requested task.
- Ask for clarification when significant architectural or product decisions are required.
- Avoid unrelated refactoring and formatting changes.
- Verify implementation with type checking and a production build.
- Report changes, verification results, and outstanding issues.
- Never commit, push, or deploy changes without explicit approval.

## Product Direction

Refer to VISION.md for the application's product philosophy, terminology, and intended direction. Treat it as product guidance rather than authorization to implement features that have not been requested.

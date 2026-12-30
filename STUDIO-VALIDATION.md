# Studio verification

## Windows repository integration

- The patch passed `git apply --check`. Bun 1.4.4 installed 230 packages with `bun install --frozen-lockfile`. The repository declares Bun 1.2.19.
- `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run test` and `bun run build` passed. The build compiled core and API and produced the Vite web bundle.
- The workspace test command also discovers compiled tests under `dist` after a build. Running only the three source test directories yielded 13 passes and 0 failures.
- After `bunx playwright install chromium --only-shell`, the local Fastify server returned HTTP 200 for `GET /health` and `POST /capture` with `https://example.com/`. The capture included the page title, Markdown and a JPEG screenshot.

## Earlier staging checks
- `bun test packages/core/tests apps/api/tests apps/web/tests`: 13 passing, 0 failing (including intent, URL checks, and ZIP structure).
- Bun transpilation/bundling of frontend TypeScript with Sass external, and server TypeScript with Fastify/Playwright/CORS external, passed.
- TypeScript 5.8.3 partial strict check of studio web and core source with a minimal temporary Vite environment declaration, passed. This is not the repository-wide typecheck.
- Chromium browser smoke using the actual staged HTML, concatenated CSS partials, bundled TypeScript, and a synthetic mocked API response: desktop, 390px mobile, Inspect submission, design/pages tabs, same-site page selection, keep/discard dialog, no page errors/viewport overflow, passed. The external icon loader was unavailable in this offline test; critical icon-only buttons have fallbacks.
- Patch dry-run against the original Desktop repository passed with git apply --check.

## Not verified / release gates
- Docker parity and an end-to-end browser test of the built frontend against the live API remain unverified.
- Premium static audit detects 23 button-action findings because it checks literal inline click attributes, while Grabby binds real external TypeScript listeners. Canonical UI Map and native select ownership resolved. Do not change to inline click handlers just for this heuristic; exercise every control through runtime tests. Browser smoke covered only the flows above; screenshot inspection with a real capture, copying, full ZIP extraction, Astro build, failure/overload and egress tests remain required.
- No environment credentials copied, no deployment performed. Production /capture intentionally disabled unless isolated public-only egress has actually been enforced. The legacy /scrape network boundary requires its own hardening or retirement.
- The original PRD.md is not Git-tracked in the source checkout, so it is not overwritten by this patch. The updated scope is in STUDIO-OVERHAUL.md and the README/AGENTS guidance.

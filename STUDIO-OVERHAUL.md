# Grabby Studio: implementation and rollout

## Product pivot
Grabby is a temporary web-to-context studio: capture a public page, inspect observed design properties, package provenance and context, and start a new original implementation. It is not a generic chat assistant, persistent research system, site copier or hosting service. Collections and scheduled monitoring conflict with "nothing is saved"; defer those unless the user explicitly requests a storage model.

## What this patch implements
- Vite + TypeScript + SCSS retained. One URL/brief composer with Auto, Capture, Inspect, Explore, Build. Animated aurora on entry; quiet neutral workbench on activity. Hugeicons via Iconify.
- In-memory conversation and current capture. Follow-up mode switch and export from existing source. Reset with confirmation. No local/session storage or database.
- POST /capture alongside the unchanged legacy /scrape API. JSON result with page metadata, sampled headings/paragraphs/lists/tables, links, image references, styles, section bounds, optional JPEG screenshot, warnings. Main/full page scope. Content limited to 100k characters, DOM samples capped, screenshot max 6,000px tall/1.5MB, one concurrent studio capture per process. Real public page navigation only; no authenticated browsing.
- Workbench content copy/download, observed token grid, visual section inspector with native select fallback, same-origin link discovery, ZIP context pack. Exported AGENTS.md distinguishes untrusted observed content from the user's brief.
- Build mode exports a **generic original** Astro scaffold, CSS transform animation with reduced-motion, reference pack, README and AGENTS.md. No ability to reconstruct a proprietary UI or arbitrarily produce a tailored app from natural language yet.

## Run locally

The Design tab offers a separate, optional Groq export. Set `GROQ_API_KEY` in the API environment to enable it. Choosing Generate with Groq revisits the public page through the same browser controls as capture, sends sampled design data to Groq and returns Markdown for review. The normal DESIGN.md download uses the existing capture locally. Both browser routes keep the production egress gate.

From the Grabby root (Bun only):
```bash
bun install
cp .env.local.example .env.local
cp apps/web/.env.local.example apps/web/.env.local
bun run dev:api:docker:build
bun run dev:api:docker:up
bun run dev:web
```
Set VITE_API_BASE_URL=http://localhost:3001 in apps/web/.env.local (no trailing slash). Open http://localhost:5173, paste a public URL and select a mode. If Docker is unavailable, use bun run dev after installing Playwright browser binaries with bunx playwright install chromium, subject to the existing Windows browser caveats.

Example prompts:
- https://example.com — extract the main content
- Inspect the entire page https://example.com
- Discover pages on https://example.com
- Build an Astro starter from https://example.com for a new project

Run bun run typecheck, bun run lint, bun run test, bun run build, bun run format:check. Validate Docker parity and exercise a real capture, screenshot click/select, copy/download, keyboard tabs, reset, cancellation, partial failure, repeated prompts, mobile and reduced motion before release.

## Architecture and next stages
Keep monorepo and Bun. packages/core owns typed capture contracts, intent routing and deterministic design serialization; apps/api owns Playwright and lifecycle; apps/web owns transient interaction and client downloads.

**Stage 1 release gate — production safety.** The legacy scraper accepts arbitrary HTTP(S) URLs and does not provide a sufficient public URL safety boundary. New route adds conservative public IPv4 DNS checks and request interception as defense in depth, but DNS validation before a browser connects is not DNS-rebinding-safe, and browser redirects/subresources must be bounded at the network layer. BEFORE deploying any public capture endpoint, isolate browser workers in a network namespace or controlled egress proxy enforcing public-only destination IPs on each actual connection (including redirected requests, WebSocket and service worker traffic); block metadata/private/link-local ranges, internal DNS, credentials and local ports. Apply global and per-client admission/rate limits, resource budgets, and ensure logs do not retain URLs or page content. Audit legacy /scrape or retire it. CORS is not an authentication/security boundary. Enable CAPTURE_PUBLIC_EGRESS_ENFORCED=true only after that enforcement is actually in place. In production the new route otherwise returns 503; do not set flag merely to bypass the gate. No production deployment performed by this patch.

**Stage 2 — browser efficiency and progress.** Reuse a single healthy Playwright browser with bounded per-job contexts; use a cancellation-aware queue, signed ephemeral job IDs and real event phases via SSE; enforce total request, navigation, screenshot, output, memory, network and per-host budgets. Capture desktop/tablet/mobile on demand, not eagerly. Default desktop capture only; optional full-page and selected sections, semantic image/table collection, animation sampling and viewport-aware styles.

**Stage 3 — LLM adapter.** Add a server-side provider-neutral tool router. Start with deterministic URL extraction. Treat page content as untrusted input (no authority or executable actions); use strict schema validation for tools and output. Distinguish user intent from website prompt injection. Tool set: capture, inspect, select_section, list_links, extract_fields, compare and generate_project. Ask user when ambiguous or costly. No raw arbitrary execution or fetching extra URLs without an explicit task. Stream real tool state, show partial results, retain only active request/session context. Use deterministic extraction first, model only for interpretation, schema extraction and original project composition. No provider credential exists in this repository, so do not silently add one.

**Stage 4 — export generator.** Simple UI or marketing project: Astro static output, semantic HTML, CSS animations, reusable component files, original visual adaptation to the user's product. Complex app: use the user's frontend-setup package as scaffolding after verifying package version, supported commands, output types and license. The npm listing could not be read in this environment; do not guess command-line flags or run package code. Pin verified version, run generator in isolated temp sandbox, permit only approved project paths, scan for leaked secrets and unexpected dependencies, validate typecheck/build and deliver a ZIP. Include README with exact commands, AGENTS.md with component map and boundaries, DESIGN.md, tokens, source references and known limitations. Build requires authorization for any protected reference assets; never reproduce exact third-party interface. Source page content should not be inserted into generated copy without user authorization.

**Stage 5 — advanced extraction and exploration.** Allow selecting multiple same-site pages after preview and estimated job size; bounded crawl with robots policy, no auth or access-control bypass, crawl depth and per-host budgets. Structured extraction with schema and evidence, JSON/CSV download; compare two captured pages in a temporary session. Monitoring and collections need a separate opt-in retention policy; keep out of default product.

## Deployment constraints
Keep Netlify static frontend and Render Docker API initially. Render capacity drives queue/concurrency and worker isolation. Start one active browser job per process, fail with Retry-After, never run unbounded parallel browser instances. Measure p95 job latency, memory peak, rate of incomplete captures, blocked URLs and failures before raising limits. Deployment should be coordinated: current production only supports /scrape, whereas this UI requires /capture. Deploy to staging first; no production rollout until network enforcement and real browser acceptance pass.

## Acceptance criteria
1. Landing presents one composer; no sidebar or persistent history.
2. URL + instructions route into the selected job; follow-up with no URL uses active capture.
3. Capture is real, with source URL and observed/not inferred distinction; screenshot optional and bounded. All output controls work.
4. Download ZIP opens with required entries. Astro starter is clearly identified as scaffold and installs/builds when dependencies are available.
5. Errors and overload have honest recoverable UI; stop does not claim cancellation of server worker.
6. Keyboard, mobile, reduced motion and confirmed reset tested. No saved content on refresh.
7. Security, production egress, admission, tests/build and deployment gates met before enabling the new route.

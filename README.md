# Grabby Studio

Grabby is evolving into an ephemeral web-to-context studio. Capture content, inspect observed design tokens and sections, discover same-site links, and export a context pack or generic original Astro starter. See [STUDIO-OVERHAUL.md](STUDIO-OVERHAUL.md) for the implementation, setup, deployment gate, and roadmap. The legacy Markdown endpoint remains available; the new UI requires the studio capture API.

![Grabby logo](https://res.cloudinary.com/dgtoh3s2a/image/upload/v1777301965/grabby_uwvtql.png)

## Contributor Startup

If you want to contribute, start with [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md). It defines the issue approval flow, fork-and-PR process, Bun-only package policy, local setup steps, naming rules, and pull request expectations.

## Architecture

- `apps/web`: static TypeScript + SCSS frontend
- `apps/api`: Fastify + Playwright scrape service
- `packages/core`: shared extraction and markdown conversion logic

## Local Setup

```bash
bun install
bun run dev
```

Web runs with Vite in `apps/web`, API runs on `http://localhost:3001`.

## Local Parity Mode (Recommended)

Use this mode to match production behavior: run frontend on host and API in Docker.

1. Copy env defaults:

```bash
cp .env.local.example .env.local
cp apps/web/.env.local.example apps/web/.env.local
```

2. Build and start API container:

```bash
bun run dev:api:docker:build
bun run dev:api:docker:up
```

3. Start frontend on host:

```bash
bun run dev:web
```

4. Validate:

```bash
curl http://localhost:3001/health
```

Then scrape from the web UI at `http://localhost:5173`.

### If port 3001 is busy

Set an alternate API port for Docker before startup:

```bash
API_PORT=3002 bun run dev:api:docker:up
```

And set `VITE_API_BASE_URL` to the same port in `apps/web/.env.local`.

## Host-Only Mode (Fallback)

```bash
bun run dev
```

Use this only for quick debugging. On some Windows hosts, Playwright can fail to launch bundled Chromium reliably due to local GPU/virtualization runtime behavior.

## Troubleshooting Parity Mode

- API unhealthy: rebuild and restart container.
  - `bun run dev:api:docker:down`
  - `bun run dev:api:docker:build`
  - `bun run dev:api:docker:up`
- Scrape failure: inspect container logs first.
  - `bun run dev:api:docker:logs`
- Keep acceptance validation in parity mode (Docker API), not host-only mode.

## Studio usage

1. Start the local monorepo with Docker parity or host mode.
2. Paste a public HTTP(S) URL with a short brief into the composer.
3. Use Auto, Capture, Inspect, Explore, or Build to choose the workflow.
4. Review the Content, Visual, Design and Pages tabs.
5. Copy or download an artifact, export the context ZIP, or export an original Astro scaffold in Build mode.
6. Start a new session to discard the temporary state. There is no account or persistent history.

The new endpoint is production-gated until network egress restrictions are enforced. See STUDIO-OVERHAUL.md before deploying. Legacy /scrape remains available; it is not used by the studio UI.
## Quality Commands

```bash
bun run typecheck
bun run lint
bun run test
bun run build
bun run format:check
```

Pre-commit checks run lint, typecheck, test, and scoped formatting checks.

## Deployment

- Frontend: Netlify via `netlify.toml`
- API: Render via `render.yaml` and `apps/api/Dockerfile`

### Required environment variables

- Netlify (`apps/web` build):
  - `VITE_API_BASE_URL=https://grabby-b4e3.onrender.com`
- Render (`apps/api` runtime):
  - `WEB_ORIGINS=https://grabby.lol,https://www.grabby.lol,https://grabby-c.netlify.app`

Important: set origin values without a trailing slash to avoid strict CORS origin mismatch.

## Release and CI Status

- Pull requests and `main` pushes run CI checks for:
  - web (`typecheck`, `lint`, `test`, `build`)
  - api + core (`typecheck`, `lint`, `test`, `build`)
  - API Docker image build validation
- Release workflow (`.github/workflows/release.yml`) is tag-driven (`v*`) and manual-dispatch capable.
- Release publishes GitHub release notes plus status artifacts for web, api, and docker verification.

## Constraints

- Deterministic linear markdown output
- JS-heavy pages supported through headless rendering
- Business logic isolated to `packages/core`

# Studio interaction contract

- Session data lives only in JS memory; refresh or confirmed New session wipes it. Downloads intentionally persist on the user's device. No server-side capture storage is added. Infrastructure logs are a separate retention surface.
- Auto routes an explicit URL and brief by deterministic intent. Capture / Inspect / Explore / Build override Auto. Follow-ups use the last successful source. Explicit mode wins. One URL per job; reject ambiguous multiple URLs.
- A job has idle, waiting, success, partial, failed, stopped states. Show truthful status, prevent duplicate submissions, preserve the previous workbench if a new capture fails. Stop cancels the client wait, not a guaranteed server cancellation.
- Content, Visual, Design and Pages are peer tabs. Native button tablist with arrows/Home/End, selection and associated panels. Native section select provides a keyboard alternative to screenshot clicking.
- Screenshot shows the observed page, not a recreated site. Clicking chooses the smallest matching captured section. Missing screenshot leaves content/design usable.
- Copy has clipboard-failure fallback; download always produces explicit artifacts; no fake exports. New session uses app-owned dialog with focus on keep.
- Build produces a generic original Astro starter and source context; no LLM execution or proprietary cloning. Explicitly communicate scaffold status.
- Canonical ownership: form and mode controls in index.html/main.ts; native section select; notifications in #feedback and message log; scrollbars in base/_reset.scss; tabs in main.ts. Source is one transient capture at a time, not CRUD. No persistence or hidden data collection.
- WCAG 2.2 AA target: keyboard controls, labels, contrast, visible focus, reduced motion. Verify with keyboard and mobile viewport; do not claim compliance without tests.


## Canonical UI Map

Appearance uses a native dialog with labeled theme and accent radio groups. Choices survive New session in memory and reset on reload. The composer skip link and View results action move keyboard focus directly to the input and selected result tab. Token buttons copy the observed CSS value and report status through the feedback region.

| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
|---|---|---|---|---|
| Select/Listbox | Native section select | index.html + main.ts | native | keyboard selection |
| Form | Multiline welcome and single-line follow-up | index.html + main.ts | composer | Enter to submit, error, retry |
| Disclosure | Active session task modes | index.html + main.ts | options, choices | Plus opens, Escape returns focus, selection focuses the input |
| Scrollbar | Global stylesheet | styles/base/_reset.scss | standard | desktop and mobile |
| Toast | Inline status/message log | main.ts | status, error | live feedback |
| Tabs | Studio tab list | index.html + main.ts | native buttons | arrow keys, Home, End |

# JoyHouse DSH product repository

This repository owns the JoyHouse desktop product and its DSH Host, Client, and bundle plugins.

Active checkout: `/Users/joyhouse/workspace/train-child/joyhouse-desktop`. The user requested a writable copy in the current workspace; the previous checkout under `/Users/joyhouse/workspace/deepseek/` is preserved. Continue product work and commits here, using the latest agreed plan rather than the retired standalone Harness fork.

- `upstream/deepseek-harness/` is a pinned, read-only Git submodule. Never implement JoyHouse features or commit patches inside it.
- Record the exact upstream source commit and runtime artifact version independently in `upstream.json`.
- Product UI belongs in `packages/`; extend documented DSH slots and services instead of copying upstream UI files.
- Native lifecycle, installation, updates, recovery, and privileged operations belong in `apps/desktop`; browser code must use a Host-side capability rather than direct filesystem, shell, credential, or payment access.
- Update the upstream pin through `pnpm upstream:pin`, keep the gitlink and metadata change together, and run `pnpm check` before accepting the update.
- Keep stable releases on an approved runtime pin. Upstream candidates enter through review and compatibility checks, never an unverified startup-time `latest` update.

## Current product direction (2026-11-08)

- The user selected this repository as the canonical JoyHouse product. Implement the latest agreed Island integration plan here; previous standalone product plans are superseded.
- Port the Island Host prototype as a product plugin and qualify it against this repository's pinned runtime. Do not copy a newer runtime pin or import the old fork's upstream source as an integration shortcut.
- Preserve existing workbench, knowledge, gateway, and native lifecycle work. Plugin versions and runtime versions are separate release coordinates.
- Keep prototype evidence distinct from real Desktop acceptance and production releases.

## Local-first product (2026-11-08)

- JoyHouse is an independent desktop product built on DeepSeek Harness through Host, Client, and bundle plugins; upstream source remains unmodified.
- Local Harness use and personal model credentials must work without a JoyHouse gateway, subscription, or Island connection. Reuse official model onboarding/settings and preserve user-selected model routes.
- Hosted models are opt-in settings. Island is optional; a browser link is not device pairing or agent collaboration. Keep unimplemented integration clearly distinguished from working features.
- Follow upstream through reviewed version tuples and compatibility checks; never promise all third-party plugins or newer runtime capabilities work without qualification.

## Personal library (2026-11-08)

- `packages/joyhouse-dsh-knowledge` owns the independent personal library plugin, its UI, locale and vault client. Workbench must not import or bundle it.
- Keep users’ existing vault paths, Markdown notes and image files intact. Daily logs reopen existing files instead of replacing writing. No implicit upload to Island or model services.
- Desktop product manifest schema 3 retains the primary plugin and adds independently verified `plugins` artifacts. Build, install, validate and upgrade every declared extension together with its compatible runtime.

## Brand and theme (2026-11-08)

- Product display name: **Joyhouse Life OS**. Preserve package IDs, profile IDs and data directories across this rename.
- Product plugins inherit Harness semantic CSS tokens for light, dark and system themes. Do not maintain a separate fixed dark palette.
- Footer entries stack vertically in expanded and collapsed views. Style the documented `[data-slot="sidebar.footer.action"]` outlet; its inline `display: contents` means styling a direct child’s parent with `:has()` does not control layout.
- Workbench and library use neutral line icons sized like the settings icon, not letter badges.

## Optional library sync (2026-11-08)

- `services/library-sync` owns the independent SQLite-backed cloud service. Device credentials are account/vault scoped and revocable; do not reuse model gateway or Island credentials.
- Libraries remain local by default. Upload requires explicit per-library connection; sync never grants agent/model access. Keep credentials and sync baselines outside the vault in the native host's private data directory.
- Preserve all conflicting content. Use baseline/hash comparisons, compare-and-swap remote revisions, retained deletion tombstones, and recovery copies. Never treat partial directory scans, unreadable files or missing remote history as intentional deletion.
- Primary web identity uses Joyhouse WeChat OAuth authorization code + PKCE. Existing libraries require both a verified identity and a valid original device credential to bind; never infer ownership from names or legacy account labels. Keep scoped device connection files for desktop sync and advanced login. Distinguish automated checks from actual QR scanning and two-device desktop acceptance.

## Cloud library web (2026-11-08)

- `packages/joyhouse-library-web/src` owns the browser UI; `services/library-sync/web*.mjs` and `identity.mjs` own same-origin HTTP/session endpoints. Include both directories in releases.
- Web login uses the registered Joyhouse OAuth client and a trusted server-side token exchange. An unbound identity has no library access. Persist library ownership separately from legacy account labels; preserve existing device permissions. Use HttpOnly secure sessions and do not store device tokens in browser persistence or URLs. Advanced device-file sessions re-check revocation and cannot manage account ownership.
- Browser recovery only copies an existing version into a new path. Keep arbitrary desktop commit APIs bearer-only; require Origin and CSRF validation for web mutations.
- Render note content as text/known DOM nodes, never raw HTML. Load only authenticated vault images, not remote tracking images. Keep public static pages separate from private content.

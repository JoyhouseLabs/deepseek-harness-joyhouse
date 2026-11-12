# JoyHouse DSH product repository

This repository owns the JoyHouse desktop product and its DSH Host, Client, and bundle plugins.

Active checkout: `/Users/joyhouse/workspace/train-child/joyhouse-desktop`. The user requested a writable copy in the current workspace; the previous checkout under `/Users/joyhouse/workspace/deepseek/` is preserved. Continue product work and commits here, using the latest agreed plan rather than the retired standalone Harness fork.

- `upstream/deepseek-harness/` is a pinned, read-only Git submodule. Never implement JoyHouse features or commit patches inside it.
- Record the exact upstream source commit and runtime artifact version independently in `upstream.json`.
- Product UI belongs in `packages/`; extend documented DSH slots and services instead of copying upstream UI files.
- Native lifecycle, installation, updates, recovery, and privileged operations belong in `apps/desktop`; browser code must use a Host-side capability rather than direct filesystem, shell, credential, or payment access.
- Update the upstream pin through `pnpm upstream:pin`, keep the gitlink and metadata change together, and run `pnpm check` before accepting the update.
- Keep stable releases on an approved runtime pin. Upstream candidates enter through review and compatibility checks, never an unverified startup-time `latest` update.
- Runtime packaging is now owned by Joyhouse under `runtime/`, intended for the standalone `JoyhouseLabs/joyhouse-harness-runtime` repository. Use exact official npm packages and our reviewed lock/build/smoke/release pipeline. Desktop runtime pins now accept only Joyhouse releases with all four verified asset digests. Check the installed build receipt as well as the version so a same-version third-party package cannot bypass migration. Preserve standalone packaging fixes in the runtime mirror.

## Unified cloud migration plan (2026-11-12)

- Read `docs/cloud-migration-plan.md` and `docs/migration/README.md` before cross-project migration work. M0 source preservation, database/file restore and legacy Web/library boot checks have evidence; remaining protocol/dependency gates are not complete. The new cloud and four-module migration have not shipped.
- The user requires an owned cloud plugin catalog. Read `docs/plugin-registry-plan.md`: own catalog/releases/artifacts/compatibility/receipts, reuse official Harness installation/loading through a qualified adapter, and keep installation separate from data/model/tool grants. Preserve upstream package formats. Existing Python `/Users/joyhouse/workspace/joyhouse-cloud` is a legacy dependency, not an empty directory to overwrite; the new TS cloud candidate name is `joyhouse-lifeos-cloud`, subject to remote-name inspection.
- Desktop stays here; a proposed sibling `joyhouse-lifeos-cloud/` owns the future unified Web/API/task service and plugin catalog. `app.joyhouse.chat` becomes the user entry and `cloud.joyhouse.chat` retains device/legacy API compatibility. Preserve existing Capture, OAuth callbacks, sync revisions and device scopes until their individual migration gates pass.
- Health, library, creator and personal growth are the four target domains. Sync, model access, team sharing and tool execution are separate grants. Super-Agent is a pinned, optional planning adapter; Harness remains the execution runtime, and deterministic services own permissions, leases and retries.
- The target Cloud owns cross-device task assignment; Island retains resident/world facts. During transition each legacy task has one authority and one dispatcher. Do not create duplicate Cloud execution for an existing Island task or retire the old writer while it still owns work.
- Keep single-writer cutovers and data-preserving rollback. A source commit, imported snapshot or green unit test does not establish production migration. Do not delete the legacy Electron/Core implementation before feature and data parity or an explicit retirement decision.

## Current product direction (2026-11-08)

- The user selected this repository as the canonical JoyHouse product. Implement the latest agreed Island integration plan here; previous standalone product plans are superseded.
- Port the Island Host prototype as a product plugin and qualify it against this repository's pinned runtime. Do not copy a newer runtime pin or import the old fork's upstream source as an integration shortcut.
- Preserve existing workbench, knowledge, gateway, and native lifecycle work. Plugin versions and runtime versions are separate release coordinates.
- Keep prototype evidence distinct from real Desktop acceptance and production releases.

## Runtime development and distribution (2026-11-11)

- `pnpm desktop:dev` prepares/reuses `runtime/node_modules` from the reviewed official npm lock and launches the full desktop with `JOYHOUSE_DEV_RUNTIME_DIR`. This override is debug-only; do not fake a release build receipt. Validate the actual CLI version, source pin, lock and native dependencies. ZIP install/update/switch paths must not run in local development mode or overwrite this directory.
- Keep execution paths separate from AppData installation paths. Release builds ignore the local development override and retain exact version/build receipt/SHA-256 checks. `desktop:dev:packaged` tests that release installation path.
- `JOYHOUSE_RUNTIME_DOWNLOAD_BASE_URL` is an optional HTTPS directory (runtime environment overrides build default). Construct `<base>/<release-tag>/<asset-name>` and try it before GitHub. Only that origin/path is additionally trusted; validate redirects and every downloaded asset against the trusted product digest, including fallback sources. Never derive trusted hashes from the mirror or turn off integrity checks to fix connectivity.
- Do not claim an OSS/CDN is deployed until an actual endpoint and uploaded assets have been verified. Local CLI/native checks are not desktop UI acceptance.

## Local-first product (2026-11-08)

- JoyHouse is an independent desktop product built on DeepSeek Harness through Host, Client, and bundle plugins; upstream source remains unmodified.
- Local Harness use and personal model credentials must work without a JoyHouse gateway, subscription, or Island connection. Reuse official model onboarding/settings and preserve user-selected model routes.
- Hosted models are opt-in settings. Island is optional; a browser link is not device pairing or agent collaboration. Keep unimplemented integration clearly distinguished from working features.
- Follow upstream through reviewed version tuples and compatibility checks; never promise all third-party plugins or newer runtime capabilities work without qualification.

## Harness UI boundaries and upgrade expectations (2026-11-09)

- Preserve the native Harness chat, sessions, workspace, model settings, tool approvals and plugin management. Add JoyHouse features through documented plugin slots and services; do not copy or rewrite the upstream Web UI to add product features.
- Brand customization uses `sidebar.brand.mark` and `sidebar.brand.name`; product navigation uses `sidebar.footer.action`; hosted-model settings use `settings.section`. Workbench and personal-library screens remain independently owned product plugin UI under `packages/`.
- The sidebar footer's vertical arrangement is a deliberate CSS override of the documented slot outlet. Keep such overrides narrow and identifiable, and check them when upstream layout changes. Do not expand them into broad global restyling or brittle internal DOM manipulation.
- Distinguish the unmodified Harness core/Web UI from the customized desktop shell. `apps/desktop` was imported from `deepseek-harness-desktop` and contains maintained JoyHouse changes for runtime installation, plugin loading, native files, clipboard, sync and permission bridges. Never describe the whole desktop product as an unmodified upstream application.
- Harness 0.2 browser authentication is part of the native lifecycle: capture only the owned process’s official loopback launch URL, keep it and its cookie in memory, reject stale process output, clear on exit, and redact tokens before logging. Keep the diagnostic service URL clean. Native API requests use authenticated, proxy-free loopback clients and the pinned Remote wire contract. Never disable upstream authentication to make a desktop upgrade boot.
- Development shell, Vite/HMR and Harness iframe must use `127.0.0.1`, not a `localhost`/`127.0.0.1` mixture: upstream browser authentication uses `SameSite=Strict`. Mount only a current authenticated launch URL after health succeeds, refresh it on iframe reload, and never silently fall back to a bare service URL in browser-open/copy actions. Backend health authentication does not establish the WebView's cookie. Verify packaged-app cookie behavior separately; the development-origin fix alone is not packaged-app acceptance.
- Track Harness runtime upgrades and desktop-shell updates separately. Runtime upgrades require compatibility checks for slot contracts, semantic theme tokens, profile/plugin loading and native bridges; desktop-shell changes need their own review and merge work. Use `docs/upstream-update.md` and `docs/tauri-integration.md` for the concrete workflow.
- Upgrade claims must reflect evidence: this separation reduces upstream source conflicts, but does not guarantee zero adaptation or seamless compatibility with every ecosystem plugin. Review a third-party plugin's runtime requirements, operating-system assumptions and native dependencies before claiming it works in Joyhouse Life OS.
- When explaining the architecture, distinguish observed source state, packaged runtime versions and actual running-app verification. Read current code and `upstream.json`; do not infer that a deployed or running app contains the latest local changes.

## Personal library (2026-11-08)

- `packages/joyhouse-dsh-knowledge` owns the independent personal library plugin, its UI, locale and vault client. Workbench must not import or bundle it.
- On Harness 0.2.2-rc.1, product file/creator endpoints use the official owner-only `connection.fetch.register` exact routes under `/api`, with validated Connection envelopes. Do not restore dedicated `connection.rpc.handle` routes: that path fails under real Cordis service-proxy injection in this runtime. Test plugin mounting and requests with real Cordis, HostConnectionService and the official Client `installConnection` HTTP envelope path, not only plain-object mocks. Client RPC uses channel `/api` plus endpoint `joyhouse-vault/call` or `joyhouse-creator/call`; multi-segment channel names such as `/api/joyhouse-vault` are invalid. Container-query panes must have explicit flex/stretch sizing; DOM-only tests do not establish visible layout.
- Library 0.4+ must also work as an independent plugin on the pinned original Harness Web profile. Its own owner-only, loopback Host RPC owns a fixed local vault namespace; never require Workbench or a Joyhouse gateway. Joyhouse Desktop keeps its existing native vault path and sync bridge; do not silently migrate or fall back after a native write failure. Native folder selection and cloud sync remain explicit Desktop enhancements.
- Keep Markdown portable. Provide accessible formatting buttons and preview for nontechnical users; preserve selection, surrounding text, image paste, autosave conflicts and drafts across native navigation. Do not describe a toolbar-assisted textarea as WYSIWYG.
- Library organization uses explicit `parent` metadata for children; ordinary links only populate outgoing links/backlinks. Keep Desktop Rust and standalone Host indexing consistent. Tags remain note-owned Markdown metadata/text, with automatic library-wide counts; the UI must explain scope. Keep deletion in the More menu with confirmation, preserve drafts on failure, and do not silently alter unrelated metadata.
- Use application-owned dialogs for note creation, rename and delete; embedded WebViews may suppress browser `prompt`/`confirm`. Note mutations must report success, failure or no change; failures retain forms/drafts and display dismissible error toasts. Rename must offer explicit visible-title synchronization, preserve unrelated content, and keep the save target on the new path if a later title write fails. Do not imply other notes’ references were rewritten.
- Library transient menus dismiss on outside pointer/click, keyboard focus leaving them, and Escape without consuming another control’s action. Menu triggers use a transparent background and neutral label by default, with subtle neutral hover/open feedback; reserve business-color selection styling for persistent modes. Edit/preview selection must have visible semantic-theme background/border feedback as well as `aria-pressed`; do not give both modes identical active styling.
- Library slots declare the `joyhouse.knowledge` locale namespace so Harness supplies revision-aware translations. Locale changes must not reload/remount the vault editor or discard caret, draft or form state. Store feedback keys rather than translated strings; generate new templates in the selected language, but never translate existing user notes, filenames or tags implicitly. Keep English/Chinese key sets complete.
- Keep users’ existing vault paths, Markdown notes and image files intact. Daily logs reopen existing files instead of replacing writing. No implicit upload to Island or model services.
- Desktop product manifest schema 3 retains the primary plugin and adds independently verified `plugins` artifacts. Build, install, validate and upgrade every declared extension together with its compatible runtime.

## Public library distribution (2026-11-12)

- The MIT-licensed public plugin lives at `JoyhouseLabs/joyhouse-dsh-knowledge`. Export with `node scripts/export-library.mjs <standalone-checkout>` using explicit source/test allowlists and a standalone exact lockfile. Reconcile public contributions before exporting; never publish product history, user vaults, profiles or credentials.
- Keep public docs and workflow sources in `packages/joyhouse-dsh-knowledge/open-source`. Release prebuilt tarballs with checksums; Git-source installs are not supported without a build lifecycle. Qualify against the exact official CLI in a fresh `DSH_HOME`, without Workbench or Desktop. Distinguish automated Host/Client/HTTP checks from observed browser and packaged desktop acceptance.

## Creator studio (2026-11-09)

- `packages/joyhouse-dsh-creator` owns the independent TypeScript creator plugin. Reference the old `/Users/joyhouse/workspace/joyhouse-lifeos` domain workflows without importing its Electron/Vue shell or changing Harness core.
- Keep creator identities isolated; projects freeze profile, topic and reference snapshots. Generated style/draft results remain candidates until explicitly adopted. Preserve draft revisions and reject stale edits.
- Reuse Harness model configuration and `ctx.llm`; do not create a parallel agent runtime or expose credentials to Client code. Generation requires explicit model selection and consent for the selected material.
- Profile assistance uses the unsaved form and explicit brief, with creator-specific instructions and validated field suggestions. It must work before an identity exists, ask for missing facts, and never infer personal credentials from a nickname. Applying a suggestion only edits the form; persistence requires Save. Cancel on leaving the form and protect edits made after generation began.
- The plugin Host may persist its fixed private SQLite namespace under `$DSH_HOME/joyhouse/creator`; domain RPC must not expose arbitrary paths, shell or credentials. Require loopback binding and loopback RPC authority. General native capabilities stay in `apps/desktop`.
- Creator data is local and separate from library sync and Island. Text analysis is not image/video analysis; copy packages and scripts are not rendered media or published posts. Do not claim scraping, social-platform publishing or cloud sync until implemented and verified.
- Include the creator extension in profile metadata, artifact staging, native allowlists and compatibility checks. Keep browser, real-model and signed-release acceptance distinct from automated tests.

## Product module navigation (2026-11-11)

- Workbench, library and creator open in the right content area by default. Keep the native sidebar visible for switching modules. Each header provides the shared **Focus mode / Exit focus** and **Back to chat** controls. Focus occupies the application content viewport, not OS fullscreen; Escape exits focus first, then returns to chat.
- Workbench owns the navigation service, a uniquely keyed native `main` mount, and a persistent `shell.overlay` occupant declaring the product-owned `joyhouse.workspace` slot. Route through `ctx.layout.selectPanel`; never replace the native conversation key. Creator registers its pane there. The standalone library owns its own keyed `main` (`joyhouse-library`) and persistent overlay; it must not require the workbench navigation service. `packages/joyhouse-ui` supplies Workbench/Creator navigation primitives. The library owns its small equivalent navigation module so the public checkout has no private workspace dependency. Do not copy upstream UI or replace `root`, `sidebar`, `conversation` or `details` occupants.
- Keep visited panes mounted and hide inactive panes. Switching modules, returning to chat and toggling focus must preserve unsaved fields, editor state and scroll. This is in-memory continuity, not automatic persistence: creator still requires Save; library retains its autosave. Internal creator navigation that discards a form still needs its existing unsaved-edit guard.
- Harness 0.2 provides native keyed `main` routing. Native layout owns sidebar and content geometry; do not measure sidebar widths. Keep a stable product-owned portal container and move it between the native mount and a hidden parking mount when native routes unmount, preserving visited editors. Only during focus mode, temporarily set and restore `inert` on documented sidebar/rightbar/shell.leading/shell.bottom anchors. Verify routing, portal retention, overlays and focus behavior during upgrades.
- Harness owns the native chat lifecycle; selecting a different session or native panel exits the product module without overriding that destination. Keep an explicit Back to chat button for returning to the same session. Focus/Escape handlers belong to the product pane, not global document listeners. Preserve native settings and approvals.
- Use container-based responsive layouts because the usable width changes with sidebar size and focus mode. Keep headers visible and let module contents scroll using flex/min-height sizing. Check sidebar expanded/collapsed, switching with drafts, focus toggles, keyboard access, and light/dark themes; distinguish automated checks from running desktop acceptance.

## Brand and theme (2026-11-08)

- Product display name: **Joyhouse Life OS**. Preserve package IDs, profile IDs and data directories across this rename.
- Sidebar header uses the full, single-line name **Joyhouse Life OS** through `sidebar.brand.name` (updated 2026-11-12). Keep the text at 16px with zero added letter spacing, vertically centered, without ellipsis or a second line; preserve space for the mark and collapse control. Do not shorten it to Life OS. This display label does not rename package IDs or data directories.
- Product plugins inherit Harness semantic CSS tokens for light, dark and system themes. Do not maintain a separate fixed dark palette.
- Footer entries stack vertically in expanded and collapsed views. Style the documented `[data-slot="sidebar.footer.action"]` outlet; its inline `display: contents` means styling a direct child’s parent with `:has()` does not control layout.

### Sidebar plugin entry standard (2026-11-11)

- Apply this standard to workbench, personal library, creator and every future sidebar plugin entry. Use the pinned Harness native Settings trigger as the alignment reference; do not resize or reposition each plugin independently.
- Use neutral line SVG icons with `currentColor`, consistent stroke weight and a non-shrinking icon box. No letter badges or raster images for these navigation entries. Set both SVG width/height and flex basis to **16px expanded / 18px collapsed**.
- Expanded button (Harness 0.2): `height: 42px`, `width: 100%`, `margin: 4px 0`; inherit `--dsh-sidebar-row-padding` (12px), `--dsh-sidebar-paint-inset` (3px), and `--dsh-sidebar-label-gap` (6px). Use transparent inline borders of the paint inset, horizontal padding of row padding minus paint inset, `background-clip: padding-box`, and `--dsw-radius-md` (12px). Center content vertically and left-align it so all icon centers and label starts align with Settings.
- Collapsed button: **36 × 36px**, `margin: 8px 0 10px`, zero padding/gap, centered icon, zero inline border and the native 12px radius. Hide labels while retaining an accessible name and tooltip/title. Keep entries vertically stacked.
- Use `box-sizing: border-box`, no block border, no flex shrinking, inherited font family, **14px font / 22px line height**. Labels use one line with ellipsis instead of pushing the icon or changing row height. Preserve keyboard focus visibility and use the Harness semantic hover token.
- Each entry wrapper is a flex column, `min-width: 0`, full width when expanded and 36px when collapsed. The documented `[data-slot="sidebar.footer.action"]` outlet uses `display: flex !important`, column direction, stretch alignment and **gap: 0**; button margins own vertical spacing. Do not introduce per-entry transforms, extra offsets or broad CSS overrides of upstream Settings.
- When changing or adding entries, check both sidebar states, icon and text alignment against Settings, keyboard focus, hover and light/dark themes. Use existing presentation, type and build checks; do not claim visual acceptance without observing the running UI. During Harness upgrades, compare the pinned `ui-settings-general` trigger geometry and update all product entries together if adaptation is needed.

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

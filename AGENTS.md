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

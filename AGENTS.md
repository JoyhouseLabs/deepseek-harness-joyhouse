# JoyHouse DSH product repository

This repository owns the JoyHouse desktop product and its DSH Host, Client, and bundle plugins.

- `upstream/deepseek-harness/` is a pinned, read-only Git submodule. Never implement JoyHouse features or commit patches inside it.
- Record the exact upstream source commit and runtime artifact version independently in `upstream.json`.
- Product UI belongs in `packages/`; extend documented DSH slots and services instead of copying upstream UI files.
- Native lifecycle, installation, updates, recovery, and privileged operations belong in `apps/desktop`; browser code must use a Host-side capability rather than direct filesystem, shell, credential, or payment access.
- Update the upstream pin through `pnpm upstream:pin`, keep the gitlink and metadata change together, and run `pnpm check` before accepting the update.
- Keep stable releases on an approved runtime pin. Upstream candidates enter through review and compatibility checks, never an unverified startup-time `latest` update.

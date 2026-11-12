# Joyhouse Work OS Harness plugin

Host/client/bundle plugin pinned to Harness 0.2.2-rc.1. The Joyhouse workbench supplies
the shared workspace slot; this plugin adds the enterprise entry and research workflow.
It does not replace native chat, models, tools, approvals or plugin management.

Canonical source: `joyhouse-workos/packages/dsh-workos`. The Desktop copy is exported by
`pnpm desktop:export`; verify using `node scripts/export-desktop.mjs --check` in Work OS.

Local drafts: `$DSH_HOME/joyhouse/workos/drafts.sqlite`, separate from personal libraries.
Set `JOYHOUSE_WORKOS_URL` (HTTPS origin; explicit loopback HTTP for testing) and
`JOYHOUSE_WORKOS_TOKEN` (user/project-scoped product credential) in the Harness Host
environment. Never use a Runtime Service or Operator token here. No default server.

Saving is local. Confirming sends the reviewed plan and reference links. Requests freeze
before networking; after a timeout retry the same task. This version polls status on
request and records acceptance for exact artifact digests. It does not answer Runtime
input requests or execution approvals, perform local task handoff, or silently fallback.
Choose a background, read-only research EntryPoint compatible with that limited scope.

# Tauri integration boundary

The former `deepseek-harness-desktop` repository has been imported with history at `apps/desktop`. This document owns the migration from its upstream-compatible Web launcher into the JoyHouse-managed product runtime.

## Target launch model

The JoyHouse desktop release owns one tested tuple:

```text
desktop release
├── DSH runtime artifact version + digest
├── upstream source commit (audit input)
├── @joyhouse/dsh-workbench tarball version + digest
└── managed `joyhouse` profile schema version
```

The Tauri application must verify and install that tuple before launching `dsh --profile joyhouse`. A stable build must not combine the managed JoyHouse profile with an arbitrary user-local DSH or a newly discovered `latest` core.

The stock `web` profile remains available as an upstream compatibility path. Developer mode may explicitly select a local DSH, but that selection is outside the stable JoyHouse compatibility promise.

## Existing Tauri integration points

The current Rust implementation already has the required seams:

| Existing area | Current responsibility | JoyHouse change |
| --- | --- | --- |
| `src-tauri/src/service/download/core.rs` | Discovers the newest `deepseek-harness-pkg` release | Resolve an approved channel manifest and exact runtime artifact instead of treating newest as stable-compatible |
| `src-tauri/src/service/core/source.rs` | Selects local or app-managed DSH, with local preferred | Force the app-managed pinned runtime for the managed `joyhouse` profile; expose local selection only as an explicit developer/compatibility mode |
| `src-tauri/src/service/profile/mod.rs` | Creates profiles with the official base and Web bundles | Add a product-managed `joyhouse` profile using `integration/profile.manifest.json`; keep the stock `web` tuple unchanged |
| `src-tauri/src/service/plugin/install.rs` | Runs profile-scoped pnpm operations | Add an idempotent internal-artifact install path that verifies the bundled tarball digest and records the exact dependency without treating it as a community plugin |
| `src-tauri/src/service/workflow/mod.rs` | Starts Node and `dsh --profile ...` | Before spawn, validate the active managed tuple and fail into recovery instead of silently launching an incompatible core/plugin pair |
| `src-tauri/src/config/runtime.rs` | Produces core artifact URLs | Read runtime URL and digest from the signed JoyHouse channel manifest |

## Managed profile installation

For a new JoyHouse installation:

1. Install and verify the pinned DSH runtime artifact.
2. Create `$DSH_HOME/profiles/joyhouse` with the three ordered bundles in `integration/profile.manifest.json`.
3. Install the verified `@joyhouse/dsh-workbench` tarball into that profile using the bundled pnpm runtime.
4. Preserve the profile's standard hoisted linker and `autoInstallPeers: false`; official peers fall through to DSH's installation-owned profile module fallback.
5. Start DSH only after `lib/index.js`, `lib/client.js`, `cordis.patch.yml`, and the manifest version are present.

Do not paste the JoyHouse Loader row into a user patch during production installation. The package's `dsh.bundle.patch` owns that row, so uninstall, rollback, and version inspection remain atomic.

Existing user profiles are never rewritten merely because the desktop application updated. An explicit migration may create the managed `joyhouse` profile and select it, while the prior `web` profile stays intact for rollback and compatibility diagnosis.

## Release manifest requirements

The eventual signed channel manifest needs at least:

- schema version and channel;
- desktop version;
- DSH runtime version, artifact URL, SHA-256, and supported platform/architecture;
- upstream source repository and commit for audit;
- JoyHouse plugin version, artifact URL, and SHA-256;
- managed profile schema version;
- minimum and maximum desktop versions able to consume the tuple;
- rollback tuple identifier.

`upstream.json` remains the source-controlled compatibility record. The release pipeline projects its approved values into the signed channel manifest; the desktop application does not infer source provenance from an npm version or GitHub tag.

## Acceptance checks

The Tauri phase is complete when automated tests prove:

1. a clean install selects the managed `joyhouse` profile and pinned app core;
2. the rendered boot graph contains `@joyhouse/dsh-workbench`, official sidebar, conversation, tools, approvals, and workspace entries;
3. stock `web` launches without the JoyHouse bundle;
4. a runtime/plugin version mismatch stops before process spawn and opens recovery UI;
5. an invalid plugin digest cannot be installed;
6. offline startup uses the last verified tuple without querying `latest`;
7. a failed update rolls back the runtime, product tarball, profile selection, and tuple receipt together;
8. user-created profiles and patches remain unchanged.

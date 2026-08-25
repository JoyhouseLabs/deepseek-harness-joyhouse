# JoyHouse Desktop migration target

This directory is reserved for the JoyHouse-owned Tauri application.

The current Tauri implementation remains in the adjacent `deepseek-harness-desktop` repository while the DSH plugin and upstream pin become independently reproducible here. Moving the application is a separate history-preserving migration; no desktop source is copied or deleted during this foundation phase.

The desktop application will own native window lifecycle, runtime installation, signed updates, process supervision, startup and recovery screens, and narrowly scoped native bridges. Once DSH is ready, product pages inside the Harness renderer come from `@joyhouse/dsh-workbench` rather than a second long-lived iframe UI implementation.

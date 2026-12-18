# Discord Orb Completer

Setup script that builds Vencord with the `QuestAutocompleter` plugin and installs it into Discord.

## Project layout

- `QuestAutocompleter/` — plugin source (`index.tsx`, `native.ts`).
- `scripts/install.sh` — install on Linux.
- `scripts/install.ps1` — install on Windows (PowerShell).
- `scripts/install.cmd` — double-click launcher for `install.ps1`.
- `scripts/setup.mjs` — shared logic: downloads and builds Vencord and configures the client.
- `vencord/dist/` — prebuilt Vencord bundle (rebuilt by the script when needed).
- `LICENSE` — GPL-3.0.

The script keeps Node.js/pnpm and temporary build files in a cache outside the project (`~/.cache/discord-orb-completer` or `%LOCALAPPDATA%\discord-orb-completer`), so only the final `vencord/dist` stays in the project folder.

## Linux

```bash
bash scripts/install.sh
```

- If **Vesktop** is installed, the script sets its `vencordDir` and enables the plugin in settings. Vesktop must be closed before running the script (otherwise close it and run the script again).
- If official **Discord Desktop** is installed, the script also patches it using Vencord Installer and enables the plugin.
- `PLAY_ON_DESKTOP` / `STREAM_ON_DESKTOP` quests do not work in Vesktop (Discord responds `401 / 40001` to the heartbeat); completing game quests requires official Discord Desktop on Windows or Linux.

## Windows

1. Install regular **Discord Desktop** (not Vesktop).
2. Copy the project folder to Windows.
3. Run `scripts\install.cmd` (or in PowerShell: `powershell -ExecutionPolicy Bypass -File scripts\install.ps1`).

The script downloads Node.js 22+ and pnpm if needed, downloads Vencord, builds it with the plugin, and patches official Discord. Restart Discord afterwards — the plugin is already enabled.

If multiple Discord branches are installed (Stable / PTB / Canary), choose the one to patch:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install.ps1 --branch stable
```

If official Discord is installed in a non-standard location, the script will not find it (it checks the standard `%LOCALAPPDATA%\Discord*` paths).

## Options

- `--branch auto|stable|ptb|canary` — which official Discord branch to patch (default: `auto`).
- `--rebuild` — rebuild Vencord even if the existing build is up to date.
- `--skip-vesktop` — do not modify Vesktop settings.
- `--skip-discord` — do not install Vencord into official Discord.

## Changes from upstream

Based on `Seramicx/discord-quest-autocompleter` v1.3.0 (logic originates from the `aamiaa` gist), with four changes:

1. `isApp` in Vesktop is detected via `window.VesktopNative` as well.
2. In Vesktop, `PLAY_ON_DESKTOP` quests are skipped so they don't stall the queue.
3. In Vesktop, `STREAM_ON_DESKTOP` quests are skipped.
4. Added `quest_id` to the `/acf/quest/progress` request body in `native.ts` — without it achievement quests failed with `quest_id missing in request body`.

Vencord is built with `--disable-updater` so auto-updates cannot overwrite the custom plugin.

## Rewards

Completed quests remain unclaimed in the Quests section. Auto-claim (`autoClaim`) is off; it requires a captcha service API key (NopeCHA / CapSolver / 2Captcha) in the plugin settings.

## License

This project is licensed under **GNU GPL v3.0** — see [`LICENSE`](LICENSE).

It is based on:
- [`Seramicx/discord-quest-autocompleter`](https://github.com/Seramicx/discord-quest-autocompleter) (GPL-3.0) — `QuestAutocompleter` plugin logic;
- [`Vendicated/Vencord`](https://github.com/Vendicated/Vencord) (GPL-3.0, commit `69557744dcd57933f60172bb725d8967eb2b1b9f`) — mod loader and the build in `vencord/dist`; the corresponding Vencord sources are downloaded by the script from the official repository.

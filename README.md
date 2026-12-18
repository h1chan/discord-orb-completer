# Discord Orb Completer

Скрипт сам собирает Vencord с плагином `QuestAutocompleter` и устанавливает его в Discord.

## Что в папке

- `QuestAutocompleter/` — исходники плагина (`index.tsx`, `native.ts`).
- `scripts/install.sh` — установка на Linux.
- `scripts/install.ps1` — установка на Windows (PowerShell).
- `scripts/install.cmd` — запуск `install.ps1` двойным кликом.
- `scripts/setup.mjs` — общая логика: скачивает Vencord, собирает, настраивает клиент.
- `vencord/dist/` — готовый собранный Vencord (появляется после запуска скрипта).
- `LICENSE` — GPL-3.0.

Скрипт держит Node.js/pnpm и временные файлы сборки в кэше вне проекта (`~/.cache/discord-orb-completer` или `%LOCALAPPDATA%\discord-orb-completer`), в папке остаётся только готовый `vencord/dist`.

## Linux

```bash
bash scripts/install.sh
```

- Если установлен **Vesktop**, скрипт прописывает ему `vencordDir` и включает плагин в настройках. Перед запуском Vesktop должен быть закрыт (иначе скрипт попросит закрыть и запустить снова).
- Если установлен **официальный Discord Desktop**, скрипт также патчит его через Vencord Installer и включает плагин.
- `PLAY_ON_DESKTOP` / `STREAM_ON_DESKTOP` в Vesktop не работают (Discord отвечает `401 / 40001` на heartbeat); для игровых квестов нужен официальный Discord Desktop на Windows или Linux.

## Windows

1. Установи обычный **Discord Desktop** (не Vesktop).
2. Скопируй папку проекта на Windows.
3. Запусти `scripts\install.cmd` (или в PowerShell: `powershell -ExecutionPolicy Bypass -File scripts\install.ps1`).

Скрипт сам скачает Node.js 22+ и pnpm, если их нет, скачает Vencord, соберёт его с плагином и пропатчит официальный Discord. После этого перезапусти Discord — плагин уже включён.

Если установлено несколько веток Discord (Stable / PTB / Canary), можно указать нужную:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install.ps1 --branch stable
```

Если официальный Discord установлен в нестандартное место, скрипт его не найдёт (он проверяет стандартные пути `%LOCALAPPDATA%\Discord*`).

## Параметры

- `--branch auto|stable|ptb|canary` — какую ветку официального Discord патчить (по умолчанию `auto`).
- `--rebuild` — пересобрать Vencord, даже если сборка актуальна.
- `--skip-vesktop` — не трогать настройки Vesktop.
- `--skip-discord` — не устанавливать Vencord в официальный Discord.

## Что изменено относительно upstream

За основу взят `Seramicx/discord-quest-autocompleter` v1.3.0 (логика восходит к gist `aamiaa`), изменены 4 места:

1. `isApp` в Vesktop определяется и по `window.VesktopNative`.
2. В Vesktop пропускаются `PLAY_ON_DESKTOP`-квесты, чтобы не вешать очередь.
3. В Vesktop пропускаются `STREAM_ON_DESKTOP`-квесты.
4. В `native.ts` в запрос `/acf/quest/progress` добавлен `quest_id` — без него achievement-квесты падали с ошибкой `quest_id missing in request body`.

Сборка Vencord делается с `--disable-updater`, чтобы автообновление Vencord не затёрло кастомный плагин.

## Награды

Завершённые квесты ждут получения в разделе Quests. Авто-клейм (`autoClaim`) выключен; для него нужен API-ключ сервиса капчи (NopeCHA / CapSolver / 2Captcha) в настройках плагина.

## Лицензия

Проект распространяется под **GNU GPL v3.0** — см. [`LICENSE`](LICENSE).

Он основан на:
- [`Seramicx/discord-quest-autocompleter`](https://github.com/Seramicx/discord-quest-autocompleter) (GPL-3.0) — логика плагина `QuestAutocompleter`;
- [`Vendicated/Vencord`](https://github.com/Vendicated/Vencord) (GPL-3.0, commit `69557744dcd57933f60172bb725d8967eb2b1b9f`) — загрузчик мода и сборка в `vencord/dist`; соответствующие исходники Vencord скачиваются скриптом из официального репозитория.

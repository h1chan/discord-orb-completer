#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_DIR = path.join(ROOT, "QuestAutocompleter");
const VENCORD_OUT = path.join(ROOT, "vencord");
const DIST_OUT = path.join(VENCORD_OUT, "dist");
const BUILD_INFO = path.join(DIST_OUT, ".build-info");

const VENCORD_REF = process.env.VENCORD_REF || "69557744dcd57933f60172bb725d8967eb2b1b9f";
const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";

const CACHE_ROOT = IS_WIN
    ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "discord-orb-completer")
    : path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "discord-orb-completer");
const BUILD_DIR = path.join(CACHE_ROOT, "build");
const DOWNLOAD_DIR = path.join(CACHE_ROOT, "downloads");
const TOOLS_DIR = path.join(CACHE_ROOT, "tools");

let branch = "auto";
let skipVesktop = false;
let skipDiscord = false;
let rebuild = false;

function log(msg) {
    console.log(`[orb-completer] ${msg}`);
}

function fail(msg) {
    throw new Error(msg);
}

function printHelp() {
    console.log(`Использование: node scripts/setup.mjs [опции]

Опции:
  --branch <auto|stable|ptb|canary>  Какую ветку официального Discord патчить (по умолчанию auto)
  --rebuild                          Пересобрать Vencord, даже если сборка актуальна
  --skip-vesktop                     Не трогать настройки Vesktop (Linux)
  --skip-discord                     Не устанавливать Vencord в официальный Discord
  -h, --help                         Показать эту справку`);
}

function parseArgs() {
    const argv = process.argv.slice(2);
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === "-h" || arg === "--help") {
            printHelp();
            process.exit(0);
        } else if (arg === "--branch") {
            branch = argv[++i];
            if (!branch) fail("После --branch нужно указать ветку: auto, stable, ptb или canary");
        } else if (arg === "--rebuild") {
            rebuild = true;
        } else if (arg === "--skip-vesktop") {
            skipVesktop = true;
        } else if (arg === "--skip-discord") {
            skipDiscord = true;
        } else {
            fail(`Неизвестный аргумент: ${arg} (используй --help)`);
        }
    }
    if (!["auto", "stable", "ptb", "canary"].includes(branch)) {
        fail(`Неверная ветка "${branch}". Допустимо: auto, stable, ptb, canary`);
    }
}

const PATH_KEY = Object.keys(process.env).find(k => k.toLowerCase() === "path") || "PATH";

function envWithNode(extra = {}) {
    const nodeDir = path.dirname(process.execPath);
    const currentPath = process.env[PATH_KEY] || "";
    return {
        ...process.env,
        ...extra,
        [PATH_KEY]: currentPath ? `${nodeDir}${path.delimiter}${currentPath}` : nodeDir
    };
}

function runInherit(cmd, args, opts = {}) {
    const res = spawnSync(cmd, args, {
        stdio: "inherit",
        ...opts,
        env: envWithNode(opts.env)
    });
    if (res.error) throw res.error;
    if (res.status !== 0) fail(`${path.basename(cmd)} завершился с кодом ${res.status}`);
    return res;
}

async function download(url, dest) {
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return;

    log(`Скачивание: ${url}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const res = await fetch(url, {
        redirect: "follow",
        headers: { "User-Agent": "discord-orb-completer-setup" }
    });
    if (!res.ok || !res.body) fail(`Не удалось скачать ${url}: HTTP ${res.status}`);

    const tmp = `${dest}.part`;
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
    fs.renameSync(tmp, dest);
}

function extractArchive(archive, dest) {
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(dest, { recursive: true });

    if (!IS_WIN) {
        runInherit("tar", ["-xzf", archive, "-C", dest, "--strip-components=1"]);
        return;
    }

    const tarResult = spawnSync("tar", ["-xf", archive, "-C", dest, "--strip-components=1"], {
        stdio: "ignore",
        env: envWithNode()
    });
    if (tarResult.status === 0) return;

    const tmp = `${dest}.extract`;
    fs.rmSync(tmp, { recursive: true, force: true });
    const esc = p => p.replace(/'/g, "''");
    runInherit("powershell.exe", [
        "-NoProfile",
        "-Command",
        `Expand-Archive -LiteralPath '${esc(archive)}' -DestinationPath '${esc(tmp)}' -Force`
    ]);

    const top = fs.readdirSync(tmp, { withFileTypes: true }).find(e => e.isDirectory());
    if (!top) fail("Архив Vencord пуст");
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(dest, { recursive: true });
    fs.cpSync(path.join(tmp, top.name), dest, { recursive: true });
    fs.rmSync(tmp, { recursive: true, force: true });
}

function findNpmCli() {
    const nodeDir = path.dirname(process.execPath);
    const candidates = [
        path.join(nodeDir, "node_modules", "npm", "bin", "npm-cli.js"),
        path.join(nodeDir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js")
    ];
    return candidates.find(p => fs.existsSync(p)) || null;
}

function ensurePnpm(version) {
    const root = path.join(TOOLS_DIR, `pnpm-${version}`);
    const candidates = [
        path.join(root, "node_modules", "pnpm", "bin", "pnpm.mjs"),
        path.join(root, "node_modules", "pnpm", "bin", "pnpm.cjs"),
        path.join(root, "node_modules", "pnpm", "bin", "pnpm.js")
    ];
    const existing = candidates.find(p => fs.existsSync(p));
    if (existing) return existing;

    log(`Установка pnpm@${version}...`);
    fs.mkdirSync(root, { recursive: true });
    const npmArgs = ["install", "--prefix", root, "--no-audit", "--no-fund", `pnpm@${version}`];
    const npmCli = findNpmCli();
    const res = npmCli
        ? spawnSync(process.execPath, [npmCli, ...npmArgs], { stdio: "inherit", env: envWithNode() })
        : spawnSync(IS_WIN ? "npm.cmd" : "npm", npmArgs, { stdio: "inherit", env: envWithNode(), shell: IS_WIN });
    if (res.error) throw res.error;
    if (res.status !== 0) fail("Не удалось установить pnpm");

    const installed = candidates.find(p => fs.existsSync(p));
    if (!installed) fail("pnpm установлен, но файл запуска не найден");
    return installed;
}

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
        return {};
    }
}

function backupOnce(file) {
    if (fs.existsSync(file) && !fs.existsSync(`${file}.bak.orbcompleter`)) {
        fs.copyFileSync(file, `${file}.bak.orbcompleter`);
    }
}

function enablePluginInSettings(settingsFile) {
    if (fs.existsSync(settingsFile)) backupOnce(settingsFile);
    const data = readJson(settingsFile);
    if (!data.plugins || typeof data.plugins !== "object") data.plugins = {};
    const prev = data.plugins.QuestAutocompleter || {};
    data.plugins.QuestAutocompleter = {
        ...prev,
        enabled: true,
        autoAcceptQuests: prev.autoAcceptQuests ?? true,
        fetchIntervalMinutes: prev.fetchIntervalMinutes ?? 60,
        logProgress: prev.logProgress ?? true,
        achievementBypass: prev.achievementBypass ?? true,
        autoClaim: prev.autoClaim ?? false,
        captchaService: prev.captchaService ?? "nopecha",
        captchaApiKey: prev.captchaApiKey ?? ""
    };
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(settingsFile, JSON.stringify(data, null, 4));
}

function pluginHash() {
    const hash = createHash("sha256");
    hash.update(VENCORD_REF);
    for (const name of ["index.tsx", "native.ts"]) {
        const file = path.join(PLUGIN_DIR, name);
        if (!fs.existsSync(file)) fail(`Не найден файл плагина: ${file}`);
        hash.update(`\0${name}\0`);
        hash.update(fs.readFileSync(file));
    }
    return hash.digest("hex");
}

function isBuildCurrent(hash) {
    try {
        const required = ["renderer.js", "patcher.js", "vencordDesktopMain.js"];
        if (!required.every(f => fs.existsSync(path.join(DIST_OUT, f)))) return false;
        return fs.readFileSync(BUILD_INFO, "utf8").trim() === hash;
    } catch {
        return false;
    }
}

function validateDist(dist) {
    const read = name => fs.readFileSync(path.join(dist, name), "utf8");
    if (!read("renderer.js").includes("Vesktop heartbeats are rejected")) {
        fail("В сборке нет пропуска игровых квестов для Vesktop");
    }
    if (!read("vencordDesktopMain.js").includes("quest_id")) {
        fail("В сборке нет исправления achievement-квестов (quest_id)");
    }
    if (!read("patcher.js").includes("Updater Disabled: true")) {
        fail("Не удалось отключить автообновление Vencord в сборке");
    }
}

async function buildVencord(hash) {
    const ext = IS_WIN ? "zip" : "tar.gz";
    const archive = path.join(DOWNLOAD_DIR, `Vencord-${VENCORD_REF}.${ext}`);
    const url = `https://github.com/Vendicated/Vencord/archive/${VENCORD_REF}.${ext}`;
    await download(url, archive);

    log("Распаковка исходников Vencord...");
    fs.rmSync(BUILD_DIR, { recursive: true, force: true });
    extractArchive(archive, BUILD_DIR);

    const pkg = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, "package.json"), "utf8"));
    const packageManager = String(pkg.packageManager || "pnpm@12.15.0");
    if (!packageManager.startsWith("pnpm@")) fail(`Неожиданный packageManager: ${packageManager}`);
    const pnpmEntry = ensurePnpm(packageManager.slice("pnpm@".length));

    log("Копирование плагина QuestAutocompleter...");
    const userPlugins = path.join(BUILD_DIR, "src", "userplugins");
    fs.mkdirSync(userPlugins, { recursive: true });
    fs.cpSync(PLUGIN_DIR, path.join(userPlugins, "QuestAutocompleter"), { recursive: true });

    log("Установка зависимостей Vencord...");
    runInherit(process.execPath, [pnpmEntry, "install", "--frozen-lockfile"], { cwd: BUILD_DIR });

    log("Сборка Vencord...");
    runInherit(process.execPath, [pnpmEntry, "build", "--disable-updater"], {
        cwd: BUILD_DIR,
        env: {
            VENCORD_HASH: VENCORD_REF.slice(0, 7),
            VENCORD_REMOTE: "Vendicated/Vencord"
        }
    });

    const builtDist = path.join(BUILD_DIR, "dist");
    validateDist(builtDist);

    const staged = path.join(ROOT, ".vencord-new");
    fs.rmSync(staged, { recursive: true, force: true });
    fs.mkdirSync(staged, { recursive: true });
    fs.cpSync(builtDist, path.join(staged, "dist"), { recursive: true });
    fs.writeFileSync(path.join(staged, "dist", "package.json"), "{}\n");
    fs.writeFileSync(path.join(staged, "dist", ".build-info"), `${hash}\n`);

    fs.rmSync(VENCORD_OUT, { recursive: true, force: true });
    fs.renameSync(staged, VENCORD_OUT);
    fs.rmSync(BUILD_DIR, { recursive: true, force: true });
    log(`Vencord собран: ${DIST_OUT}`);
}

function configDir() {
    if (IS_WIN) return process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    if (IS_MAC) return path.join(os.homedir(), "Library", "Application Support");
    return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
}

function isProcessRunning(name) {
    if (IS_WIN) return false;
    try {
        return spawnSync("pgrep", ["-x", name], { stdio: "ignore" }).status === 0;
    } catch {
        return false;
    }
}

function configureVesktop() {
    const vesktopDir = path.join(configDir(), "vesktop");
    if (!fs.existsSync(vesktopDir) && !fs.existsSync("/opt/vesktop/vesktop")) return false;

    if (isProcessRunning("vesktop")) {
        return "running";
    }

    fs.mkdirSync(path.join(vesktopDir, "settings"), { recursive: true });
    const stateFile = path.join(vesktopDir, "state.json");
    const settingsFile = path.join(vesktopDir, "settings", "settings.json");

    backupOnce(stateFile);
    const state = readJson(stateFile);
    state.vencordDir = DIST_OUT;
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 4));

    enablePluginInSettings(settingsFile);
    log(`Vesktop настроен на ${DIST_OUT}`);
    return true;
}

function hasResourcesAppAsar(dir, depth = 0) {
    if (depth > 7) return false;
    let entries;
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
        return false;
    }
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        let stat;
        try {
            stat = fs.statSync(full);
        } catch {
            continue;
        }
        if (!stat.isDirectory()) continue;
        if (entry.name === "resources") {
            if (fs.existsSync(path.join(full, "app.asar")) || fs.existsSync(path.join(full, "_app.asar"))) return true;
        }
        if (hasResourcesAppAsar(full, depth + 1)) return true;
    }
    return false;
}

function detectOfficialDiscord() {
    const home = os.homedir();
    if (IS_WIN) {
        const local = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
        return ["Discord", "DiscordPTB", "DiscordCanary", "DiscordDevelopment"]
            .some(name => hasResourcesAppAsar(path.join(local, name)));
    }
    if (IS_MAC) {
        return ["Discord.app", "Discord PTB.app", "Discord Canary.app"]
            .some(name => hasResourcesAppAsar(`/Applications/${name}`));
    }
    const bases = [
        "/usr/share", "/usr/lib64", "/opt",
        path.join(home, ".local", "share"), path.join(home, ".dvm"),
        "/var/lib/flatpak/app", path.join(home, ".local", "share", "flatpak", "app"),
        path.join(home, ".var", "app")
    ];
    const names = [
        "Discord", "DiscordPTB", "DiscordCanary", "DiscordDevelopment",
        "discord", "discord-ptb", "discord-canary", "discord-development",
        "com.discordapp.Discord", "com.discordapp.DiscordPTB",
        "com.discordapp.DiscordCanary", "com.discordapp.DiscordDevelopment"
    ];
    for (const base of bases) {
        for (const name of names) {
            const dir = path.join(base, name);
            if (fs.existsSync(dir) && hasResourcesAppAsar(dir)) return true;
        }
    }
    return false;
}

async function ensureInstaller() {
    const filename = IS_WIN
        ? "VencordInstallerCli.exe"
        : IS_MAC
            ? "VencordInstallerCli-darwin"
            : "VencordInstallerCli-linux";
    const dest = path.join(TOOLS_DIR, "installer", filename);
    await download(`https://github.com/Vencord/Installer/releases/latest/download/${filename}`, dest);
    if (!IS_WIN) fs.chmodSync(dest, 0o755);
    return dest;
}

async function installOfficialDiscord() {
    const vencordDataDir = path.join(configDir(), "Vencord");
    const vencordDist = path.join(vencordDataDir, "dist");
    fs.rmSync(vencordDist, { recursive: true, force: true });
    fs.mkdirSync(vencordDataDir, { recursive: true });
    fs.cpSync(DIST_OUT, vencordDist, { recursive: true });
    fs.writeFileSync(path.join(vencordDist, "package.json"), "{}\n");

    enablePluginInSettings(path.join(vencordDataDir, "settings", "settings.json"));

    const installer = await ensureInstaller();
    log(`Патчинг официального Discord (ветка ${branch})...`);
    runInherit(installer, ["--install", "--branch", branch], {
        env: {
            VENCORD_USER_DATA_DIR: vencordDataDir,
            VENCORD_DEV_INSTALL: "1"
        }
    });
    log("Vencord установлен в официальный Discord");
}

async function main() {
    parseArgs();

    const hash = pluginHash();
    if (rebuild || !isBuildCurrent(hash)) {
        await buildVencord(hash);
    } else {
        log(`Сборка Vencord уже актуальна: ${DIST_OUT}`);
    }

    let vesktopState = null;
    if (process.platform === "linux" && !skipVesktop) {
        vesktopState = configureVesktop();
        if (vesktopState === "running") {
            log("Vesktop запущен: закрой его и запусти скрипт ещё раз, чтобы применить настройки");
        }
    }

    let discordInjected = false;
    let discordPresent = false;
    if (!skipDiscord) {
        discordPresent = detectOfficialDiscord();
        if (discordPresent) {
            await installOfficialDiscord();
            discordInjected = true;
        } else if (IS_WIN) {
            log("Официальный Discord не найден — установи Discord Desktop и запусти скрипт ещё раз");
        } else {
            log("Официальный Discord не найден — установка в него пропущена");
        }
    }

    console.log("");
    log("Итог:");
    log(`  Vencord: ${DIST_OUT}`);
    if (vesktopState === true) log("  Vesktop: настроен (плагин включён), перезапусти Vesktop");
    if (vesktopState === "running") log("  Vesktop: запущен, настройки не применены");
    if (discordInjected) log("  Официальный Discord: пропатчен (плагин включён), перезапусти Discord");

    const applied = discordInjected || vesktopState === true;
    if (!applied) {
        if (vesktopState === "running") {
            log("Закрой Vesktop и запусти скрипт ещё раз.");
        } else {
            log("Vencord собран, но ни Vesktop, ни официальный Discord не настроены. Установи клиент и запусти скрипт снова.");
        }
        process.exitCode = 1;
    }
}

main().catch(err => {
    console.error(`\n[orb-completer] Ошибка: ${err.message}`);
    process.exit(1);
});

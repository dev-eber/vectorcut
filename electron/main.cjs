const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage } = require("electron");
const { execFile, spawn, spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const crypto = require("node:crypto");

// Приложение раньше называлось «VectorCut Studio», а его профиль —
// %APPDATA%\vectorcut-studio. Переносим localStorage (пресеты, настройки),
// чтобы после переименования ничего не потерялось.
try {
  const appData = app.getPath("appData");
  const legacy = path.join(appData, "vectorcut-studio");
  const target = path.join(appData, "vectorcut");
  const legacyStore = path.join(legacy, "Local Storage");
  const targetStore = path.join(target, "Local Storage");
  if (fs.existsSync(legacyStore) && !fs.existsSync(targetStore)) {
    fs.mkdirSync(target, { recursive: true });
    fs.cpSync(legacyStore, targetStore, { recursive: true });
  }
} catch {}

// Второй запуск (в том числе по команде «Вырезать» из VectorCraft) не открывает
// новое окно, а показывает уже работающее приложение.
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();

// Окружение приложения: VECTORCUT_ENV=production|dev. Без переменной смотрим
// на app.isPackaged — упакованная сборка считается production.
const APP_ENV =
  String(process.env.VECTORCUT_ENV || (app.isPackaged ? "production" : "dev")).toLowerCase() === "dev"
    ? "dev"
    : "production";

const CONTROL_PORT = Number(process.env.VECTORCRAFT_CONTROL_PORT || 7979);
const CONTROL_HOST = "127.0.0.1";

let mainWindow = null;

/* ------------------------------------------------------------------ *
 *  Control-протокол VectorCraft (JSON построчно, TCP на loopback)
 *
 *  С версии 0.25 канал закрыт паролем: сервер принимает только тот
 *  токен, с которым его запустили (--control-token), а клиент обязан
 *  первым прислать строку auth:
 *      {"id":1,"method":"auth","params":{"token":"<64 hex>"}}
 *      → {"id":1,"ok":true,"result":{"authenticated":true}}
 *  остальные запросы до этого получают {"error":"authentication required"}.
 * ------------------------------------------------------------------ */

const CONTROL_TOKEN_ENV = "VECTORCRAFT_CONTROL_TOKEN";
const CONTROL_TOKEN_FILE_ENV = "VECTORCRAFT_CONTROL_TOKEN_FILE";

function controlTokenPath() {
  const fromEnv = process.env[CONTROL_TOKEN_FILE_ENV];
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  return path.join(app.getPath("appData"), "VectorCraft", "control-token.txt");
}

function controlTokenFile() {
  return controlTokenPath();
}

function readControlToken() {
  const fromEnv = process.env[CONTROL_TOKEN_ENV];
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  try {
    const value = fs.readFileSync(controlTokenPath(), "utf8").trim();
    if (value) return value;
  } catch {}
  return null;
}

/** Кладёт токен в общий файл, если его там нет: его же читает vectorcraft-control.cmd.
 *  Если токен задан переменной окружения — в файл попадает он, чтобы сервер и клиент
 *  могли сверить один и тот же токен. */
function ensureControlToken() {
  const file = controlTokenPath();
  try {
    if (fs.existsSync(file)) {
      const existing = fs.readFileSync(file, "utf8").trim();
      // Токен уже есть — возвращаем его: по нему VectorCraft запускается с
      // --control-token, иначе канал закрыт для всех (в том числе для нас).
      if (existing) return existing;
    }
  } catch {}
  const token =
    (process.env[CONTROL_TOKEN_ENV] || "").trim() ||
    require("node:crypto").randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, token, "utf8");
    return token;
  } catch {
    return null;
  }
}

/** Значение пользовательской переменной окружения (HKCU\Environment). */
function readUserEnv(name) {
  try {
    const out = spawnSync("reg", ["query", "HKCU\\Environment", "/v", name], {
      encoding: "utf8",
      windowsHide: true,
    });
    if (out.status !== 0) return null;
    const match = String(out.stdout || "").match(new RegExp(name + "\\s+REG_[A-Z_]+\\s+(.*)", "i"));
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

/**
 * Канал управления включается не только флагом `--control`, но и окружением:
 * `VECTORCRAFT_CONTROL_PORT` поднимает сервер, `VECTORCRAFT_CONTROL_TOKEN` задаёт
 * токен (проверено на 0.25.2: лог «using supplied control token»).
 *
 * Прописываем обе переменные в пользовательское окружение один раз — тогда
 * VectorCraft поднимает канал при ЛЮБОМ запуске (меню Пуск, ярлык, двойной клик
 * по .vectorcraft), а не только когда его стартует VectorCut. `setx` рассылает
 * WM_SETTINGCHANGE, поэтому Explorer отдаёт новые значения уже следующим
 * процессам, без перезагрузки.
 *
 * Файл с токеном (`--control-token-file`) не используем: VectorCraft отказывается
 * стартовать, если файл доступен кому-то кроме владельца, а токен значением
 * такой проверки не требует.
 */
function ensureVectorCraftEnv(token) {
  if (!token) return;
  const wanted = {
    VECTORCRAFT_CONTROL_PORT: String(CONTROL_PORT),
    VECTORCRAFT_CONTROL_TOKEN: token,
  };
  const changes = Object.entries(wanted).filter(([name, value]) => readUserEnv(name) !== value);
  if (!changes.length) return;

  // Запись и рассылка WM_SETTINGCHANGE идут в отдельном процессе: `setx`
  // (и `[Environment]::SetEnvironmentVariable`) ждут, пока все окна ответят на
  // broadcast. В главном потоке это блокирует собственное окно приложения —
  // и broadcast ждёт его вечно. Отдельный процесс эту петлю разрывает.
  const script = changes
    .map(
      ([name, value]) =>
        `[Environment]::SetEnvironmentVariable('${name}','${String(value).replace(/'/g, "''")}','User')`,
    )
    .join("; ");
  try {
    const child = spawn(
      "powershell",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script],
      { detached: true, stdio: "ignore", windowsHide: true },
    );
    child.unref();
  } catch {}
}

/** Подсказка на случай отказа авторизации — одинаковая для всех вызовов. */
function authHint(detail) {  const file = controlTokenPath();
  return (
    (detail ? detail + ". " : "") +
    "Канал управления VectorCraft принимает только токен, с которым он запущен " +
    "(--control-token). Токен: " +
    CONTROL_TOKEN_ENV +
    " или файл " +
    file +
    ". Если VectorCraft уже запущен без токена или с другим — канал закрыт, " +
    "перезапустите его через vectorcraft-control.cmd."
  );
}

/**
 * Одна сессия на несколько последовательных запросов:
 * нужна, потому что auth и сам запрос идут по одному соединению.
 */
function controlExchange(requests, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    if (!requests.length) {
      reject(new Error("пустой список запросов"));
      return;
    }

    const socket = net.createConnection({ host: CONTROL_HOST, port: CONTROL_PORT });
    let buffer = "";
    let index = 0;
    let settled = false;

    const done = (err, value) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {}
      err ? reject(err) : resolve(value);
    };

    const fail = (message, raw, reply) => {
      const err = new Error(message);
      if (raw) err.raw = raw;
      if (reply) err.reply = reply;
      done(err);
    };

    const sendAt = (i) => {
      const request = requests[i];
      try {
        socket.write(JSON.stringify({ id: i + 1, method: request.method, params: request.params ?? {} }) + "\n");
      } catch (e) {
        fail(String(e.message || e));
      }
    };

    socket.setTimeout(timeoutMs, () => done(new Error("таймаут ответа VectorCraft")));
    socket.on("error", (e) => {
      if (e.code === "ECONNREFUSED") {
        done(
          new Error(
            "VectorCraft не слушает порт " +
              CONTROL_PORT +
              ". Запустите его через vectorcraft-control.cmd " +
              "(vectorcraft.exe --control " +
              CONTROL_PORT +
              " --control-token <токен>).",
          ),
        );
      } else {
        done(e);
      }
    });
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let idx;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;

        let reply;
        try {
          reply = JSON.parse(line);
        } catch {
          fail("непонятный ответ VectorCraft: " + line.slice(0, 200), line);
          return;
        }

        const request = requests[index];

        if (!reply.ok) {
          const error = reply.error || "команда не выполнена";
          if (request?.method === "auth" || /authentication required|auth/i.test(error)) {
            fail(authHint(error), line, reply);
          } else {
            const err = new Error(error);
            err.raw = line;
            err.reply = reply;
            done(err);
          }
          return;
        }

        if (request?.method === "auth") {
          index += 1;
          if (index < requests.length) sendAt(index);
          else done(null, [{ reply }]);
          return;
        }

        index += 1;
        if (index < requests.length) sendAt(index);
        else done(null, [{ reply }]);
      }
    });
    socket.on("connect", () => sendAt(0));
  });
}

/** Запрос с автоматической авторизацией, если токен известен. */
async function controlRequest(method, params, timeoutMs = 15000) {
  const token = readControlToken();
  const requests = [];
  if (token) requests.push({ method: "auth", params: { token } });
  requests.push({ method, params });

  const replies = await controlExchange(requests, timeoutMs);
  const reply = replies[replies.length - 1].reply;
  return reply.result;
}

/** Отдельная проверка авторизации — для отчёта в диалоге. */
async function controlAuth(timeoutMs = 6000) {
  const token = readControlToken();
  if (!token) {
    return {
      ok: false,
      message:
        "токен не задан: нет переменной " +
        CONTROL_TOKEN_ENV +
        " и файла " +
        controlTokenPath(),
    };
  }
  try {
    await controlExchange([{ method: "auth", params: { token } }], timeoutMs);
    return { ok: true, message: "канал подтвердил токен (" + token.slice(0, 8) + "…)" };
  } catch (e) {
    return { ok: false, message: String(e.message || e) };
  }
}

/* ------------------------------------------------------------------ *
 *  Очередь заданий агента
 * ------------------------------------------------------------------ */

function findSessionFolder() {
  const root = path.join(app.getPath("appData"), "VectorCraft", "Script Data");
  if (!fs.existsSync(root)) return null;
  for (const name of fs.readdirSync(root)) {
    const dir = path.join(root, name);
    try {
      if (fs.statSync(dir).isDirectory() && fs.existsSync(path.join(dir, "vectorcut.json"))) {
        return dir;
      }
    } catch {}
  }
  return null;
}

function ensureSessionFolder() {
  const existing = findSessionFolder();
  if (existing) return existing;
  const root = path.join(app.getPath("appData"), "VectorCraft", "Script Data");
  const dir = path.join(root, "vectorcut");
  fs.mkdirSync(path.join(dir, "jobs"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "vectorcut.json"),
    JSON.stringify({ format: "vectorcut.marker", version: 1, plugin: "vectorcut" }),
    "utf8",
  );
  return dir;
}

function pad(n, w) {
  return String(n).padStart(w, "0");
}

function writeJob({ payload, format, pens, settings }) {
  const session = ensureSessionFolder();
  const jobs = path.join(session, "jobs");
  fs.mkdirSync(jobs, { recursive: true });

  const d = new Date();
  const id =
    `${d.getFullYear()}${pad(d.getMonth() + 1, 2)}${pad(d.getDate(), 2)}-` +
    `${pad(d.getHours(), 2)}${pad(d.getMinutes(), 2)}${pad(d.getSeconds(), 2)}-${pad(d.getMilliseconds(), 3)}`;

  const job = {
    format: "vectorcut.job",
    version: 1,
    jobId: id,
    created: d.toISOString(),
    document: settings?.documentName || "VectorCraft",
    device: {
      name: settings?.device || "CE6000-60",
      protocol: format,
      vid: "0B4D",
      pid: "1122",
    },
    media: { widthMm: settings?.mediaWidth || 603, lengthMm: settings?.mediaLength || 5000 },
    pens: (pens && pens.length ? pens : [{ color: "#000000", speed: settings?.speed, force: settings?.force }]).map(
      (p, i) => ({
        pen: i + 1,
        color: p.color || "#000000",
        speedCms: p.speed ?? settings?.speed ?? 20,
        force: p.force ?? settings?.force ?? 10,
        accel: settings?.accel ?? 2,
        offsetMm: settings?.offset ?? 0.3,
        passes: settings?.passes ?? 1,
      }),
    ),
    payloadFormat: format,
    payload,
  };

  const tmp = path.join(jobs, id + ".tmp");
  const dst = path.join(jobs, id + ".vcjob");
  fs.writeFileSync(tmp, JSON.stringify(job), "utf8");
  fs.renameSync(tmp, dst);
  return { id, path: dst };
}

/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 *  Один экземпляр и жизнь в трее: крестик прячет окно, второй запуск
 *  (например, из VectorCraft командой «Вырезать») показывает уже
 *  открытое приложение, а не открывает новое.
 * ------------------------------------------------------------------ */

let tray = null;
let quitting = false;
let trayHintShown = false;
// Приложение могли поднять только ради окна меток — тогда главного окна нет
// и второй запуск не должен его создавать.
let marksOnlySession = false;

// Запуск по команде «Вырезать» приходит с --open: тогда приложение забирает
// документ из VectorCraft. Обычный запуск остаётся без задания.
let openRequested = process.argv.includes("--open");

function trayImage() {
  const file = path.join(__dirname, "..", "resources", "tray.png");
  if (fs.existsSync(file)) return nativeImage.createFromPath(file);
  return nativeImage.createEmpty();
}

function showMainWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }
  raiseMainWindow();
}

/** Поднять окно поверх остальных, но не закреплять его.
 *
 *  Windows не даёт фоновому процессу (агент, второй экземпляр) забрать фокус
 *  по-хорошему, поэтому коротко включаем always-on-top: окно всплывает над
 *  чужими, а через мгновение флаг снимается — закреплённым оно не остаётся. */
function raiseWindow(win) {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  try {
    app.focus({ steal: true });
  } catch {}
  try {
    win.setAlwaysOnTop(true, "normal");
  } catch {}
  win.show();
  win.focus();
  try {
    win.moveTop();
  } catch {}
  setTimeout(() => {
    if (!win || win.isDestroyed()) return;
    try {
      win.setAlwaysOnTop(false);
    } catch {}
  }, 250);
}

function raiseMainWindow() {
  raiseWindow(mainWindow);
}

function hideToTray() {
  if (!mainWindow) return;
  mainWindow.hide();
  if (!trayHintShown && tray) {
    trayHintShown = true;
    try {
      tray.displayBalloon({
        title: "VectorCut",
        content: "Приложение свёрнуто в трей и продолжает работать.",
      });
    } catch {}
  }
}

function createTray() {
  if (tray) return;
  try {
    tray = new Tray(trayImage());
  } catch {
    return;
  }
  tray.setToolTip("VectorCut");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Открыть", click: showMainWindow },
      { type: "separator" },
      {
        label: "Выход",
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on("click", showMainWindow);
  tray.on("double-click", showMainWindow);
}

let marksWindow = null;

/** Отдельное окно настроек меток: то же приложение, но с #marks в адресе. */
function createMarksWindow() {
  if (marksWindow && !marksWindow.isDestroyed()) {
    raiseWindow(marksWindow);
    return marksWindow;
  }
  marksWindow = new BrowserWindow({
    width: 920,
    height: 760,
    minWidth: 760,
    minHeight: 540,
    backgroundColor: "#0a0a0c",
    frame: false,
    titleBarStyle: "hidden",
    title: "Метки совмещения",
    icon: trayImage(),
    show: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  marksWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"), { hash: "marks" });
  // Заголовок страницы в окне меток перебил бы подпись окна.
  marksWindow.on("page-title-updated", (event) => {
    event.preventDefault();
    marksWindow.setTitle("Метки совмещения");
  });
  marksWindow.once("ready-to-show", () => raiseWindow(marksWindow));
  marksWindow.webContents.once("did-finish-load", () => {
    raiseWindow(marksWindow);
    setTimeout(() => raiseWindow(marksWindow), 400);
  });
  marksWindow.on("closed", () => {
    marksWindow = null;
    // Запуск был только ради окна меток — главного окна нет, приложению жить незачем.
    if (!mainWindow) app.quit();
  });
  return marksWindow;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: "#0a0a0c",
    frame: false,
    titleBarStyle: "hidden",
    title: "VectorCut",
    icon: trayImage(),
    show: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
  // Запуск по «Вырезать» приходит из фонового агента — окно должно всплыть
  // поверх остальных, иначе его просто не видно за VectorCraft.
  mainWindow.once("ready-to-show", () => raiseMainWindow());
  mainWindow.webContents.once("did-finish-load", () => raiseMainWindow());
  mainWindow.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    hideToTray();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

/**
 * Выгрузка HP-GL: если в VectorCraft что-то выделено — режем только выделенное,
 * иначе весь документ. Заодно смотрим, есть ли в документе слой меток
 * совмещения, чтобы включить их в приложении.
 */
async function exportHpglFile(onlySelection) {
  const suffix = onlySelection ? "sel" : "all";
  const target = path.join(os.tmpdir(), `vectorcut-${process.pid}-${suffix}.plt`);
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {}

  const params = {
    format: "hpgl",
    path: target,
    useArtboards: false,
    curveTolerance: 0.1,
    origin: "bottomLeft",
    sortPaths: true,
    insideFirst: true,
  };
  if (onlySelection) params.selectionOnly = true;

  await engineExecute("document.export", params, 30000);

  // Выгрузка может идти в фоне: ждём файл до 8 секунд.
  for (let i = 0; i < 32 && !fs.existsSync(target); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!fs.existsSync(target)) return null;

  const text = fs.readFileSync(target, "utf8");
  try {
    fs.unlinkSync(target);
  } catch {}
  return text.trim() ? text : null;
}

/** Есть ли в документе слой «Метки совмещения» (только верхний уровень). */
async function documentHasMarks() {
  try {
    // document.json не принимает параметров: с {depth: 1} команда падала,
    // и метки в документе не находились никогда.
    const doc = await engineExecute("document.json", {}, 8000);
    const model = typeof doc === "string" ? JSON.parse(doc) : doc;
    const layers = model?.layers || model?.document?.layers || [];
    return layers.some((layer) => /метк/i.test(String(layer?.name || "")));
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 *  VectorCraft: запуск и перезапуск с каналом управления
 * ------------------------------------------------------------------ */

function vectorcraftExe() {
  const dirs = [
    "C:\\Program Files\\ArtCraft\\VectorCraft",
    "C:\\Program Files (x86)\\ArtCraft\\VectorCraft",
  ];
  for (const dir of dirs) {
    const exe = path.join(dir, "vectorcraft.exe");
    if (fs.existsSync(exe)) return exe;
  }
  return null;
}

function vectorcraftRunning() {
  try {
    const out = spawnSync("tasklist", ["/FI", "IMAGENAME eq vectorcraft.exe", "/NH"], {
      encoding: "utf8",
      windowsHide: true,
    });
    return /vectorcraft\.exe/i.test(String(out.stdout || ""));
  } catch {
    return false;
  }
}

ipcMain.handle("vectorcut:vectorcraftState", () => ({
  running: vectorcraftRunning(),
  exe: vectorcraftExe(),
}));

ipcMain.handle("vectorcut:vectorcraftLaunch", async (_event, options = {}) => {
  const exe = vectorcraftExe();
  if (!exe) return { ok: false, message: "Не найден vectorcraft.exe — проверьте установку VectorCraft" };

  if (options.restart && vectorcraftRunning()) {
    spawnSync("taskkill", ["/IM", "vectorcraft.exe"], { windowsHide: true });
    for (let i = 0; i < 20 && vectorcraftRunning(); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (vectorcraftRunning()) {
      return { ok: false, message: "VectorCraft не закрылся — закройте его вручную и нажмите ещё раз" };
    }
  }

  const token = ensureControlToken();
  const args = ["--control", String(CONTROL_PORT)];
  if (token) args.push("--control-token", token);
  // Заодно держим окружение в актуальном состоянии: если токен пересоздали,
  // обычный запуск VectorCraft должен получить уже новый.
  ensureVectorCraftEnv(token);
  try {
    const child = spawn(exe, args, { detached: true, stdio: "ignore", windowsHide: false });
    child.unref();
    return { ok: true, running: true };
  } catch (e) {
    return { ok: false, message: String(e.message || e) };
  }
});

/** HP-GL → блоки путей. Точки идут парами через запятую: PU x,y,x,y; */
function hpglBlocks(text) {
  const toPoints = (payload) => {
    const nums = String(payload || "")
      .split(",")
      .map((part) => Number(part.trim()))
      .filter((value) => Number.isFinite(value));
    const pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    return pts;
  };

  const blocks = [];
  let current = null;
  for (const raw of String(text || "").split(";")) {
    const token = raw.trim();
    if (!token) continue;
    const kind = token.slice(0, 2).toUpperCase();
    if (kind === "PU") {
      if (current && current.pts.length > 1) blocks.push(current);
      current = { pts: toPoints(token.slice(2)) };
    } else if (kind === "PD" && current) {
      current.pts.push(...toPoints(token.slice(2)));
    }
  }
  if (current && current.pts.length > 1) blocks.push(current);
  return blocks;
}
/** Подпись пути — координаты относительно его левого-нижнего угла. */
function blockSignature(pts) {
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return pts.map(([x, y]) => `${Math.round((x - x0) * 100)}:${Math.round((y - y0) * 100)}`).join("|");
}

/** Убирает из HP-GL пути слоя «Метки совмещения». */
async function stripMarksLayer(text) {
  if (!String(text || "").trim()) return text;
  try {
    const doc = await engineExecute("document.json", {}, 15000);
    const layer = (doc?.layers || []).find((item) => String(item?.name || "") === "Метки совмещения");
    const ids = [];
    const walk = (children) => {
      for (const child of children || []) {
        if (child?.id != null) ids.push(child.id);
        const nested = child?.kind?.group?.children || child?.kind?.layer?.children || child?.children;
        if (Array.isArray(nested)) walk(nested);
      }
    };
    if (layer) walk(layer?.kind?.children);
    if (!ids.length) return text;

    await engineExecute("select.set", { ids }, 15000);
    const marksText = await exportHpglFile(true);
    await engineExecute("select.none", {}, 15000);
    if (!marksText) return text;

    const marksSignatures = new Set(hpglBlocks(marksText).map(blockSignature));
    if (!marksSignatures.size) return text;

    const keep = hpglBlocks(text).filter((block) => !marksSignatures.has(blockSignature(block.pts)));
    const total = hpglBlocks(text).length;
    if (keep.length === total) return text;

    // Собираем HP-GL заново: каждая точка — PU/PD, режем в абсолютных координатах.
    const parts = ["IN;", "SP1;"];
    for (const block of keep) {
      parts.push(`PU${block.pts[0][0]},${block.pts[0][1]};`);
      parts.push(`PD${block.pts.slice(1).map(([x, y]) => `${x},${y}`).join(",")};`);
    }
    parts.push("PU;");
    return parts.join("");
  } catch {
    return text;
  }
}
/**
 * HP-GL задания собираем сами из document.json: так точно знаем, где какой
 * объект и можем исключить слой меток или взять только выделенное.
 */
async function buildJobHpgl({ includeMarks = true, selectionRect = null } = {}) {
  const doc = await engineExecute("document.json", {}, 15000);
  const K = 40 / 2.834645669;
  const paths = [];
  let minY = Infinity;
  let maxY = -Infinity;

  const collect = (children, isMarksLayer) => {
    for (const child of children || []) {
      const subpaths = child?.kind?.path?.subpaths;
      if (subpaths) {
        for (const sub of subpaths) {
          const anchors = (sub?.anchors || []).filter((a) => Array.isArray(a?.p));
          if (anchors.length < 2) continue;
          const pts = [];
          const count = sub.closed ? anchors.length : anchors.length - 1;
          for (let i = 0; i < count; i += 1) {
            const a = anchors[i];
            const b = anchors[(i + 1) % anchors.length];
            const p0 = a.p;
            const p1 = Array.isArray(a.out) ? a.out : a.p;
            const p2 = Array.isArray(b.in) ? b.in : b.p;
            const p3 = b.p;
            for (let k = 0; k <= 10; k += 1) {
              const u = k / 10;
              const v = 1 - u;
              pts.push([
                v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0],
                v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1],
              ]);
            }
          }
          if (!sub.closed && anchors.length) {
            const last = anchors[anchors.length - 1].p;
            pts.push([last[0], last[1]]);
          }
          if (pts.length > 1) {
            for (const [, y] of pts) {
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
            paths.push({ pts, marks: isMarksLayer });
          }
        }
      }
      const nested = child?.kind?.group?.children || child?.kind?.layer?.children || child?.children;
      if (Array.isArray(nested)) collect(nested, isMarksLayer);
    }
  };

  for (const layer of doc?.layers || []) {
    const isMarks = String(layer?.name || "") === "Метки совмещения";
    if (isMarks && !includeMarks) continue;
    collect(layer?.kind?.children, isMarks);
  }
  if (!paths.length) return "";

  const flip = Number.isFinite(maxY) ? maxY : 0;
  const inside = (pts) => {
    if (!Array.isArray(selectionRect) || selectionRect.length !== 4) return true;
    const xs = pts.map(([x]) => x);
    const ys = pts.map(([, y]) => y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const [x0, y0, x1, y1] = selectionRect;
    return cx >= Math.min(x0, x1) && cx <= Math.max(x0, x1) && cy >= Math.min(y0, y1) && cy <= Math.max(y0, y1);
  };

  const parts = ["IN;", "SP1;"];
  for (const item of paths) {
    // Выделение ограничивает только объекты документа: метки совмещения
    // остаются на своих местах и в задании «только выделенное».
    if (!item.marks && !inside(item.pts)) continue;
    const conv = item.pts.map(([x, y]) => `${Math.round(x * K)},${Math.round((flip - y) * K)}`);
    parts.push(`PU${conv[0]};`);
    parts.push(`PD${conv.slice(1).join(",")};`);
  }
  parts.push("PU;");
  const text = parts.join("");
  return text.length > 20 ? text : "";
}
ipcMain.handle("vectorcut:exportHpgl", async () => {
  // Рамку выделения читаем ДО экспорта: выгрузка сбрасывает выделение.
  // (иначе после экспорта выделение уже пустое).
  let selectionRect = null;
  try {
    const info = await engineExecute("plugin.ru.vectorcut.selection_info", {}, 10000);
    const notice = info?.notice || (Array.isArray(info) ? info[0]?.notice : null);
    const parsed = typeof notice === "string" ? JSON.parse(notice) : notice;
    const rect = parsed?.selection;
    if (Array.isArray(rect) && rect.length === 4) selectionRect = rect;
  } catch {}

  // Оба экспорта и проверка меток идут параллельно: окно не ждёт лишний круг.
  const [selectionResult, fullResult, marksResult] = await Promise.allSettled([
    exportHpglFile(true),
    exportHpglFile(false),
    documentHasMarks(),
  ]);

  const selected = selectionResult.status === "fulfilled" ? selectionResult.value : null;
  const full = fullResult.status === "fulfilled" ? fullResult.value : null;
  const text = selected || full;
  if (!text) {
    // Показываем настоящую причину (нет канала, не тот токен, пустой документ),
    // а не общее «не создал файл»: по ней интерфейс решает, что предлагать.
    const reason = [selectionResult, fullResult]
      .filter((result) => result.status === "rejected")
      .map((result) => String(result.reason?.message || result.reason || ""))
      .find((value) => value.trim());
    throw new Error(reason || "VectorCraft не создал HP-GL файл");
  }

  return {
    text,
    selection: Boolean(selected),
    selectionRect,
    marks: marksResult.status === "fulfilled" ? marksResult.value : false,
  };
});

/** HP-GL только для выделенных объектов: фильтр блоков по рамке выделения. */
async function hpglForSelection(rectIn = null) {
  const full = await exportHpglFile(false);
  if (!full) return "";

  let rect = Array.isArray(rectIn) && rectIn.length === 4 ? rectIn : null;
  if (!rect) {
    const reply = await engineExecute("plugin.ru.vectorcut.selection_info", {}, 15000);
    const notice = reply?.notice || (Array.isArray(reply) ? reply[0]?.notice : null);
    const parsed = typeof notice === "string" ? JSON.parse(notice) : notice;
    rect = parsed?.selection;
  }
  if (!Array.isArray(rect) || rect.length !== 4) return full;

  // HP-GL пишет в единицах плоттера (40 на мм) от левого нижнего угла
  // содержимого — переводим рамку выделения в ту же систему.
  const doc = await engineExecute("document.json", {}, 15000);
  let minX = Infinity;
  let minY = Infinity;
  const walk = (children) => {
    for (const child of children || []) {
      for (const sub of child?.kind?.path?.subpaths || []) {
        for (const anchor of sub?.anchors || []) {
          const [x, y] = anchor?.p || [];
          if (Number.isFinite(x) && Number.isFinite(y)) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
          }
        }
      }
      const nested = child?.kind?.group?.children || child?.kind?.layer?.children || child?.children;
      if (Array.isArray(nested)) walk(nested);
    }
  };
  for (const layer of doc?.layers || []) {
    if (String(layer?.name || "") === "Метки совмещения") continue;
    walk(layer?.kind?.children);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return full;

  const K = 40 / 2.834645669;
  const [x0, y0, x1, y1] = rect;
  const fx0 = Math.min(x0, x1) * K;
  const fx1 = Math.max(x0, x1) * K;
  const fy0 = Math.min(y0, y1) * K;
  const fy1 = Math.max(y0, y1) * K;

  const blocks = hpglBlocks(full);
  const keep = blocks.filter((block) => {
    const xs = block.pts.map(([x]) => x);
    const ys = block.pts.map(([, y]) => y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    return cx >= fx0 && cx <= fx1 && cy >= fy0 && cy <= fy1;
  });
  if (!keep.length || keep.length === blocks.length) return full;

  const parts = ["IN;", "SP1;"];
  for (const block of keep) {
    parts.push(`PU${block.pts[0][0]},${block.pts[0][1]};`);
    parts.push(`PD${block.pts.slice(1).map(([x, y]) => `${x},${y}`).join(",")};`);
  }
  parts.push("PU;");
  return parts.join("");
}
/** HP-GL без слоя меток — для режима «не использовать метки». */
/** HP-GL только выделенных объектов. */
/** Задание из document.json: без слоя меток или только выделенное. */
ipcMain.handle("vectorcut:jobHpgl", async (_event, options = {}) => {
  try {
    const text = await buildJobHpgl({
      includeMarks: options?.includeMarks !== false,
      selectionRect: Array.isArray(options?.selectionRect) ? options.selectionRect : null,
    });
    return { ok: Boolean(text), text: text || "" };
  } catch (e) {
    return { ok: false, text: "", message: String(e.message || e) };
  }
});

ipcMain.handle("vectorcut:hpglSelection", async () => {
  try {
    const text = await hpglForSelection();
    return { ok: Boolean(text), text: text || "" };
  } catch (e) {
    return { ok: false, text: "", message: String(e.message || e) };
  }
});

ipcMain.handle("vectorcut:hpglWithoutMarks", async () => {
  const full = await exportHpglFile(false);
  if (!full) return { ok: false, text: "" };
  const text = await stripMarksLayer(full);
  return { ok: true, text };
});

/**
 * Пробные задания из предпросмотра:
 *  - trace  — прогон по контурам без опускания ножа (все движения пером вверх);
 *  - border — рамка габарита задания.
 */
ipcMain.handle("vectorcut:sendTestJob", async (_event, options = {}) => {
  const mode = String(options?.mode || "trace");
  const payload = await buildJobHpgl({
    includeMarks: options?.includeMarks !== false,
    selectionRect: Array.isArray(options?.selectionRect) ? options.selectionRect : null,
  });
  if (!payload) return { ok: false, message: "Нечего отправлять: в документе нет объектов" };

  const blocks = hpglBlocks(payload);
  if (!blocks.length) return { ok: false, message: "Не удалось собрать контуры задания" };

  let text;
  if (mode === "border") {
    // Габарит задания: одна прямоугольная рамка.
    const xs = [];
    const ys = [];
    for (const block of blocks) {
      for (const [x, y] of block.pts) {
        xs.push(x);
        ys.push(y);
      }
    }
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    text = `IN;SP1;PU${x0},${y0};PD${x1},${y0},${x1},${y1},${x0},${y1},${x0},${y0};PU;`;
  } else {
    // Прогон: те же координаты, но перо всё время поднято.
    text = payload.split("PD").join("PU");
  }

  const device = {
    name: options?.device || "CE6000-60",
    protocol: "hpgl",
    vid: "0B4D",
    pid: "1122",
  };
  const { id } = writeJob({
    payload: text,
    format: "hpgl",
    pens: [{ color: "#000000", speed: options?.speed, force: mode === "border" ? options?.force : 0 }],
    settings: { ...(options?.settings || {}), device: device.name },
  });
  return {
    ok: true,
    id,
    message:
      mode === "border"
        ? `Задание ${id}: рамка габарита отправлена на плоттер.`
        : `Задание ${id}: прогон без резки отправлен на плоттер.`,
  };
});
ipcMain.handle("vectorcut:sendJob", async (_event, data) => {
  const { id } = writeJob(data);
  return { id, message: `Задание ${id} отправлено в очередь — агент передаст его на плоттер.` };
});

/* ------------------------------------------------------------------ *
 *  Выгрузка из VectorCraft: скрипт «Резать» кладёт inbox.plt рядом
 *  со своими данными, приложение читает самый свежий.
 * ------------------------------------------------------------------ */

function findInboxes() {
  const root = path.join(app.getPath("appData"), "VectorCraft", "Script Data");
  const out = [];
  if (!fs.existsSync(root)) return out;
  for (const name of fs.readdirSync(root)) {
    const dir = path.join(root, name);
    const plt = path.join(dir, "inbox.plt");
    try {
      if (fs.existsSync(plt)) {
        out.push({ plt, dir, mtime: fs.statSync(plt).mtimeMs });
      }
    } catch {}
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

ipcMain.handle("vectorcut:readInbox", () => {
  const list = findInboxes();
  if (!list.length) return null;
  const newest = list[0];
  try {
    return { text: fs.readFileSync(newest.plt, "utf8"), mtime: newest.mtime };
  } catch {
    return null;
  }
});

// Ширина материала с плоттера: спрашиваем агент (`--media` → GP-GL `U`),
// переводим ответ в мм по текущему шагу плоттера.
/**
 * Продвижение головки/каретки. Один вызов агента = один сеанс связи с
 * плоттером: позиция, границы, абсолютный ход. Так меньше поводов получить
 * «E03001: инструкция не распознана».
 */
ipcMain.handle("vectorcut:plotterJog", async (_event, options = {}) => {
  const local = process.env.LOCALAPPDATA;
  const exe = local ? path.join(local, "VectorCut", "VectorCutAgent.exe") : null;
  if (!exe || !fs.existsSync(exe)) {
    return { ok: false, message: `Агент не найден: ${exe || "LOCALAPPDATA неизвестен"}` };
  }

  // Шаг плоттера 0.025 мм → 40 единиц на мм.
  const units = (mm) => Math.round(Number(mm || 0) * 40);
  const dx = units(options.dx);
  const dy = units(options.dy);
  if (!dx && !dy) return { ok: false, message: "Сдвиг нулевой" };

  const run = () =>
    new Promise((resolve) => {
      execFile(
        exe,
        ["--jog", String(dx), String(dy)],
        { windowsHide: true, timeout: 12000, encoding: "utf8" },
        (error, stdout, stderr) => resolve({ error, stdout: stdout || "", stderr: stderr || "" }),
      );
    });

  const { error, stdout, stderr } = await run();
  const text = String(stdout || "");
  if (error) return { ok: false, message: String(stderr || text || error.message || "Плоттер не ответил") };

  const pos = /POS\s+(-?\d+)\s+(-?\d+)/.exec(text);
  if (!pos) {
    const reason = text.trim().split(/\r?\n/).filter(Boolean).pop() || "Плоттер не ответил";
    return { ok: false, message: reason };
  }
  const x = Math.round(Number(pos[1]) / 40);
  const y = Math.round(Number(pos[2]) / 40);
  return { ok: true, position: [Number(pos[1]), Number(pos[2])], message: `Головка: X ${x} мм, Y ${y} мм` };
});
/* ------------------------------------------------------------------ *
 *  Постоянный сеанс управления кареткой (пока открыт диалог).
 * ------------------------------------------------------------------ */

let jogSession = null;
let jogPending = null;
// Какой протокол у плоттера: hpgl или gpgl (приходит из настроек приложения).
let jogProtocol = "hpgl";

function jogAgentPath() {
  const local = process.env.LOCALAPPDATA;
  return local ? path.join(local, "VectorCut", "VectorCutAgent.exe") : null;
}

function ensureJogSession() {
  const exe = jogAgentPath();
  if (!exe || !fs.existsSync(exe)) throw new Error("Агент не найден");
  if (jogSession && !jogSession.killed) return;

  jogSession = spawn(exe, ["--session", jogProtocol], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  let buffer = "";
  jogSession.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      if (jogPending) {
        const resolve = jogPending;
        jogPending = null;
        resolve(line);
      }
    }
  });
  jogSession.on("exit", () => {
    jogSession = null;
  });
}

function stopJogSession() {
  if (!jogSession) return;
  try {
    jogSession.stdin.write("QUIT\n");
  } catch {}
  try {
    jogSession.kill();
  } catch {}
  jogSession = null;
  jogPending = null;
}

// Команды в сеанс идут строго по очереди: иначе ответы плоттера путаются
// и движения «съедаются» через раз.
let jogChain = Promise.resolve();

function jogSend(command) {
  const task = () =>
    new Promise((resolve, reject) => {
      ensureJogSession();
      jogPending = resolve;
      jogSession.stdin.write(command + "\n");
      setTimeout(() => {
        if (jogPending === resolve) {
          jogPending = null;
          reject(new Error("Плоттер не ответил"));
        }
      }, 2500);
    });

  const next = jogChain.then(task, task);
  jogChain = next.catch(() => {});
  return next;
}

/** Одна команда в сеанс: возвращает ответ агента строкой.
 *  Движение (`JOG`) не ждём: плоттер ставит шаги в очередь, поэтому
 *  удержание стрелки даёт непрерывный ход, а не рывки после отпускания. */
ipcMain.handle("vectorcut:jogCmd", async (_event, line) => {
  try {
    const command = String(line || "").trim();
    if (!command) return { ok: false, message: "Пустая команда" };
    if (/^JOG\b/i.test(command)) {
      // Движение идёт через постоянный сеанс: агент открывает порт на команду
      // и сразу закрывает его, поэтому плоттер executed шаг без задержки.
      const reply = await jogSend(command);
      return { ok: !String(reply).startsWith("ERR"), line: reply };
    }
    const reply = await jogSend(command);
    return { ok: !String(reply).startsWith("ERR"), line: reply };
  } catch (e) {
    return { ok: false, message: String(e.message || e) };
  }
});

// Язык интерфейса модуля в VectorCraft: пишем в его storage, чтобы модуль мог
// прочитать настройку, и запоминаем у себя.
ipcMain.handle("vectorcut:setLanguage", async (_event, lang) => {
  const code = ["en", "ru", "fr", "zh", "ja"].includes(String(lang)) ? String(lang) : "en";
  try {
    const storage = path.join(app.getPath("appData"), "VectorCraft", "Plug-ins", "storage", "id-ru_0vectorcut");
    if (storage) {
      fs.mkdirSync(storage, { recursive: true });
      fs.writeFileSync(path.join(storage, "language.txt"), code, "utf8");
    }
  } catch (e) {
    console.error("[vectorcut] язык модуля:", e.message);
  }
  return { ok: true, lang: code };
});

// Сведения о приложении для окна настроек.
ipcMain.handle("vectorcut:appInfo", async () => ({
  ok: true,
  version: app.getVersion(),
  electron: process.versions.electron,
  updates: "stub",
}));

// Проверка обновлений: в собранной версии — через electron-updater,
// в дев-режиме и без сети отвечаем понятным сообщением.
ipcMain.handle("vectorcut:checkUpdates", async () => {
  if (!updatesSupported()) {
    return {
      ok: true,
      available: false,
      message: app.isPackaged ? "Проверка обновлений недоступна" : "Дев-режим: обновления не проверяются",
      state: updateState,
    };
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    const latest = result?.updateInfo?.version;
    const current = app.getVersion();
    return {
      ok: true,
      available: Boolean(latest && latest !== current),
      version: latest || null,
      message: latest && latest !== current ? `Доступна версия ${latest}` : "Установлена последняя версия",
      state: updateState,
    };
  } catch (error) {
    return { ok: false, message: `Не удалось проверить обновления: ${error.message || error}`, state: updateState };
  }
});

// Установка: скачанный пакет ставим и перезапускаем приложение.
ipcMain.handle("vectorcut:runUpdate", async () => {
  if (!updatesSupported()) {
    return { ok: false, message: "Обновление доступно только в установленной версии приложения" };
  }
  try {
    if (updateState.status !== "downloaded") {
      await autoUpdater.checkForUpdates();
      return { ok: true, message: "Скачиваю обновление…", state: updateState };
    }
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
    return { ok: true, message: "Устанавливаю обновление…", state: updateState };
  } catch (error) {
    return { ok: false, message: `Не удалось обновить: ${error.message || error}`, state: updateState };
  }
});

ipcMain.handle("vectorcut:updateState", async () => ({ ok: true, state: updateState }));



ipcMain.handle("vectorcut:jogStop", async () => {
  stopJogSession();
  return { ok: true };
});
ipcMain.handle("vectorcut:readMediaWidth", async (_event, options = {}) => {
  const stepMm = Number(options.stepMm) > 0 ? Number(options.stepMm) : 0.01;
  const local = process.env.LOCALAPPDATA;
  const exe = local ? path.join(local, "VectorCut", "VectorCutAgent.exe") : null;
  if (!exe || !fs.existsSync(exe)) {
    return { ok: false, message: `Агент не найден: ${exe || "LOCALAPPDATA неизвестен"}` };
  }

  const run = () =>
    new Promise((resolve) => {
      execFile(
        exe,
        ["--media"],
        { windowsHide: true, timeout: 9000, encoding: "utf8" },
        (error, stdout, stderr) => resolve({ error, stdout: stdout || "", stderr: stderr || "" }),
      );
    });

  const { stdout } = await run();
  const text = String(stdout || "").trim();
  // Плоттер не ответил — это не ошибка, просто ничего не меняем.
  if (!text) return { ok: false, quiet: true };

  const line = text.split(/\r?\n/).find((row) => /^\s*U\s*->/.test(row));
  if (!line) return { ok: false, quiet: true };

  const nums = line
    .split("->")[1]
    .split(",")
    .map((value) => Number(value.trim()));
  const [feedUnits, widthUnits] = nums;
  if (!Number.isFinite(feedUnits) || !Number.isFinite(widthUnits) || widthUnits <= 0) {
    return { ok: false, quiet: true };
  }

  // X идёт вдоль подачи, Y — поперёк (ширина материала), единицы — шаг GP-GL.
  return {
    ok: true,
    width: Math.round(widthUnits * stepMm * 10) / 10,
    length: Math.round(feedUnits * stepMm),
    raw: line.trim(),
  };
});

ipcMain.handle("window:minimize", (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  (win || mainWindow)?.minimize();
});

ipcMain.handle("window:maximize", (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win) return;
  if (win.isMaximized()) win.unmaximize();
  else win.maximize();
});

ipcMain.handle("window:close", (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.close();
  else mainWindow?.close();
});


/* ------------------------------------------------------------------ *
 *  Панель кнопок: два Action с командами плагина + режим кнопок.
 *  VectorCraft не даёт плагинам свои кнопки в тулбаре, поэтому кнопки
 *  живут в панели Actions (Button Mode).
 *
 *  Отчёт по шагам отдаётся в интерфейс целиком — диалог показывает его
 *  без обрезки, вместе с дословным ответом VectorCraft.
 * ------------------------------------------------------------------ */

function probeControlPort(timeoutMs = 2500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: CONTROL_HOST, port: CONTROL_PORT });
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {}
      resolve(value);
    };
    socket.setTimeout(timeoutMs, () =>
      finish({ ok: false, message: `порт ${CONTROL_PORT} не ответил за ${timeoutMs} мс` }),
    );
    socket.on("connect", () =>
      finish({ ok: true, message: `канал отвечает на 127.0.0.1:${CONTROL_PORT}` }),
    );
    socket.on("error", (e) =>
      finish({
        ok: false,
        message:
          e.code === "ECONNREFUSED"
            ? `порт ${CONTROL_PORT} никто не слушает — запустите VectorCraft через vectorcraft-control.cmd`
            : String(e.message || e),
      }),
    );
  });
}

function readVectorCraftVersion() {
  try {
    const dir = path.join(app.getPath("appData"), "VectorCraft", "logs");
    if (!fs.existsSync(dir)) return null;
    const logs = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".log"))
      .map((name) => {
        const file = path.join(dir, name);
        try {
          return { file, mtime: fs.statSync(file).mtimeMs };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => b.mtime - a.mtime);
    for (const log of logs.slice(0, 4)) {
      const head = fs.readFileSync(log.file, "utf8").slice(0, 4000);
      const found = head.match(/VectorCraft (\d+\.\d+\.\d+[^\s,)]*)/);
      if (found) return found[1];
    }
  } catch {}
  return null;
}

/** Команды движка идут не как method, а через engine.execute. */
function engineExecute(command, params = {}, timeoutMs = 20000) {
  return controlRequest("engine.execute", { command, params }, timeoutMs);
}

/* ------------------------------------------------------------------ *
 *  Плагин VectorCraft: стоит ли он и установка из приложения.
 *
 *  Установка идёт через vectorcraft-cli с флагом --allow-plugin-grants:
 *  плагин просит права (doc.read, doc.write, settings, cache, commands),
 *  а по каналу управления такие права выдать нельзя — только человеком
 *  или в сессии CLI.
 * ------------------------------------------------------------------ */

const PLUGIN_ID = "ru.vectorcut";
const PLUGIN_GRANTS = ["doc.read", "doc.write", "settings", "cache", "commands"];
const VECTORCRAFT_CLI = "C:\\Program Files\\ArtCraft\\VectorCraft\\vectorcraft-cli.exe";

function pluginFile(dev = false) {
  const name = PLUGIN_ID + (dev ? ".dev" : "") + ".wasm";
  const local = path.join(__dirname, "..", "resources", "plugins", name);
  if (fs.existsSync(local)) return local;
  const packed = path.join(process.resourcesPath || "", "plugins", name);
  return fs.existsSync(packed) ? packed : null;
}

/** Каталог, где агент ищет конфиг запуска приложения. */
function launchDir() {
  const base = process.env.LOCALAPPDATA;
  return base ? path.join(base, "VectorCut") : null;
}

/**
 * Пишем конфиг под текущее окружение и убираем чужой:
 * production → launch.json на установленный exe, dev → launch.dev.json на Electron.
 */
function writeLaunchConfig() {
  const dir = launchDir();
  if (!dir) return false;
  const devFile = path.join(dir, "launch.dev.json");
  const prodFile = path.join(dir, "launch.json");
  try {
    fs.mkdirSync(dir, { recursive: true });
    // Маркер режима: по нему агент понимает, кого запускать и куда писать лог.
    fs.writeFileSync(
      path.join(dir, "mode.json"),
      JSON.stringify({ env: APP_ENV, updated: new Date().toISOString() }, null, 2),
      "utf8",
    );
    if (APP_ENV === "dev") {
      const project = path.join(__dirname, "..");
      const electron = path.join(project, "node_modules", "electron", "dist", "electron.exe");
      if (!fs.existsSync(electron)) return false;
      fs.writeFileSync(
        devFile,
        JSON.stringify({ command: electron, args: [project, "--open"], cwd: project }, null, 2),
        "utf8",
      );
      fs.rmSync(prodFile, { force: true });
    } else {
      // В production агент должен поднимать установленную копию, если она есть.
      const installed = path.join(process.env.LOCALAPPDATA || "", "Programs", "VectorCut", "VectorCut.exe");
      const command = fs.existsSync(installed) ? installed : process.execPath;
      fs.writeFileSync(
        prodFile,
        JSON.stringify({ command, args: ["--open"] }, null, 2),
        "utf8",
      );
      fs.rmSync(devFile, { force: true });
    }
    return true;
  } catch {
    return false;
  }
}

/** В дев-режиме ставим сборку плагина с пометкой (dev), в обычном — без неё. */
async function ensurePluginVariant() {
  const source = pluginFile(APP_ENV === "dev");
  if (!source || !fs.existsSync(source)) return;

  const wantedHash = crypto.createHash("sha256").update(fs.readFileSync(source)).digest("hex");
  const status = await pluginStatus();
  if (!status.connected) return;
  if (status.installed && status.hash === wantedHash) return;

  await installPlugin(source);
}

/** Файл модуля уже лежит в хранилище (даже если VectorCraft ещё не перечитал). */
function pluginInstalledOnDisk() {
  try {
    const prefix = PLUGIN_ID.replace(/\./g, "_");
    return fs
      .readdirSync(pluginStorageRoot())
      .some((name) => name.startsWith(prefix + "-") && name.endsWith(".wasm"));
  } catch {
    return false;
  }
}

function pluginStorageRoot() {
  return path.join(app.getPath("appData"), "VectorCraft", "Plug-ins");
}

async function pluginStatus() {
  try {
    const list = await engineExecute("plugin.list", {}, 6000);
    const plugins = list?.plugins || [];
    const installed = plugins.find((item) => item.id === PLUGIN_ID) || null;
    return {
      connected: true,
      installed: Boolean(installed),
      version: installed?.version || null,
      hash: installed?.hash || null,
    };
  } catch (e) {
    return {
      connected: false,
      installed: false,
      version: null,
      hash: null,
      error: String(e.message || e),
    };
  }
}

async function installPlugin(sourcePath) {
  const source = sourcePath || pluginFile(APP_ENV === "dev");
  if (!source) {
    return { ok: false, message: "в приложении нет файла модуля" };
  }
  if (!fs.existsSync(VECTORCRAFT_CLI)) {
    return { ok: false, message: "не найден vectorcraft-cli.exe — установите VectorCraft" };
  }

  const stamp = Date.now();
  const wasm = path.join(os.tmpdir(), `${PLUGIN_ID}-${stamp}.wasm`);
  const steps = path.join(os.tmpdir(), `${PLUGIN_ID}-install-${stamp}.json`);

  try {
    fs.copyFileSync(source, wasm);
    fs.writeFileSync(
      steps,
      JSON.stringify([
        {
          command: "plugin.install",
          params: { path: wasm, replace: true, grant: PLUGIN_GRANTS },
        },
      ]),
      "utf8",
    );

    const run = spawnSync(
      VECTORCRAFT_CLI,
      ["run", "--commands", steps, "--allow-plugin-grants"],
      { encoding: "utf8", timeout: 120000, windowsHide: true },
    );

    const out = `${run.stdout || ""}${run.stderr || ""}`;
    const failed = run.status !== 0 || /"error"/.test(out);

    // перезагружаем плагины в открытом VectorCraft, чтобы он увидел команды
    try {
      await engineExecute(
        "plugin.reload",
        { path: pluginStorageRoot() },
        15000,
      );
    } catch {}

    const status = await pluginStatus();
    // Плагин поставлен — с этого момента VectorCraft должен поднимать канал
    // управления при каждом запуске, а не только из «Вырезать».
    ensureVectorCraftEnv(ensureControlToken());
    if (!status.installed) {
      // CLI мог поставить модуль, а работающий VectorCraft ещё не перечитал
      // список: файл на диске есть — значит нужен перезапуск, а не ошибка.
      if (pluginInstalledOnDisk()) {
        return {
          ok: true,
          restart: true,
          message: "Модуль установлен. Перезапустите VectorCraft, чтобы команды появились в меню.",
          status,
        };
      }
      return {
        ok: false,
        message: failed ? firstError(out) || "установка не удалась" : "модуль не появился в списке",
      };
    }
    return { ok: true, message: "модуль установлен", status };
  } catch (e) {
    return { ok: false, message: String(e.message || e) };
  } finally {
    try {
      fs.unlinkSync(wasm);
    } catch {}
    try {
      fs.unlinkSync(steps);
    } catch {}
  }
}

function firstError(text) {
  const match = String(text || "").match(/"error"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  return match ? match[1].replace(/\\"/g, '"') : "";
}

ipcMain.handle("vectorcut:launchMode", () => ({ open: openRequested }));
ipcMain.handle("vectorcut:env", () => ({ env: APP_ENV, packaged: app.isPackaged }));

ipcMain.handle("vectorcut:pluginStatus", pluginStatus);
ipcMain.handle("vectorcut:installPlugin", () => installPlugin());

/* ------------------------------------------------------------------ *
 *  Горячие клавиши команд плагина
 *
 *  VectorCraft хранит их в своём наборе (`ui.shortcut_sets`) и умеет
 *  менять через команды shortcuts.list / shortcuts.set. id команды плагина —
 *  `plugin.<id плагина>.<id команды>`.
 * ------------------------------------------------------------------ */

const PLUGIN_SHORTCUTS = [
  // «Метки совмещения…» — это команда, которая открывает окно приложения.
  { id: "plugin.ru.vectorcut.marks_dialog", label: "Метки совмещения…", suggested: "Cmd+Alt+Shift+M" },
  { id: "plugin.ru.vectorcut.cut", label: "Вырезать", suggested: "Cmd+Alt+Shift+X" },
];

// Команды, которых больше нет в меню: их старые привязки снимаем при сохранении,
// иначе сочетание считается занятым и новое не назначить.
const LEGACY_SHORTCUT_IDS = ["plugin.ru.vectorcut.marks", "plugin:ru.vectorcut"];

/** Приводит ответ shortcuts.list к тому, что показывает диалог. */
function shortcutItems(list) {
  const rows = Array.isArray(list) ? list : [];
  return PLUGIN_SHORTCUTS.map((command) => {
    const found = rows.find((row) => row && row.id === command.id) || null;
    // В списке подпись идёт с хвостом «(VectorCut)» — в диалоге он лишний.
    const label = String(found?.label || command.label).replace(/\s*\(VectorCut\)\s*$/, "");
    return {
      id: command.id,
      label: label || command.label,
      shortcut: found?.shortcut || "",
      defaultShortcut: found?.default || "",
      suggested: command.suggested,
    };
  });
}

/**
 * Старое сочетание висело на команде `marks`, которая теперь просто рисует метки.
 * Переносим его на `marks_dialog` — ту, что открывает окно меток.
 */
async function migrateMarksShortcut() {
  try {
    const list = await engineExecute("shortcuts.list", {}, 8000);
    const rows = Array.isArray(list) ? list : [];
    const shortcutOf = (id) => String(rows.find((row) => row && row.id === id)?.shortcut || "");
    const legacy = shortcutOf("plugin.ru.vectorcut.marks");
    if (!legacy || shortcutOf("plugin.ru.vectorcut.marks_dialog")) return;
    // Освобождаем сочетание у всех старых привязок (команда меток и фильтр),
    // иначе VectorCraft отвечает «сочетание уже занято».
    for (const id of LEGACY_SHORTCUT_IDS) {
      await engineExecute("shortcuts.set", { id, shortcut: "" }, 8000);
    }
    await engineExecute("shortcuts.set", { id: "plugin.ru.vectorcut.marks_dialog", shortcut: legacy }, 8000);
  } catch {}
}

ipcMain.handle("vectorcut:shortcuts", async () => {
  // Заодно переносим старое сочетание на команду, открывающую окно меток.
  await migrateMarksShortcut();
  try {
    const list = await engineExecute("shortcuts.list", {}, 8000);
    return { ok: true, items: shortcutItems(list) };
  } catch (e) {
    // Канал недоступен — диалог всё равно можно показать с предложениями.
    return { ok: false, message: String(e.message || e), items: shortcutItems(null) };
  }
});

ipcMain.handle("vectorcut:setShortcuts", async (_event, bindings) => {
  const list = Array.isArray(bindings) ? bindings : [];
  const applied = [];
  // Сначала снимаем привязки со старых команд: иначе сочетание «занято».
  for (const id of LEGACY_SHORTCUT_IDS) {
    if (list.some((item) => item?.id === id && String(item?.shortcut || "").trim())) continue;
    try {
      await engineExecute("shortcuts.set", { id, shortcut: "" }, 8000);
    } catch {}
  }
  for (const item of list) {
    const command = PLUGIN_SHORTCUTS.find((entry) => entry.id === item?.id);
    if (!command) continue;
    const shortcut = String(item?.shortcut || "").trim();
    try {
      // Пустая строка убирает сочетание, как и в самом VectorCraft.
      await engineExecute("shortcuts.set", { id: command.id, shortcut }, 8000);
      applied.push({ id: command.id, shortcut, ok: true });
    } catch (e) {
      applied.push({ id: command.id, shortcut, ok: false, message: String(e.message || e) });
    }
  }
  return { ok: applied.length > 0 && applied.every((row) => row.ok), applied };
});

/** Метки совмещения в документе VectorCraft — с параметрами из окна приложения.
 *  Команда плагина принимает их все, поэтому вкладки живут у нас, а рисует модуль. */
/**
 * Метки рисует само приложение: у него полный доступ к документу, а команда
 * плагина возвращала выделение, и хост затирал им же объекты (пропадал `live`).
 * payload = { shapes: [[[x,y],…],…], masks: [[[x,y]…]…], markColor, maskColor }
 */
ipcMain.handle("vectorcut:drawMarks", async (_event, payload) => {
  try {
    const shapes = Array.isArray(payload?.shapes) ? payload.shapes : [];
    const masks = Array.isArray(payload?.masks) ? payload.masks : [];
    const fills = Array.isArray(payload?.fills) ? payload.fills : [];
    if (!shapes.length) return { ok: false, message: "Метки не рассчитаны" };
    const markColor = String(payload?.markColor || "#000000");
    const maskColor = String(payload?.maskColor || "#000000");
    const anchorsOf = (shape) => shape.map(([x, y]) => ({ x, y }));

    // Прошлый слой меток удаляем целиком: строим заново, а не поверх старого.
    // Слой может быть заблокирован — снимаем замок и повторяем, пока не исчезнет.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const doc = await engineExecute("document.json", {}, 15000);
      const stale = (doc?.layers || []).filter((layer) => String(layer?.name || "") === "Метки совмещения");
      if (!stale.length) break;
      for (const layer of stale) {
        try {
          await engineExecute("layer.setProps", { ids: [layer.id], locked: false }, 15000);
        } catch {}
        try {
          await engineExecute("layer.delete", { id: layer.id }, 15000);
        } catch {}
      }
    }

    const created = await engineExecute("layer.new", { name: "Метки совмещения", top: true, color: "Yellow" }, 15000);
    const layerId = created?.id;

    const maskIds = [];
    for (const mask of masks) {
      const made = await engineExecute("path.create", { anchors: anchorsOf(mask), closed: true }, 15000);
      if (made?.id != null) maskIds.push(made.id);
    }
    if (maskIds.length) {
      await engineExecute("paint.setFill", { ids: maskIds, color: maskColor }, 15000);
      await engineExecute("paint.setStroke", { ids: maskIds, none: true }, 15000);
    }

    // Штрих-код: залитые прямоугольники без обводки.
    const fillIds = [];
    for (const box of fills) {
      const made = await engineExecute("path.create", { anchors: anchorsOf(box), closed: true }, 15000);
      if (made?.id != null) fillIds.push(made.id);
    }
    if (fillIds.length) {
      await engineExecute("paint.setFill", { ids: fillIds, color: markColor }, 15000);
      await engineExecute("paint.setStroke", { ids: fillIds, none: true }, 15000);
    }

    const markIds = [];
    for (const shape of shapes) {
      const made = await engineExecute("path.create", { anchors: anchorsOf(shape), closed: false }, 15000);
      if (made?.id != null) markIds.push(made.id);
    }
    if (markIds.length) {
      await engineExecute("paint.setFill", { ids: markIds, none: true }, 15000);
      await engineExecute("paint.setStroke", { ids: markIds, color: markColor }, 15000);
      // Толщина «Линии»: stroke.set действует на выделение, поэтому выбираем метки.
      const weight = Number(payload?.line) > 0 ? Number(payload.line) * 2.834645669 : 0;
      if (weight > 0) {
        try {
          await engineExecute("select.set", { ids: markIds }, 15000);
          await engineExecute("stroke.set", { weight, cap: "butt" }, 15000);
        } catch {}
      }
    }
    try {
      await engineExecute("select.none", {}, 15000);
    } catch {}

    // Метки не должны случайно выделяться и сдвигаться — слой запираем.
    if (layerId != null) {
      try {
        await engineExecute("layer.setProps", { ids: [layerId], locked: true }, 15000);
      } catch {}
    }

    return { ok: true, message: `Метки совмещения: ${markIds.length} · слой «Метки совмещения» заблокирован` };
  } catch (e) {
    return { ok: false, message: String(e.message || e) };
  }
});

/** Геометрия задания для предпросмотра меток: выделение или весь документ. */
/** Рамка выделения из плагина: команда ничего не меняет, отдаёт bbox в notice. */
ipcMain.handle("vectorcut:selectionInfo", async () => {
  try {
    const reply = await engineExecute("plugin.ru.vectorcut.selection_info", {}, 15000);
    const notice = reply?.notice || (Array.isArray(reply) ? reply[0]?.notice : null);
    const parsed = typeof notice === "string" ? JSON.parse(notice) : notice;
    const rect = parsed?.selection;
    if (Array.isArray(rect) && rect.length === 4) return { ok: true, rect };
    return { ok: false, message: "Ничего не выделено" };
  } catch (e) {
    return { ok: false, message: String(e.message || e) };
  }
});

/**
 * Геометрия задания для предпросмотра. Берём её из document.json — там координаты
 * документальные; HP-GL-выгрузка пересчитывает их от угла содержимого, из-за чего
 * объекты съезжали в угол листа. Для выделения отдаём HP-GL: приложение сопоставит
 * контуры по габаритам и возьмёт их настоящие координаты.
 */
/** Краска документа (cmyk/rgb/gray) → CSS-цвет; none → null. */
function paintToCss(paint) {
  if (!paint || paint.type !== "solid" || !paint.color) return null;
  const c = paint.color;
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  if (c.model === "cmyk") {
    const k = typeof c.k === "number" ? c.k : 0;
    return `rgb(${clamp((1 - (c.c || 0)) * (1 - k))}, ${clamp((1 - (c.m || 0)) * (1 - k))}, ${clamp((1 - (c.y || 0)) * (1 - k))})`;
  }
  if (c.model === "gray" || typeof c.gray === "number") {
    const g = typeof c.gray === "number" ? c.gray : 0;
    return `rgb(${clamp(g)}, ${clamp(g)}, ${clamp(g)})`;
  }
  return `rgb(${clamp(c.r ?? 0)}, ${clamp(c.g ?? 0)}, ${clamp(c.b ?? 0)})`;
}
/** HP-GL только выделенных объектов — для режима «Только выделенное». */
ipcMain.handle("vectorcut:selectionHpgl", async () => {
  try {
    const text = await exportHpglFile(true);
    return { ok: Boolean(text), text: text || "" };
  } catch (e) {
    return { ok: false, text: "", message: String(e.message || e) };
  }
});
ipcMain.handle("vectorcut:marksPreview", async () => {
  try {
    const doc = await engineExecute("document.json", {}, 15000);
    const paths = [];
    const collect = (children) => {
      for (const child of children || []) {
        const subpaths = child?.kind?.path?.subpaths;
        if (subpaths) {
          for (const sub of subpaths) {
            const anchors = (sub?.anchors || []).filter((a) => Array.isArray(a?.p));
            if (anchors.length < 2) continue;
            const pts = [];
            const count = sub.closed ? anchors.length : anchors.length - 1;
            for (let i = 0; i < count; i += 1) {
              const a = anchors[i];
              const b = anchors[(i + 1) % anchors.length];
              const p0 = a.p;
              const p1 = Array.isArray(a.out) ? a.out : a.p;
              const p2 = Array.isArray(b.in) ? b.in : b.p;
              const p3 = b.p;
              const curved =
                Math.abs(p1[0] - p0[0]) + Math.abs(p1[1] - p0[1]) > 0.01 ||
                Math.abs(p2[0] - p3[0]) + Math.abs(p2[1] - p3[1]) > 0.01;
              if (!curved) {
                pts.push([p0[0], p0[1]]);
                continue;
              }
              // Кривую Безье разбиваем на отрезки: иначе дуга в предпросмотре
              // превращается в прямую.
              for (let k = 0; k <= 10; k += 1) {
                const u = k / 10;
                const v = 1 - u;
                const x =
                  v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0];
                const y =
                  v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1];
                pts.push([x, y]);
              }
            }
            // У открытого контура последний сегмент иначе теряется: точка конца
            // не добавляется, потому что следующий анкор уже за пределами цикла.
            if (!sub.closed) {
              const last = anchors[anchors.length - 1].p;
              pts.push([last[0], last[1]]);
            } else if (pts.length) {
              pts.push([pts[0][0], pts[0][1]]);
            }
            if (pts.length > 1) {
              // Оформление объекта: заливка и обводка как в документе.
              const items = child?.appearance?.items || [];
              const fillItem = items.find((item) => item?.kind === "fill");
              const strokeItem = items.find((item) => item?.kind === "stroke");
              paths.push({
                points: pts,
                closed: Boolean(sub.closed),
                fill: paintToCss(fillItem?.paint),
                stroke: paintToCss(strokeItem?.paint) || "rgb(100, 116, 139)",
                strokeWidth: Number(strokeItem?.width) || 1,
              });
            }
          }
        }
        const nested =
          child?.kind?.group?.children ||
          child?.kind?.layer?.children ||
          child?.children;
        if (Array.isArray(nested)) collect(nested);
      }
    };
    for (const layer of doc?.layers || []) {
      if (String(layer?.name || "") === "Метки совмещения") continue;
      collect(layer?.kind?.children);
    }

    let selection = null;
    try {
      selection = await exportHpglFile(true);
    } catch {}

    return { ok: true, paths, selection };
  } catch (e) {
    return { ok: false, message: String(e.message || e) };
  }
});

/** Запрос «Метки совмещения…» от плагина: файл в кэше его хранилища. */
function takeMarksMarker() {
  try {
    const storage = path.join(app.getPath("appData"), "VectorCraft", "Plug-ins", "storage");
    if (!fs.existsSync(storage)) return false;
    for (const entry of fs.readdirSync(storage)) {
      const cache = path.join(storage, entry, "cache");
      if (!fs.existsSync(cache)) continue;
      for (const file of fs.readdirSync(cache)) {
        const full = path.join(cache, file);
        let text = "";
        try {
          text = fs.readFileSync(full, "utf8");
        } catch {
          continue;
        }
        if (!text.startsWith('{"format":"vectorcut.marks"')) continue;
        try {
          fs.unlinkSync(full);
        } catch {}
        return true;
      }
    }
  } catch {}
  return false;
}

ipcMain.handle("vectorcut:openMarksWindow", () => {
  createMarksWindow();
  return { ok: true };
});

ipcMain.handle("vectorcut:takeMarksRequest", () => takeMarksMarker());

/** Монтажная область документа — рамка для предпросмотра меток. */
ipcMain.handle("vectorcut:marksContext", async () => {
  try {
    const doc = await engineExecute("document.json", {}, 8000);
    const model = typeof doc === "string" ? JSON.parse(doc) : doc;
    const artboard = (model?.artboards || [])[0];
    const rect = artboard?.rect;
    if (!rect) return { ok: false, message: "В документе нет монтажной области" };
    return { ok: true, rect: [rect.x0, rect.y0, rect.x1, rect.y1], name: artboard.name || "" };
  } catch (e) {
    return { ok: false, message: String(e.message || e) };
  }
});

ipcMain.handle("vectorcut:ping", async () => {  try {
    const info = await controlRequest("ui.inspect", {}, 4000);
    return { ok: true, info };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
});


// ---------- Обновления (GitHub Releases) ----------
// В упакованной сборке используем electron-updater: он читает latest.yml из
// релиза на GitHub. В дев-режиме обновлений нет — отвечаем заглушкой.
let autoUpdater = null;
try {
  // Пакет тянет зависимости только в собранном приложении.
  ({ autoUpdater } = require("electron-updater"));
} catch {
  autoUpdater = null;
}

let updateState = { status: "idle", version: null, message: "", progress: 0 };

if (autoUpdater) {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("checking-for-update", () => {
    updateState = { status: "checking", version: null, message: "Проверяю обновления…", progress: 0 };
  });
  autoUpdater.on("update-available", (info) => {
    updateState = { status: "available", version: info?.version || null, message: "Скачиваю обновление…", progress: 0 };
  });
  autoUpdater.on("update-not-available", () => {
    updateState = { status: "latest", version: app.getVersion(), message: "Установлена последняя версия", progress: 0 };
  });
  autoUpdater.on("download-progress", (progress) => {
    updateState = {
      status: "downloading",
      version: updateState.version,
      message: "Скачиваю обновление…",
      progress: Math.round(progress?.percent || 0),
    };
  });
  autoUpdater.on("update-downloaded", (info) => {
    updateState = {
      status: "downloaded",
      version: info?.version || null,
      message: "Обновление загружено — перезапустите приложение",
      progress: 100,
    };
  });
  autoUpdater.on("error", (error) => {
    updateState = { status: "error", version: null, message: String(error?.message || error), progress: 0 };
  });
}

function updatesSupported() {
  return Boolean(autoUpdater) && app.isPackaged && APP_ENV === "production";
}

app.whenReady().then(() => {
  if (!hasSingleInstanceLock) return;
  const token = ensureControlToken();
  // Канал управления в окружении пользователя: дальше VectorCraft поднимает его
  // сам при любом запуске, без ярлыков и флагов.
  ensureVectorCraftEnv(token);

  // Дев-режим: агент запускает сборку из исходников и ставится плагин с (dev).
  writeLaunchConfig();

  // «Метки совмещения…» из VectorCraft поднимает приложение только ради окна
  // меток: главное окно в этом случае не создаём.
  marksOnlySession = takeMarksMarker();

  createTray();
  if (marksOnlySession) createMarksWindow();
  else createWindow();

  setTimeout(() => {
    ensurePluginVariant().catch(() => {});
    // Сочетание со старой команды меток переносим на ту, что открывает окно.
    migrateMarksShortcut().catch(() => {});
  }, 2500);
});

app.on("before-quit", () => {
  quitting = true;
});

// Окно прячется в трей, поэтому закрытие всех окон приложение не завершает.
app.on("window-all-closed", () => {});

app.on("second-instance", (_event, argv) => {
  // «Метки совмещения…»: показываем только окно меток, главное не трогаем.
  if (takeMarksMarker()) {
    createMarksWindow();
    return;
  }
  // Сессия, поднятая ради меток, главного окна не создаёт.
  if (marksOnlySession && !mainWindow) {
    createMarksWindow();
    return;
  }
  if (Array.isArray(argv) && argv.includes("--open")) {
    openRequested = true;
    mainWindow?.webContents.send("vectorcut:open");
  }
  showMainWindow();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
  else showMainWindow();
});


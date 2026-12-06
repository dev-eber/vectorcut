# Анонс модуля VectorCut

Готовые тексты для публикации в сообществе VectorCraft (ArtCraft). Перед
публикацией подставьте свои контакты, если нужно.

Ссылки:

- репозиторий: <https://github.com/dev-eber/vectorcut>
- релиз: <https://github.com/dev-eber/vectorcut/releases/tag/v1.0.0>
- манифест модуля: [`plugin/manifest.json`](../plugin/manifest.json)
- описание канала и команд: [`docs/plugin-api.md`](plugin-api.md)

---

## Discord ArtCraft (short post, English)

**VectorCut — plotter cutting straight from VectorCraft**

I built a plugin for VectorCraft plus a companion app that sends cutting jobs to a plotter over USB.

- **Cut…** in the Object menu passes the document to the app — it lays the job out and previews it
- **Registration marks…** in a separate window: mark type, size, margin, colour, print mask, “selection only”
- tool presets (CB09U/CB15U, 30/45/60° blades), speed, force, overcut, passes
- dry run without the blade down, and a bounds trace to check placement first
- head jog from the keyboard, limits read from the plotter
- five UI languages, built-in updates

Supported today: **Graphtec CE6000-60** over HP-GL. More Graphtec models and other vendors (Summa, GCC, Roland, Mimaki, Silhouette…) are planned — the layout and preview core is device-agnostic, machines plug in as protocol adapters.

MIT, source and installer: <https://github.com/dev-eber/vectorcut>

Is there an official plugin index where third-party modules are listed? Happy to open a PR with the manifest.

## Discord ArtCraft (пост на русском)

**VectorCut — резка на Graphtec прямо из VectorCraft**

Привет! Сделал модуль для тех, кто режет на плоттере Graphtec CE6000-60.

Что умеет:

- «Вырезать» в меню «Объект» передаёт документ в приложение-спутник и открывает предпросмотр задания;
- «Метки совмещения…» — отдельное окно: тип меток, размер, отступ, цвет, маска печати, режим «только выделенное»;
- предпросмотр всего документа: заливки, обводки, цвета, кривые Безье, открытые контуры;
- раскладка: начало отсчёта, позиция, масштаб, копии с интервалом, поворот на любой угол, зеркало по X и Y;
- пресеты инструмента (CB09U/CB15U, ножи 30/45/60°), скорость, сила, перерез, проходы;
- прогон без резки и обводка габарита, чтобы проверить положение;
- продвижение головки плоттера: стрелки, Shift — быстрый ход, Space — ORIGIN;
- интерфейс на пяти языках, автообновления;
- в планах — другие модели Graphtec и другие производители плоттеров (Summa, GCC, Roland, Mimaki, Silhouette): ядро раскладки и предпросмотра от устройства не зависит, добавляются адаптеры протоколов.

Модуль — MIT, исходники открыты: https://github.com/dev-eber/vectorcut

Установка: скачать установщик → в приложении нажать «Установить модуль для VectorCraft» → в VectorCraft появятся «Вырезать» и «Метки совмещения…».

Вопрос к команде: есть ли официальный индекс/каталог плагинов, куда можно добавить модуль? Готов оформить PR с записью о нём и приложить манифест.

---

## GitHub Discussion (развёрнутый пост)

**Title:** VectorCut — plotter cutting from VectorCraft (plugin + companion app)

**Body:**

VectorCraft is close to being usable for real production work, and one of the
last gaps for print-and-cut shops is sending the artwork to a cutting plotter.
I built **VectorCut** to close that gap.

**What it does**

- adds `Cut…` and `Registration marks…` to the Object menu (`plugin.ru.vectorcut.cut`, `plugin.ru.vectorcut.marks_dialog`);
- hands the document to a companion desktop app that lays the job out on the media, previews it and sends HP-GL to a Graphtec CE6000-60 over USB;
- registration marks: T-mark geometry, margin, colour, print mask, “selection only” mode — marks always keep their place;
- tool presets: CB09U/CB15U holders, 30°/45°/60° blades, speed, force, acceleration, passes, overcut, edge pressure;
- dry run (no blade down) and bounds trace to check placement before cutting;
- plotter head jog with keyboard (arrows / Shift / Space), limits read from the plotter;
- five UI languages, built-in updates.

**Plugin details**

- id `ru.vectorcut`, ABI 1, `ru.vectorcut.wasm` (122 400 bytes, SHA-256 `371bb26237ad83c86362a386539625943969769f86ce52c1a98626f241cb79c8`);
- permissions: `doc.read`, `doc.write`, `settings`, `cache`, `commands`;
- manifest: `plugin/manifest.json` in the repo;
- control channel usage is documented in `docs/plugin-api.md` (TCP 7979, token auth, JSON lines, `engine.execute`).

**Roadmap**

The layout, preview, marks and presets are device-agnostic; only the command
language and control-channel quirks live in adapters. Planned:

- more Graphtec models (other CE/FC series) with capability probing instead of hardcoded limits;
- other manufacturers (Summa, GCC, Roland, Mimaki, Silhouette, …) as separate protocol adapters behind the same job pipeline;
- one adapter contract: connect, move, query limits, send job — no forks for a new device;
- per-vendor tool presets so a new machine works out of the box.

**Questions**

1. Is there an official plugin index or catalogue where third-party modules are listed? I would happily open a PR adding VectorCut.
2. Is `plugin.ru.vectorcut.selection_info` (read-only selection bounds) an acceptable pattern, or is there a supported API for reading the selection without exporting?
3. Anything in ABI 1 we should avoid in a module that ships to end users?

MIT licensed, source and releases: https://github.com/dev-eber/vectorcut

---

## Однострочник для README/каталогов

`VectorCut — plugin + companion app that sends VectorCraft documents to a cutting plotter: registration marks, tool presets, live preview, dry run, HP-GL over USB. Graphtec CE6000-60 today; more models and vendors (Summa, GCC, Roland, Mimaki, Silhouette) are on the roadmap.`

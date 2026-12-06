<div align="center">

<img src="resources/tray.png" width="96" alt="VectorCut" />

# VectorCut

**Подготовка и отправка заданий на режущий плоттер прямо из VectorCraft.**

[![Release](https://img.shields.io/github/v/release/dev-eber/vectorcut?style=flat-square)](https://github.com/dev-eber/vectorcut/releases)
[![License](https://img.shields.io/github/license/dev-eber/vectorcut?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/платформа-Windows-0078D6?style=flat-square)](#требования)
[![Electron](https://img.shields.io/badge/Electron-33-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)

**Русский** · [English](README.md)

</div>

---

## Что это

VectorCut — приложение-спутник для плагина **VectorCraft**. Оно забирает
документ, раскладывает задание на материале, показывает предпросмотр и
отправляет резку на плоттер **Graphtec CE6000-60** по USB — с метками
совмещения, пресетами инструмента и режимом прогона без резки.

<table>
<tr>
<td><img src="docs/screenshots/main.png" alt="Главное окно" /></td>
</tr>
<tr>
<td align="center"><sub>Главное окно: предпросмотр, раскладка задания, настройки панели</sub></td>
</tr>
</table>

## Возможности

- **Живой предпросмотр** всего документа: реальные заливки, обводки, цвета,
  кривые Безье, незамкнутые контуры — на белом листе с линейками.
- **Раскладка задания**: начало отсчёта (угол/центр), позиция, масштаб,
  копии с интервалом, поворот на любой угол, зеркало по горизонтали и вертикали.
- **Метки совмещения**: геометрия T-меток, отступ, цвет, маска печати, режим
  «только выделенное»; метки всегда остаются на своих местах.
- **Пресеты инструмента**: держатели CB09U / CB15U, ножи 30°/45°/60°, скорость,
  сила, ускорение, проходы, перерез, прижим кромки, тангенциальный нож.
- **Прогон и границы**: отправить задание без опускания ножа или обвести только
  габарит, чтобы проверить положение.
- **Продвижение головки**: шаг стрелками, `Shift` — быстрый ход, `Space` — ORIGIN,
  границы читаются с плоттера.
- **Пять языков**: английский, русский, французский, китайский, японский —
  приложение и модуль в VectorCraft используют одну настройку.
- **Встроенные обновления**: проверка, загрузка и установка новых версий с GitHub.

<table>
<tr>
<td><img src="docs/screenshots/marks.png" alt="Метки совмещения" /></td>
<td><img src="docs/screenshots/settings.png" alt="Настройки" /></td>
</tr>
<tr>
<td align="center"><sub>Окно меток совмещения</sub></td>
<td align="center"><sub>Настройки: версия, обновления, язык</sub></td>
</tr>
</table>

## Требования

| | |
|---|---|
| ОС | Windows 10 / 11 (x64) |
| Плоттер | Graphtec CE6000-60 (HP-GL по USB) |
| VectorCraft | установлен, плагин **VectorCut** ставится из приложения |
| Дополнительно | установщик самодостаточный; агент плоттера собирается из `agent/` |

> GP-GL по USB-каналу, который использует приложение, не работает: плоттер не
> принимает в этом режиме команды. Используйте **HP-GL**.

## Установка

1. Скачайте `VectorCut-Setup-<версия>.exe` из
   [Releases](https://github.com/dev-eber/vectorcut/releases).
2. Запустите установщик и откройте **VectorCut**.
3. В приложении нажмите **«Установить модуль для VectorCraft»** — плагин
   появится в меню «Объект» у VectorCraft.
4. В VectorCraft вызовите **«Вырезать»** (или «Метки совмещения») — приложение
   получит документ и покажет предпросмотр.

Обновления ставятся из **Настройки → Обновления → Проверить обновления**.

## Разработка

```bash
pnpm install          # зависимости
pnpm dev              # Vite-сервер для интерфейса
pnpm start            # Electron с собранным интерфейсом (dev)
pnpm build            # production-сборка интерфейса
pnpm dist             # установщик Windows в release/
```

Нужны Node.js 20+ и pnpm 9+.

### Структура

```
electron/       главный процесс: окна, IPC, плагин, HP-GL, агент плоттера
src/app/        App.jsx (композиция) и AppHeader
src/components/ ui-примитивы, layout, иконки
src/features/   job, instrument, preview, marks, conditions, jog, shortcuts, settings
src/i18n/       глобальная таблица переводов + babel-плагин i18n
src/lib/        чистая логика: cutting, marks, media, tools, shortcuts```

`agent/` — Rust-часть, которая общается с плоттером по USB и отправляет
задания из очереди. Сборка: `pnpm agent:build` (или `cargo build --release`),
затем положить `VectorCutAgent.exe` в `%LOCALAPPDATA%\VectorCut\` — приложение
запустит его само.

```
```

Подробнее и правила кода: [`src/README.md`](src/README.md).

### Правила языков

В коде нет «простого» текста — все видимые строки проходят через i18n:

- babel-плагин на сборке оборачивает JSX-текст и атрибуты в `__vcT("…")`;
- ключи лежат одной глобальной таблицей в
  [`src/i18n/dictionary.js`](src/i18n/dictionary.js) в формате
  `"исходная строка": ["en", "fr", "zh", "ja"]`;
- нет перевода — показывается исходная строка, словарь можно пополнять частями.

## Модуль для VectorCraft

Модуль, который загружает VectorCraft, публикуется отдельным артефактом:

- манифест — [`plugin/manifest.json`](plugin/manifest.json) (id `ru.vectorcut`, ABI 1, права, команды);
- описание для проверяющих — [`plugin/README.md`](plugin/README.md);
- канал управления и команды — [`docs/plugin-api.md`](docs/plugin-api.md);
- `ru.vectorcut.wasm` и `SHA256SUMS.txt` приложены к каждому релизу.

## Участие

Issues и pull request'ы приветствуются. Пожалуйста, соблюдайте соглашения из
`src/README.md`: логика — в `src/lib`, состояние функции — в
`src/features/<имя>`, переводы — в глобальной таблице.

## Лицензия

[MIT](LICENSE) © VectorCut contributors

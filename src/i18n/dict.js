import { DICTIONARY } from "./dictionary";

export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "ru", label: "Русский" },
  { code: "fr", label: "Français" },
  { code: "zh", label: "中文" },
  { code: "ja", label: "日本語" },
];

const LANGS = ["en", "fr", "zh", "ja"];

/** Русская строка → { en, fr, zh, ja }. */
export const DICT = Object.fromEntries(
  Object.entries(DICTIONARY)
    .filter(([, values]) => Array.isArray(values) && values.length === LANGS.length)
    .map(([key, values]) => [key, Object.fromEntries(LANGS.map((lang, index) => [lang, values[index]]))]),
);

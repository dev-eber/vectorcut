import * as React from "react";

/**
 * Трансляция во время рендера: используется автоматической заменой строк
 * в JSX (см. i18n/babel-plugin.js) и компонентом Tr.
 *
 * Язык хранится в модуле, поэтому функцию можно вызывать откуда угодно, а
 * перерисовку при смене языка обеспечивает remount дерева (key={lang}).
 */
let currentLang = "en";
let dictionary = {};

export function setRuntimeLang(lang) {
  currentLang = lang || "en";
}

export function setRuntimeDictionary(dict) {
  dictionary = dict || {};
}

export function runtimeLang() {
  return currentLang;
}

const UNITS = { en: "mm", fr: "mm", zh: "毫米", ja: "mm" };

export function translate(text) {
  if (text == null) return "";
  const source = String(text);
  if (currentLang === "ru") return source;
  const entry = dictionary[source];
  const translated = entry?.[currentLang] || entry?.en || source;
  // Единицы в собранных строках («205.9 × 269.4 мм») тоже переводим.
  return translated.replace(/(\d)\s*мм/g, `$1 ${UNITS[currentLang] || "mm"}`);
}

/** Глобальная функция для кода, переписанного babel-плагином. */
export function installRuntime() {
  if (typeof window !== "undefined") {
    window.__vcT = translate;
  }
}

export function Tr({ children }) {
  if (typeof children === "string") return translate(children);
  if (Array.isArray(children)) {
    return children.map((child, index) =>
      typeof child === "string" ? <React.Fragment key={index}>{translate(child)}</React.Fragment> : child,
    );
  }
  return children;
}

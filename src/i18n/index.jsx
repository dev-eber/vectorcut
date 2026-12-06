import * as React from "react";
import { DICT, LANGUAGES } from "./dict";
import { installRuntime, setRuntimeDictionary, setRuntimeLang, Tr as RuntimeTr, translate } from "./runtime";

const STORAGE_KEY = "vectorcut.lang";

const I18nContext = React.createContext({
  lang: "en",
  setLang: () => {},
  t: (text) => text,
});

function readLang() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && LANGUAGES.some((item) => item.code === saved)) return saved;
  } catch {
    /* localStorage может быть недоступен */
  }
  return "en";
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = React.useState(readLang);

  // Строки, переписанные babel-плагином, берут перевод из runtime-словаря.
  setRuntimeDictionary(DICT);
  setRuntimeLang(lang);
  installRuntime();
  React.useEffect(() => {
    setRuntimeLang(lang);
  }, [lang]);

  const setLang = React.useCallback((next) => {
    const code = LANGUAGES.some((item) => item.code === next) ? next : "en";
    setLangState(code);
    try {
      window.localStorage.setItem(STORAGE_KEY, code);
    } catch {
      /* игнорируем */
    }
    // Язык модуля в VectorCraft меняем там же, где язык приложения.
    window.vectorcut?.setLanguage?.(code);
  }, []);

  React.useEffect(() => {
    document.documentElement.lang = lang;
    window.vectorcut?.setLanguage?.(lang);
  }, [lang]);

  const t = React.useCallback(
    (text) => {
      if (text == null) return "";
      if (lang === "ru") return text;
      const entry = DICT[text];
      return entry?.[lang] || entry?.en || text;
    },
    [lang],
  );

  return React.createElement(I18nContext.Provider, { value: { lang, setLang, t } }, children);
}

export function useI18n() {
  return React.useContext(I18nContext);
}

/** Переводит текстовый узел: <Tr>Материал</Tr>. */
export function Tr({ children }) {
  return <RuntimeTr>{children}</RuntimeTr>;
}

/** Перевод строки вне компонента (для title/aria/tooltip). */
export function useT() {
  return useI18n().t;
}

export { LANGUAGES };

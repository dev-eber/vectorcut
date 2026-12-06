import * as React from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import MarksWindow from "./features/marks/MarksWindow";
import { I18nProvider } from "./i18n";
import "./index.css";

// То же окно-приложение, но с #marks — отдельное окно настроек меток.
const isMarksWindow = window.location.hash.replace("#", "") === "marks";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>{isMarksWindow ? <I18nProvider>
      <MarksWindow />
    </I18nProvider> : <I18nProvider>
      <App />
    </I18nProvider>}</React.StrictMode>
);

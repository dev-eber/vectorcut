import * as React from "react";
import { Download, Language } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n, LANGUAGES } from "@/i18n";

/**
 * Настройки приложения: версия, обновления (заглушка) и язык интерфейса.
 * Смена языка сразу применяется к приложению и к модулю в VectorCraft.
 */
export function SettingsDialog({ open, onClose }) {
  const { lang, setLang, t } = useI18n();
  const [info, setInfo] = React.useState({ version: "—" });
  const [updateState, setUpdateState] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    window.vectorcut?.appInfo?.().then((res) => {
      if (alive && res?.ok) setInfo(res);
    });
    return () => {
      alive = false;
    };
  }, [open]);

  async function checkUpdates() {
    setBusy(true);
    setUpdateState("");
    try {
      const res = await window.vectorcut?.checkUpdates?.();
      setUpdateState(res?.message || t("Уже последняя версия"));
    } finally {
      setBusy(false);
    }
  }

  // Пока идёт скачивание, обновляем подпись из состояния обновления.
  React.useEffect(() => {
    if (!open) return undefined;
    const timer = window.setInterval(async () => {
      const res = await window.vectorcut?.updateState?.();
      const state = res?.state;
      if (!state) return;
      if (state.status === "downloading" || state.status === "downloaded") {
        setUpdateState(
          state.progress > 0 && state.progress < 100
            ? `${t(state.message)}${" "}${state.progress}%`
            : t(state.message),
        );
      }
    }, 1200);
    return () => window.clearInterval(timer);
  }, [open, t]);

  async function runUpdate() {
    setBusy(true);
    try {
      const res = await window.vectorcut?.runUpdate?.();
      setUpdateState(res?.message || "");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("Настройки")}
      subtitle="VectorCut"
      footer={
        <Button size="sm" onClick={onClose}>
          {t("Закрыть")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t("Версия")}>
          <div className="flex items-center gap-2">
            <span className="text-sm tabular-nums">{info.version}</span>
            <span className="text-[11px] text-muted-foreground">Electron {info.electron || "—"}</span>
          </div>
        </Field>

        <Field label={t("Обновления")}>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={checkUpdates}>
              {t("Проверить обновления")}
            </Button>
            <Button size="sm" disabled={busy} onClick={runUpdate}>
              <Download className="h-3.5 w-3.5" />
              {t("Обновить")}
            </Button>
            {updateState ? (
              <span className="text-[11px] text-muted-foreground">{updateState}</span>
            ) : null}
          </div>
        </Field>

        <Field label={t("Язык приложения")}>
          <div className="flex items-center gap-2">
            <Language className="h-4 w-4 shrink-0 text-muted-foreground" />
            <Select
              className="w-[220px]"
              value={lang}
              onValueChange={(value) => setLang(value)}
              options={LANGUAGES.map((item) => ({ value: item.code, label: item.label }))}
              translateOptions={false}
              ariaLabel={t("Язык приложения")}
            />
          </div>
          <p className="mt-1 text-[11px] leading-tight text-muted-foreground">
            {t("Язык применяется к приложению и к модулю в VectorCraft")}
          </p>
        </Field>
      </div>
    </Dialog>
  );
}

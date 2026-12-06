import * as React from "react";
import {
  CheckCircle2,
  CircleSlash,
  Keyboard,
  Minus,
  Move,
  PenWriting,
  RefreshCw,
  Scan,
  Settings2,
  Square,
  X,
} from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { useI18n } from "@/i18n";

/**
 * Шапка окна: логотип, состояние VectorCraft, команды и системные кнопки.
 * Вся логика — в App, сюда приходят только обработчики.
 */
export function AppHeader({
  appEnv,
  plugin,
  installing,
  onInstall,
  onShortcuts,
  onMarks,
  onJog,
  onSettings,
}) {
  const { t } = useI18n();
  return (
    <header className="drag-region flex h-14 shrink-0 items-center justify-between px-4">    
            <div className="flex items-center gap-3">    
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary">    
                <PenWriting className="h-4 w-4" />    
              </div>    
              <div>    
                <div className="flex items-center gap-1.5 text-sm font-semibold leading-tight">    
                  VectorCut    
                  {appEnv === "dev" ? <Badge variant="destructive">dev</Badge> : null}    
                </div>    
                <div className="text-[11px] leading-tight text-muted-foreground">    
                  {t("Подготовка и отправка задания")}    
                </div>    
              </div>    
            </div>    
            <div    
              className="flex items-center gap-2"    
              style={{ WebkitAppRegion: "no-drag" }}    
            >    
              {plugin.installed ? (    
                <>    
                  <div className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground">    
                    {plugin.connected ? (    
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />    
                    ) : (    
                      <CircleSlash className="h-3.5 w-3.5 text-muted-foreground/60" />    
                    )}    
                    {plugin.connected ? "VectorCraft подключён" : "VectorCraft не подключён"}    
                  </div>    
                  <button    
                    type="button"    
                    onClick={onShortcuts}    
                    className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"    
                    title="Горячие клавиши команд VectorCut"    
                  >    
                    <Keyboard className="h-3.5 w-3.5" />    
                  </button>    
                  <button    
                    type="button"    
                    onClick={() => window.vectorcut?.openMarksWindow?.()}    
                    className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"    
                    title="Метки совмещения — параметры и построение"    
                  >    
                    <Scan className="h-3.5 w-3.5" />    
                  </button>    
                  <Hint text="Окно построения меток совмещения: размер, отступ, цвета и предпросмотр." side="bottom" />    
                  <button    
                    type="button"    
                    onClick={onJog}    
                    className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"    
                    title="Продвижение головки плоттера"    
                  >    
                    <Move className="h-3.5 w-3.5" />    
                  </button>    
                  <Hint text="Продвижение головки: стрелки шагами, Shift — быстрый ход, Space — ORIGIN. Границы берутся с плоттера." side="bottom" />    
                </>    
              ) : (    
                  <Button    
                  size="sm"    
                  disabled={installing}    
                  title="Установить плагин VectorCut в VectorCraft"    
                  onClick={onInstall}    
                >    
                  {installing ? (    
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />    
                  ) : null}    
                  {installing ? "Установка..." : "Установить модуль для VectorCraft"}    
                </Button>    
              )}    
              <button    
                type="button"    
                onClick={onSettings}    
                className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"    
                title="Настройки приложения"    
              >    
                <Settings2 className="h-3.5 w-3.5" />    
              </button>    
              <div className="ml-1 flex items-center gap-0.5">    
                <button    
                  type="button"    
                  onClick={() => window.vectorcut?.win?.minimize()}    
                  className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"    
                  title="Свернуть"    
                >    
                  <Minus className="h-3.5 w-3.5" />    
                </button>    
                <button    
                  type="button"    
                  onClick={() => window.vectorcut?.win?.maximize()}    
                  className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"    
                  title="Развернуть"    
                >    
                  <Square className="h-3 w-3" />    
                </button>    
                <button    
                  type="button"    
                  onClick={() => window.vectorcut?.win?.close()}    
                  className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-destructive/80 hover:text-destructive-foreground"    
                  title="Закрыть"    
                >    
                  <X className="h-3.5 w-3.5" />    
                </button>    
              </div>    
            </div>    
          </header>
  );
}

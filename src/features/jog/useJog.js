import * as React from "react";

/**
 * Управление кареткой плоттера: постоянный сеанс через main-процесс.
 *
 * Плоттер выполняет блок только после закрытия порта, поэтому каждый шаг —
 * отдельная команда; удержание повторяет её таймером, чтобы движение было
 * непрерывным. Ничего не отправляем при открытии окна: любой запрос держит
 * плоттер в состоянии «Обработка».
 */
const UNITS_PER_MM = 40;

export function useJog() {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [step, setStep] = React.useState(10);
  const [status, setStatus] = React.useState("");
  const timer = React.useRef(null);

  const stop = React.useCallback(() => {
    if (timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  const command = React.useCallback(async (line, describe) => {
    setBusy(true);
    try {
      const res = await window.vectorcut?.jogCmd?.(line);
      if (!res?.ok) {
        setStatus(res?.message || res?.line || "Плоттер не ответил");
        return;
      }
      const pos = /POS\s+(-?\d+)\s+(-?\d+)/.exec(String(res.line || ""));
      if (pos) {
        const x = Math.round(Number(pos[1]) / UNITS_PER_MM);
        const y = Math.round(Number(pos[2]) / UNITS_PER_MM);
        setStatus(`${describe ? `${describe} · ` : ""}X ${x} мм, Y ${y} мм`);
      } else {
        setStatus(describe || res.line || "Готово");
      }
    } catch (error) {
      setStatus(String(error?.message || error));
    } finally {
      setBusy(false);
    }
  }, []);

  const head = React.useCallback(
    (dxMm, dyMm) => {
      const line = `JOG ${Math.round(dxMm * UNITS_PER_MM)} ${Math.round(dyMm * UNITS_PER_MM)}`;
      command(line);
      if (timer.current) window.clearInterval(timer.current);
      timer.current = window.setInterval(() => command(line), 250);
    },
    [command],
  );

  // Открыли окно — готовим сеанс; закрыли — останавливаем движение.
  React.useEffect(() => {
    if (!open) {
      window.vectorcut?.jogStop?.();
      return undefined;
    }
    setStatus("");
    stop();
    // Кареткой управляем только по HP-GL: GP-GL по этому каналу не работает.
    window.vectorcut?.jogProtocol?.("hpgl");
    return () => {
      window.vectorcut?.jogStop?.();
    };
  }, [open, stop]);

  // Клавиатура: стрелки — шаг, Shift — быстрый ход, пробел — ORIGIN.
  React.useEffect(() => {
    if (!open) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Shift") {
        if (!event.repeat) window.vectorcut?.jogCmd?.("FAST on");
        return;
      }
      if (event.key === " ") {
        event.preventDefault();
        if (!event.repeat) command("ORIGIN", "ORIGIN установлен");
        return;
      }
      const moves = {
        ArrowLeft: [0, step],
        ArrowRight: [0, -step],
        ArrowUp: [-step, 0],
        ArrowDown: [step, 0],
      };
      const move = moves[event.key];
      if (!move) return;
      event.preventDefault();
      head(move[0], move[1]);
    };

    const onKeyUp = (event) => {
      if (event.key === "Shift") window.vectorcut?.jogCmd?.("FAST off");
      if (event.key.startsWith("Arrow")) stop();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [open, step, command, head, stop]);

  return { open, setOpen, busy, step, setStep, status, command, stop, head };
}

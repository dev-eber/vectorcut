/**
 * Сочетание клавиш в нотации VectorCraft: Ctrl → Cmd, порядок модификаторов
 * Cmd+Alt+Shift, затем сама клавиша. `null` — нажаты только модификаторы.
 */
export function shortcutFromEvent(event) {
  if (["Control", "Alt", "Shift", "Meta", "OS", "CapsLock"].includes(event.key)) return null;
  const parts = [];
  if (event.ctrlKey || event.metaKey) parts.push("Cmd");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  let key = event.key;
  if (key === " ") key = "Space";
  else if (key.length === 1) key = key.toUpperCase();
  else if (/^F\d{1,2}$/.test(key)) key = key;
  else if (key.startsWith("Arrow")) key = key.slice(5);
  else if (!["Enter", "Tab", "Insert", "Home", "End", "PageUp", "PageDown"].includes(key)) return null;
  parts.push(key);
  return parts.join("+");
}

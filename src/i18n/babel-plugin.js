/**
 * Babel-плагин: всё, что видит пользователь, проходит через i18n.
 *
 *  - текстовые узлы JSX с кириллицей → {__vcT("текст")}
 *  - строковые атрибуты JSX с кириллицей (title, aria-label, placeholder…) → {__vcT("текст")}
 *  - строки и тернарники в JSX-выражениях-детях → {__vcT(выражение)}
 *
 * Ключ перевода — исходная русская строка (см. src/i18n/table-*.js). Функция
 * __vcT ставится на window в src/i18n/runtime.jsx. Сравнения и данные не
 * трогаем: translate() без записи в словаре возвращает строку как есть.
 */
const CYRILLIC = /[А-Яа-яЁё]/;

function isCyrillic(value) {
  return typeof value === "string" && CYRILLIC.test(value);
}

module.exports = function i18nPlugin({ types: t }) {
  let used = false;
  const call = (value) => {
    used = true;
    return t.callExpression(t.identifier("__vcT"), [value]);
  };

  const hasJsx = (node) => {
    if (!node) return false;
    if (t.isJSXElement(node) || t.isJSXFragment(node)) return true;
    if (t.isConditionalExpression(node)) return hasJsx(node.consequent) || hasJsx(node.alternate);
    if (t.isLogicalExpression(node)) return hasJsx(node.left) || hasJsx(node.right);
    return false;
  };

  const containsCyrillic = (node) => {
    let found = false;
    const visit = (current) => {
      if (!current || found) return;
      if (t.isStringLiteral(current)) {
        if (isCyrillic(current.value)) found = true;
        return;
      }
      if (t.isTemplateLiteral(current)) {
        if (current.quasis.some((quasi) => isCyrillic(quasi.value.cooked || ""))) found = true;
        return;
      }
      if (t.isConditionalExpression(current)) {
        visit(current.consequent);
        visit(current.alternate);
        return;
      }
      if (t.isLogicalExpression(current)) {
        visit(current.left);
        visit(current.right);
      }
    };
    visit(node);
    return found;
  };

  return {
    name: "vectorcut-i18n",
    visitor: {
      Program: {
        enter() {
          used = false;
        },
        exit(path) {
          if (!used) return;
          const has = path.node.body.some(
            (node) =>
              t.isImportDeclaration(node) &&
              node.source.value === "@/i18n/runtime" &&
              node.specifiers.some((spec) => spec.local.name === "__vcT"),
          );
          if (has) return;
          path.node.body.unshift(
            t.importDeclaration(
              [t.importSpecifier(t.identifier("__vcT"), t.identifier("translate"))],
              t.stringLiteral("@/i18n/runtime"),
            ),
          );
        },
      },
      JSXText(path) {
        const value = path.node.value;
        if (!isCyrillic(value)) return;
        const trimmed = value.trim();
        if (!trimmed) return;
        const lead = /^\s/.test(value) ? " " : "";
        const tail = /\s$/.test(value) ? " " : "";
        path.replaceWith(
          t.jsxExpressionContainer(
            t.binaryExpression(
              "+",
              t.binaryExpression("+", t.stringLiteral(lead), call(t.stringLiteral(trimmed))),
              t.stringLiteral(tail),
            ),
          ),
        );
      },

      JSXAttribute(path) {
        const value = path.node.value;
        if (!t.isStringLiteral(value) || !isCyrillic(value.value)) return;
        path.node.value = t.jsxExpressionContainer(call(t.stringLiteral(value.value)));
      },

      JSXExpressionContainer(path) {
        if (!t.isJSXElement(path.parent) && !t.isJSXFragment(path.parent)) return;
        const expression = path.node.expression;
        if (t.isJSXEmptyExpression(expression)) return;
        if (t.isJSXElement(expression) || t.isJSXFragment(expression)) return;
        if (t.isCallExpression(expression) || t.isArrayExpression(expression)) return;
        if (t.isObjectExpression(expression) || t.isArrowFunctionExpression(expression)) return;

        // Тернарник и логические выражения переводим, только если ветки —
        // тексты, а не JSX-элементы.
        if (t.isConditionalExpression(expression) || t.isLogicalExpression(expression)) {
          if (hasJsx(expression) || !containsCyrillic(expression)) return;
          path.node.expression = call(expression);
          return;
        }
        if (!hasJsx(expression) && containsCyrillic(expression)) {
          path.node.expression = call(expression);
        }
      },
    },
  };
};

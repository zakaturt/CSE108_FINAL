/**
 * Word suggestions for the code editor.
 * Lists common fix words plus names already in the text. Two letters open it.
 */

const JS_WORDS = [
  "const",
  "let",
  "var",
  "function",
  "return",
  "if",
  "else",
  "for",
  "while",
  "of",
  "in",
  "typeof",
  "null",
  "undefined",
  "true",
  "false",
  "new",
  "throw",
  "try",
  "catch",
  "break",
  "continue",
  "length",
  "push",
  "pop",
  "shift",
  "unshift",
  "slice",
  "splice",
  "includes",
  "indexOf",
  "find",
  "findIndex",
  "some",
  "every",
  "map",
  "filter",
  "reduce",
  "forEach",
  "sort",
  "reverse",
  "join",
  "split",
  "trim",
  "toLowerCase",
  "toUpperCase",
  "startsWith",
  "endsWith",
  "Number",
  "String",
  "Boolean",
  "Array",
  "Object",
  "Math",
  "Math.abs",
  "Math.floor",
  "Math.ceil",
  "Math.round",
  "Math.max",
  "Math.min",
  "Math.pow",
  "Math.sqrt",
  "Array.isArray",
  "isNaN",
  "parseInt",
  "parseFloat",
  "JSON",
  "Set",
  "Map",
  "console.log",
];

const PY_WORDS = [
  "def",
  "return",
  "if",
  "elif",
  "else",
  "for",
  "while",
  "in",
  "not",
  "and",
  "or",
  "is",
  "None",
  "True",
  "False",
  "pass",
  "break",
  "continue",
  "try",
  "except",
  "finally",
  "raise",
  "lambda",
  "import",
  "from",
  "as",
  "len",
  "range",
  "sum",
  "min",
  "max",
  "abs",
  "pow",
  "round",
  "sorted",
  "reversed",
  "enumerate",
  "zip",
  "any",
  "all",
  "list",
  "dict",
  "set",
  "tuple",
  "str",
  "int",
  "float",
  "bool",
  "isinstance",
  "print",
  "append",
  "extend",
  "insert",
  "pop",
  "remove",
  "index",
  "count",
  "split",
  "join",
  "strip",
  "lower",
  "upper",
  "replace",
  "startswith",
  "endswith",
  "keys",
  "values",
  "items",
  "get",
];

  // Word right before the caret, including after a dot.
const TAIL = /[\w$]+$/;

/** Word before the caret and its start index. */
export function wordAt(text, caret) {
  const head = String(text || "").slice(0, Math.max(0, caret));
  const match = head.match(TAIL);
  if (!match) return { prefix: "", start: head.length };
  return { prefix: match[0], start: head.length - match[0].length };
}

/** Unique names used in the text. */
function namesIn(text) {
  const seen = new Set();
  const out = [];
  for (const name of String(text || "").match(/[A-Za-z_$][\w$]*/g) || []) {
    if (!seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

/** Up to six matches for the typed word, or null. */
export function suggestFor(text, caret, language = "js", fnName = "") {
  const { prefix, start } = wordAt(text, caret);
  if (prefix.length < 2) return null;

  const lower = prefix.toLowerCase();
  const words = [];
  const seen = new Set([prefix]);
  const push = (word) => {
    if (!word || words.length >= 6 || seen.has(word)) return;
    if (!word.toLowerCase().startsWith(lower)) return;
    seen.add(word);
    words.push(word);
  };

  // Text names first, then the function name, then keywords.
  for (const name of namesIn(text)) push(name);
  push(fnName);
  for (const word of language === "py" ? PY_WORDS : JS_WORDS) push(word);

  if (!words.length) return null;
  return { prefix, start, items: words };
}

/** Replace the typed word and return the new caret. */
export function applySuggestion(text, start, prefix, word) {
  const head = text.slice(0, start);
  const tail = text.slice(start + prefix.length);
  return { value: head + word + tail, caret: (head + word).length };
}

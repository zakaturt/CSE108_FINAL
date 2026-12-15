const INDENT = "\t";
const OUTDENT = /^( {1,2}|\t)/;

/**
 * Indent or outdent the selected lines and move the caret with them.
 * The unit is a tab for JavaScript and four spaces for Python.
 */
export function indentSelection(value, start, end, outdent = false, unit = INDENT) {
  const indent = unit || INDENT;
  const hasSelection = start !== end;

  if (!outdent && !hasSelection) {
    return {
      value: `${value.slice(0, start)}${indent}${value.slice(start)}`,
      start: start + indent.length,
      end: end + indent.length,
    };
  }

  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = value.indexOf("\n", end);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;

  const lines = value.slice(lineStart, lineEnd).split("\n");
  // A tab undoes a tab or a short space run. Spaces undo a tab or the same run.
  const outdentRe =
    indent === INDENT ? OUTDENT : new RegExp(`^(\\t| {1,${indent.length}})`);
  const changed = lines.map((line) =>
    outdent ? line.replace(outdentRe, "") : indent + line
  );
  const shifts = changed.map((line, index) => line.length - lines[index].length);
  const nextValue = `${value.slice(0, lineStart)}${changed.join("\n")}${value.slice(lineEnd)}`;

  const firstShift = shifts[0];
  if (!hasSelection) {
    return {
      value: nextValue,
      start: Math.max(lineStart, start + firstShift),
      end: Math.max(lineStart, end + firstShift),
    };
  }

  const totalShift = shifts.reduce((sum, shift) => sum + shift, 0);
  const startAt = Math.min(nextValue.length, Math.max(lineStart, start + firstShift));
  return {
    value: nextValue,
    start: startAt,
    end: Math.max(startAt, Math.min(nextValue.length, end + totalShift)),
  };
}

export interface EditorIndentConfig {
  unit: string;
  size: number;
  label: string;
  isPythonLike: boolean;
  isRubyLike: boolean;
}

const TWO_SPACE_LANGS = new Set(["javascript", "typescript", "nodejs", "ruby", "dart", "haskell", "scala"]);
const PYTHON_LANGS = new Set(["python", "python3", "pypy3"]);

export function getEditorIndentConfig(langKey: string): EditorIndentConfig {
  const k = (langKey || "").toLowerCase();
  if (k === "go") {
    return { unit: "\t", size: 4, label: "Tab: 4", isPythonLike: false, isRubyLike: false };
  }
  if (TWO_SPACE_LANGS.has(k)) {
    return { unit: "  ", size: 2, label: "Spaces: 2", isPythonLike: false, isRubyLike: k === "ruby" };
  }
  return {
    unit: "    ",
    size: 4,
    label: "Spaces: 4",
    isPythonLike: PYTHON_LANGS.has(k),
    isRubyLike: false,
  };
}

const OPEN_TO_CLOSE: Record<string, string> = {
  "(": ")",
  "[": "]",
  "{": "}",
  '"': '"',
  "'": "'",
};

const CLOSE_CHARS = new Set([")", "]", "}", '"', "'"]);

export interface KeyEditResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

function getLineBounds(code: string, start: number, end: number) {
  const lineStart = code.lastIndexOf("\n", start - 1) + 1;
  const lineEndRaw = code.indexOf("\n", end);
  const lineEnd = lineEndRaw === -1 ? code.length : lineEndRaw;
  return { lineStart, lineEnd };
}

export function computeEditorKeyEdit(
  e: { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
  code: string,
  start: number,
  end: number,
  langKey: string
): KeyEditResult | null {
  const mod = e.ctrlKey || e.metaKey;

  // VS Code: Ctrl+L -> Select current line
  if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "l") {
    const { lineStart, lineEnd } = getLineBounds(code, start, end);
    const nextEnd = lineEnd < code.length ? lineEnd + 1 : lineEnd;
    return { value: code, selectionStart: lineStart, selectionEnd: nextEnd };
  }

  // VS Code: Ctrl+Shift+K -> Delete current line(s)
  if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
    const { lineStart, lineEnd } = getLineBounds(code, start, end);
    let nextCode: string;
    let nextCursor = lineStart;
    if (lineEnd < code.length) {
      nextCode = code.slice(0, lineStart) + code.slice(lineEnd + 1);
    } else if (lineStart > 0) {
      nextCode = code.slice(0, lineStart - 1);
      nextCursor = lineStart - 1;
    } else {
      nextCode = "";
      nextCursor = 0;
    }
    return { value: nextCode, selectionStart: nextCursor, selectionEnd: nextCursor };
  }

  // VS Code: Alt+Shift+ArrowUp / ArrowDown -> Duplicate line(s)
  if (e.altKey && e.shiftKey && !mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    const { lineStart, lineEnd } = getLineBounds(code, start, end);
    const block = code.slice(lineStart, lineEnd);
    const nextCode = code.slice(0, lineEnd) + "\n" + block + code.slice(lineEnd);
    if (e.key === "ArrowUp") {
      return { value: nextCode, selectionStart: start, selectionEnd: end };
    }
    const offset = block.length + 1;
    return { value: nextCode, selectionStart: start + offset, selectionEnd: end + offset };
  }

  // VS Code: Alt+ArrowUp / ArrowDown -> Move line(s) up or down
  if (e.altKey && !e.shiftKey && !mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    const { lineStart, lineEnd } = getLineBounds(code, start, end);
    const block = code.slice(lineStart, lineEnd);
    if (e.key === "ArrowUp") {
      if (lineStart === 0) return null;
      const prevStart = code.lastIndexOf("\n", lineStart - 2) + 1;
      const prevLine = code.slice(prevStart, lineStart - 1);
      const nextCode = code.slice(0, prevStart) + block + "\n" + prevLine + code.slice(lineEnd);
      const delta = -(prevLine.length + 1);
      return { value: nextCode, selectionStart: start + delta, selectionEnd: end + delta };
    } else {
      if (lineEnd >= code.length) return null;
      const nextEndRaw = code.indexOf("\n", lineEnd + 1);
      const nextEnd = nextEndRaw === -1 ? code.length : nextEndRaw;
      const nextLine = code.slice(lineEnd + 1, nextEnd);
      const nextCode = code.slice(0, lineStart) + nextLine + "\n" + block + code.slice(nextEnd);
      const delta = nextLine.length + 1;
      return { value: nextCode, selectionStart: start + delta, selectionEnd: end + delta };
    }
  }

  if (mod || e.altKey) return null;

  const cfg = getEditorIndentConfig(langKey);
  const isCStyleClassLang = /^(cpp\d*|c\d*)$/i.test(langKey.trim());
  const isTypeDeclLine = (lineText: string) =>
    /^\s*(?:template\s*<[^>]*>\s*)?(?:class|struct|union|enum(?:\s+class)?)\b/.test(lineText);

  // 1. Tab / Shift+Tab (single line or multi-line block indent/outdent)
  if (e.key === "Tab") {
    const hasSelection = start !== end;
    const selectedText = code.slice(start, end);

    if (hasSelection && selectedText.includes("\n")) {
      const { lineStart, lineEnd: blockEnd } = getLineBounds(code, start, end);
      const block = code.slice(lineStart, blockEnd);
      const lines = block.split("\n");

      let firstDelta = 0;
      let totalDelta = 0;

      const updatedLines = lines.map((line, idx) => {
        if (e.shiftKey) {
          let removed = 0;
          if (line.startsWith("\t")) removed = 1;
          else {
            while (removed < cfg.size && line[removed] === " ") removed += 1;
          }
          if (idx === 0) firstDelta = -removed;
          totalDelta -= removed;
          return line.slice(removed);
        } else {
          if (idx === 0) firstDelta = cfg.unit.length;
          totalDelta += cfg.unit.length;
          return cfg.unit + line;
        }
      });

      const nextCode = code.slice(0, lineStart) + updatedLines.join("\n") + code.slice(blockEnd);
      return {
        value: nextCode,
        selectionStart: Math.max(lineStart, start + firstDelta),
        selectionEnd: Math.max(lineStart, end + totalDelta),
      };
    }

    if (e.shiftKey) {
      const lineStart = code.lastIndexOf("\n", start - 1) + 1;
      const line = code.slice(lineStart);
      let removed = 0;
      if (line.startsWith("\t")) removed = 1;
      else {
        while (removed < cfg.size && line[removed] === " ") removed += 1;
      }
      if (removed === 0) return { value: code, selectionStart: start, selectionEnd: end };
      return {
        value: code.slice(0, lineStart) + code.slice(lineStart + removed),
        selectionStart: Math.max(lineStart, start - removed),
        selectionEnd: Math.max(lineStart, end - removed),
      };
    }

    return {
      value: code.slice(0, start) + cfg.unit + code.slice(end),
      selectionStart: start + cfg.unit.length,
      selectionEnd: start + cfg.unit.length,
    };
  }

  // 2. Smart Enter auto-indent
  if (e.key === "Enter") {
    const lineStart = code.lastIndexOf("\n", start - 1) + 1;
    const beforeCursorOnLine = code.slice(lineStart, start);
    const baseIndent = (beforeCursorOnLine.match(/^[ \t]*/) || [""])[0];
    const trimmedBefore = beforeCursorOnLine.trimEnd();
    const charBefore = code[start - 1] || "";
    const charAfter = code[end] || "";

    // Split between matching brackets: {|} or (|) or [|]
    if (
      (charBefore === "{" && charAfter === "}") ||
      (charBefore === "(" && charAfter === ")") ||
      (charBefore === "[" && charAfter === "]")
    ) {
      const needsSemi =
        isCStyleClassLang &&
        charBefore === "{" &&
        isTypeDeclLine(beforeCursorOnLine) &&
        code[end + 1] !== ";";
      const inner = `\n${baseIndent}${cfg.unit}\n${baseIndent}${needsSemi ? "};" : ""}`;
      const replaceEnd = needsSemi ? end + 1 : end;
      const cursorPos = start + 1 + baseIndent.length + cfg.unit.length;
      return {
        value: code.slice(0, start) + inner + code.slice(replaceEnd),
        selectionStart: cursorPos,
        selectionEnd: cursorPos,
      };
    }

    let shouldIncrease = false;
    if (cfg.isPythonLike) {
      shouldIncrease = trimmedBefore.endsWith(":");
    } else if (cfg.isRubyLike) {
      shouldIncrease =
        /^\s*(def|if|unless|while|until|for|class|module|begin|case)\b/.test(trimmedBefore) ||
        /\bdo(\s*\|[^|]*\|)?\s*$/.test(trimmedBefore);
    } else {
      shouldIncrease =
        trimmedBefore.endsWith("{") ||
        trimmedBefore.endsWith("(") ||
        trimmedBefore.endsWith("[") ||
        (trimmedBefore.endsWith(":") && /^\s*(case\b|default\b|public:|private:|protected:)/.test(trimmedBefore));
    }

    const nextIndent = shouldIncrease ? baseIndent + cfg.unit : baseIndent;
    const insertion = `\n${nextIndent}`;
    const cursorPos = start + insertion.length;
    return {
      value: code.slice(0, start) + insertion + code.slice(end),
      selectionStart: cursorPos,
      selectionEnd: cursorPos,
    };
  }

  // 3. Auto-close pairs & wrap selection
  if (OPEN_TO_CLOSE[e.key]) {
    const closeChar = OPEN_TO_CLOSE[e.key];
    if ((e.key === '"' || e.key === "'") && start === end && code[start] === e.key) {
      return { value: code, selectionStart: start + 1, selectionEnd: start + 1 };
    }
    const lineStart = code.lastIndexOf("\n", start - 1) + 1;
    const beforeCursorOnLine = code.slice(lineStart, start);
    const needsSemi =
      isCStyleClassLang &&
      e.key === "{" &&
      start === end &&
      isTypeDeclLine(beforeCursorOnLine) &&
      code[end] !== ";";
    const selected = code.slice(start, end);
    return {
      value: code.slice(0, start) + e.key + selected + closeChar + (needsSemi ? ";" : "") + code.slice(end),
      selectionStart: start + 1,
      selectionEnd: start + 1 + selected.length,
    };
  }

  // 4. Step over closing bracket if already present
  if (CLOSE_CHARS.has(e.key) && start === end && code[start] === e.key) {
    return {
      value: code,
      selectionStart: start + 1,
      selectionEnd: start + 1,
    };
  }

  // 5. Backspace deletes empty bracket/quote pair
  if (e.key === "Backspace" && start === end && start > 0) {
    const prev = code[start - 1];
    const next = code[start];
    if (OPEN_TO_CLOSE[prev] && OPEN_TO_CLOSE[prev] === next) {
      return {
        value: code.slice(0, start - 1) + code.slice(start + 1),
        selectionStart: start - 1,
        selectionEnd: start - 1,
      };
    }
  }

  return null;
}

export interface FoldRange {
  startLine: number; // 1-based
  endLine: number;   // 1-based
}

export function computeFoldRanges(code: string, langKey: string): Map<number, number> {
  const cfg = getEditorIndentConfig(langKey);
  const lines = code.split("\n");
  const folds = new Map<number, number>(); // startLine (1-based) -> endLine (1-based)

  if (cfg.isPythonLike || cfg.isRubyLike) {
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trimEnd();
      if (!trimmed) continue;
      const isHeader = cfg.isPythonLike
        ? trimmed.endsWith(":")
        : /^\s*(def|if|unless|while|until|for|class|module|begin|case)\b/.test(trimmed);
      if (!isHeader) continue;

      const baseIndent = (lines[i].match(/^[ \t]*/) || [""])[0].length;
      let endIdx = i;
      for (let j = i + 1; j < lines.length; j++) {
        if (!lines[j].trim()) continue;
        const ind = (lines[j].match(/^[ \t]*/) || [""])[0].length;
        if (ind <= baseIndent) break;
        endIdx = j;
      }
      if (endIdx > i) {
        folds.set(i + 1, endIdx + 1);
      }
    }
    return folds;
  }

  // Brace-based folding
  const stack: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cleaned = lines[i]
      .replace(/\/\/.*$/, "")
      .replace(/"(?:\\.|[^"\\])*"/g, "")
      .replace(/'(?:\\.|[^'\\])*'/g, "");
    for (const ch of cleaned) {
      if (ch === "{") {
        stack.push(i + 1);
      } else if (ch === "}" && stack.length > 0) {
        const startLine = stack.pop()!;
        const endLine = i + 1;
        if (endLine > startLine && !folds.has(startLine)) {
          folds.set(startLine, endLine);
        }
      }
    }
  }
  return folds;
}

export function formatCodeByLanguage(code: string, langKey: string): string {
  const cfg = getEditorIndentConfig(langKey);
  const rawLines = code.replace(/\r\n/g, "\n").split("\n");

  if (cfg.isPythonLike || cfg.isRubyLike) {
    const cleaned = rawLines.map((line) => {
      const trimmedRight = line.replace(/[ \t]+$/g, "");
      if (!trimmedRight) return "";
      const leading = (trimmedRight.match(/^[ \t]*/) || [""])[0].replace(/\t/g, cfg.unit);
      return leading + trimmedRight.trimStart();
    });
    return cleaned.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "") + "\n";
  }

  // Brace-based auto-indentation (C, C++, Java, JS, TS, Rust, Go, C#, Kotlin, PHP, Swift, Dart)
  let depth = 0;
  let inBlockComment = false;
  const formatted: string[] = [];

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      formatted.push("");
      continue;
    }

    if (inBlockComment) {
      formatted.push(cfg.unit.repeat(depth) + " " + trimmed);
      if (trimmed.includes("*/")) inBlockComment = false;
      continue;
    }

    if (trimmed.startsWith("/*") && !trimmed.includes("*/")) {
      formatted.push(cfg.unit.repeat(depth) + trimmed);
      inBlockComment = true;
      continue;
    }

    // Strip strings, char literals, line comments, and inline block comments for brace counting
    const stripped = trimmed
      .replace(/\/\*.*?\*\//g, "")
      .replace(/\/\/.*$/, "")
      .replace(/"(?:\\.|[^"\\])*"/g, "")
      .replace(/'(?:\\.|[^'\\])*'/g, "")
      .replace(/`(?:\\.|[^`\\])*`/g, "");

    const leadingCloseMatch = stripped.match(/^\}+/);
    const leadingCloses = leadingCloseMatch ? leadingCloseMatch[0].length : 0;
    const lineDepth = Math.max(0, depth - leadingCloses);

    formatted.push(cfg.unit.repeat(lineDepth) + trimmed);

    const afterLeading = stripped.slice(leadingCloses);
    const opensAfter = (afterLeading.match(/\{/g) || []).length;
    const closesAfter = (afterLeading.match(/\}/g) || []).length;
    depth = Math.max(0, lineDepth + opensAfter - closesAfter);
  }

  return formatted.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "") + "\n";
}

import React, { useMemo, useRef, useState } from "react";
import {
  computeEditorKeyEdit,
  computeFoldRanges,
  formatCodeByLanguage,
  getEditorIndentConfig,
} from "../lib/editor-indent";

interface CodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  languageKey: string;
  onRunTests?: () => void;
  onSubmit?: () => void;
  onCursorChange?: (pos: { line: number; col: number; selected: number }) => void;
  fontSize?: number;
  wordWrap?: boolean;
  onToggleWordWrap?: () => void;
  placeholder?: string;
}

interface CompletionItem {
  label: string;
  insertText: string;
  detail: string;
}

const HASH_COMMENT_LANGS = new Set(["python", "python3", "pypy3", "ruby", "php"]);

const KEYWORDS = new Set([
  "def", "class", "return", "if", "else", "elif", "for", "while", "break", "continue", "pass",
  "import", "from", "as", "with", "try", "except", "finally", "raise", "yield", "lambda",
  "and", "or", "not", "in", "is", "None", "True", "False", "async", "await",
  "int", "long", "double", "float", "char", "bool", "void", "auto", "const", "static",
  "struct", "enum", "typedef", "using", "namespace", "template", "typename", "public",
  "private", "protected", "virtual", "override", "new", "delete", "sizeof", "switch",
  "case", "default", "do", "goto", "true", "false", "nullptr", "null", "undefined",
  "let", "var", "function", "export", "extends", "implements", "interface", "type",
  "fn", "pub", "mut", "impl", "trait", "match", "mod", "use", "crate", "where", "loop",
  "func", "package", "defer", "go", "chan", "select", "range", "val", "fun", "object",
  "unless", "begin", "end", "then", "elsif",
]);

const BUILTINS = new Set([
  "std", "vector", "string", "map", "set", "unordered_map", "unordered_set", "pair",
  "queue", "priority_queue", "stack", "deque", "sort", "max", "min", "abs", "swap",
  "cin", "cout", "endl", "printf", "scanf", "sys", "len", "print", "input", "enumerate",
  "zip", "sorted", "reversed", "list", "dict", "tuple", "Math", "Array", "Object",
  "Set", "Map", "Promise", "console", "fs", "Vec", "String", "Option", "Result",
  "Some", "None", "Ok", "Err", "HashMap", "HashSet", "fmt", "System", "Arrays",
  "Collections", "List", "ArrayList", "Scanner", "BufferedReader", "InputStreamReader",
]);

function getSnippetsForLanguage(langKey: string): CompletionItem[] {
  const k = langKey.toLowerCase();
  if (HASH_COMMENT_LANGS.has(k) && k.startsWith("py")) {
    return [
      { label: "fori", insertText: "for i in range(n):\n    ", detail: "loop 0..n-1" },
      { label: "fastio", insertText: "input = sys.stdin.readline", detail: "fast stdin" },
      { label: "def", insertText: "def solve():\n    ", detail: "function" },
      { label: "dfs", insertText: "def dfs(u, p=-1):\n    for v in adj[u]:\n        if v != p:\n            dfs(v, u)", detail: "tree/graph DFS" },
      { label: "bfs", insertText: "from collections import deque\nq = deque([start])\nvis = {start}\nwhile q:\n    u = q.popleft()", detail: "BFS template" },
    ];
  }
  if (k.startsWith("cpp") || k === "c" || k === "c11") {
    return [
      { label: "fori", insertText: "for (int i = 0; i < n; ++i) {\n    \n}", detail: "loop 0..n-1" },
      { label: "all", insertText: "v.begin(), v.end()", detail: "iterator range" },
      { label: "sort", insertText: "sort(v.begin(), v.end());", detail: "std::sort" },
      { label: "fastio", insertText: "ios::sync_with_stdio(false);\ncin.tie(nullptr);", detail: "fast I/O" },
      { label: "ll", insertText: "long long ", detail: "64-bit integer" },
    ];
  }
  return [
    { label: "fori", insertText: "for (let i = 0; i < n; i++) {\n  \n}", detail: "loop 0..n-1" },
    { label: "function", insertText: "function solve() {\n  \n}", detail: "function" },
  ];
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function findMatchingBracket(code: string, cursorPos: number): Set<number> {
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const reverse: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

  const checkIdx = (idx: number): Set<number> | null => {
    const ch = code[idx];
    if (!ch) return null;
    if (pairs[ch]) {
      const target = pairs[ch];
      let depth = 0;
      for (let i = idx; i < code.length; i++) {
        if (code[i] === ch) depth++;
        else if (code[i] === target) {
          depth--;
          if (depth === 0) return new Set([idx, i]);
        }
      }
    } else if (reverse[ch]) {
      const target = reverse[ch];
      let depth = 0;
      for (let i = idx; i >= 0; i--) {
        if (code[i] === ch) depth++;
        else if (code[i] === target) {
          depth--;
          if (depth === 0) return new Set([idx, i]);
        }
      }
    }
    return null;
  };

  return checkIdx(cursorPos) || checkIdx(cursorPos - 1) || new Set<number>();
}

function getWordAtCursor(code: string, pos: number): string {
  if (!code) return "";
  let l = pos;
  let r = pos;
  while (l > 0 && /[A-Za-z0-9_]/.test(code[l - 1])) l--;
  while (r < code.length && /[A-Za-z0-9_]/.test(code[r])) r++;
  const word = code.slice(l, r);
  if (!word || /^[0-9]/.test(word) || word.length < 2 || KEYWORDS.has(word)) return "";
  return word;
}

function highlightCodeLines(
  lines: string[],
  useHashComment: boolean,
  matchedBrackets: Set<number>,
  findQuery: string,
  activeWord: string
): string[] {
  let inBlockComment = false;
  let globalOffset = 0;
  const qLower = findQuery.trim().toLowerCase();

  return lines.map((line) => {
    const lineStartOffset = globalOffset;
    globalOffset += line.length + 1;

    if (!line) return " ";

    const tokens: string[] = [];
    let i = 0;

    while (i < line.length) {
      const absIdx = lineStartOffset + i;

      if (inBlockComment) {
        const endIdx = useHashComment ? line.indexOf('"""', i) : line.indexOf("*/", i);
        if (endIdx === -1) {
          tokens.push(`<span class="text-slate-500 italic">${escapeHtml(line.slice(i))}</span>`);
          i = line.length;
          continue;
        }
        const closeLen = useHashComment ? 3 : 2;
        tokens.push(`<span class="text-slate-500 italic">${escapeHtml(line.slice(i, endIdx + closeLen))}</span>`);
        inBlockComment = false;
        i = endIdx + closeLen;
        continue;
      }

      if (!useHashComment && line[i] === "/" && line[i + 1] === "*") {
        inBlockComment = true;
        const endIdx = line.indexOf("*/", i + 2);
        if (endIdx === -1) {
          tokens.push(`<span class="text-slate-500 italic">${escapeHtml(line.slice(i))}</span>`);
          i = line.length;
        } else {
          tokens.push(`<span class="text-slate-500 italic">${escapeHtml(line.slice(i, endIdx + 2))}</span>`);
          inBlockComment = false;
          i = endIdx + 2;
        }
        continue;
      }

      if (useHashComment && line.slice(i, i + 3) === '"""') {
        inBlockComment = true;
        const endIdx = line.indexOf('"""', i + 3);
        if (endIdx === -1) {
          tokens.push(`<span class="text-slate-500 italic">${escapeHtml(line.slice(i))}</span>`);
          i = line.length;
        } else {
          tokens.push(`<span class="text-slate-500 italic">${escapeHtml(line.slice(i, endIdx + 3))}</span>`);
          inBlockComment = false;
          i = endIdx + 3;
        }
        continue;
      }

      if (qLower && line.slice(i, i + qLower.length).toLowerCase() === qLower) {
        tokens.push(`<mark class="rounded-sm bg-amber-400/35 text-inherit">${escapeHtml(line.slice(i, i + qLower.length))}</mark>`);
        i += qLower.length;
        continue;
      }

      const ch = line[i];

      if ((useHashComment && ch === "#") || (!useHashComment && ch === "/" && line[i + 1] === "/")) {
        tokens.push(`<span class="text-slate-500 italic">${escapeHtml(line.slice(i))}</span>`);
        i = line.length;
        continue;
      }

      if (!useHashComment && ch === "#" && line.slice(0, i).trim() === "") {
        tokens.push(`<span class="text-fuchsia-400">${escapeHtml(line.slice(i))}</span>`);
        i = line.length;
        continue;
      }

      if (ch === '"' || ch === "'" || ch === "`") {
        const quote = ch;
        let j = i + 1;
        while (j < line.length) {
          if (line[j] === "\\") {
            j += 2;
            continue;
          }
          if (line[j] === quote) {
            j += 1;
            break;
          }
          j += 1;
        }
        tokens.push(`<span class="text-emerald-400">${escapeHtml(line.slice(i, j))}</span>`);
        i = j;
        continue;
      }

      if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z0-9_]/.test(line[i - 1]))) {
        let j = i;
        while (j < line.length && /[0-9a-fA-FxXbBoO._]/.test(line[j])) j += 1;
        tokens.push(`<span class="text-amber-400">${escapeHtml(line.slice(i, j))}</span>`);
        i = j;
        continue;
      }

      if (/[A-Za-z_]/.test(ch)) {
        let j = i;
        while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) j += 1;
        const word = line.slice(i, j);
        const nextNonSpace = line.slice(j).match(/^\s*\(/);
        if (KEYWORDS.has(word)) {
          tokens.push(`<span class="text-violet-400 font-medium">${escapeHtml(word)}</span>`);
        } else if (BUILTINS.has(word)) {
          tokens.push(`<span class="text-teal-300">${escapeHtml(word)}</span>`);
        } else if (activeWord && word === activeWord) {
          tokens.push(`<span class="rounded-sm bg-primary/25 text-text-main">${escapeHtml(word)}</span>`);
        } else if (nextNonSpace) {
          tokens.push(`<span class="text-sky-400">${escapeHtml(word)}</span>`);
        } else {
          tokens.push(escapeHtml(word));
        }
        i = j;
        continue;
      }

      if (matchedBrackets.has(absIdx)) {
        tokens.push(`<span class="rounded bg-primary/30 font-bold text-accent">${escapeHtml(ch)}</span>`);
        i += 1;
        continue;
      }

      tokens.push(escapeHtml(ch));
      i += 1;
    }

    return tokens.join("");
  });
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  value,
  onChange,
  languageKey,
  onRunTests,
  onSubmit,
  onCursorChange,
  fontSize = 13,
  wordWrap = false,
  onToggleWordWrap,
  placeholder = "Write your solution here...",
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const gotoInputRef = useRef<HTMLInputElement>(null);

  const [activeLine, setActiveLine] = useState(1);
  const [cursorOffset, setCursorOffset] = useState(0);
  const [findOpen, setFindOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [findMatchIdx, setFindMatchIdx] = useState(0);
  const [gotoOpen, setGotoOpen] = useState(false);
  const [gotoLine, setGotoLine] = useState("");
  const [acItems, setAcItems] = useState<CompletionItem[]>([]);
  const [acIdx, setAcIdx] = useState(0);
  const [acWordStart, setAcWordStart] = useState(0);
  const [foldedStarts, setFoldedStarts] = useState<Set<number>>(new Set());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const paletteInputRef = useRef<HTMLInputElement>(null);

  // Undo / Redo history stack so programmatic edits (Format, Tab, Comment, Move Line) undo cleanly
  const historyRef = useRef<string[]>([value]);
  const historyIdxRef = useRef<number>(0);

  const commitValue = (nextVal: string) => {
    if (nextVal === value) return;
    const sliced = historyRef.current.slice(0, historyIdxRef.current + 1);
    sliced.push(nextVal);
    if (sliced.length > 100) sliced.shift();
    historyRef.current = sliced;
    historyIdxRef.current = sliced.length - 1;
    onChange(nextVal);
  };

  const handleUndo = () => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    onChange(historyRef.current[historyIdxRef.current]);
  };

  const handleRedo = () => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    onChange(historyRef.current[historyIdxRef.current]);
  };

  const indentConfig = useMemo(() => getEditorIndentConfig(languageKey), [languageKey]);
  const useHashComment = HASH_COMMENT_LANGS.has(languageKey.toLowerCase());
  const lines = useMemo(() => value.split("\n"), [value]);
  const foldRanges = useMemo(() => computeFoldRanges(value, languageKey), [value, languageKey]);

  const visibleLineIndices = useMemo(() => {
    const indices: number[] = [];
    let skipUntil = 0;
    for (let i = 0; i < lines.length; i++) {
      const ln = i + 1;
      if (ln <= skipUntil) continue;
      indices.push(i);
      if (foldedStarts.has(ln)) {
        const endLn = foldRanges.get(ln);
        if (endLn && endLn > ln) {
          skipUntil = endLn;
        }
      }
    }
    return indices;
  }, [lines.length, foldedStarts, foldRanges]);

  const displayLines = useMemo(
    () => visibleLineIndices.map((idx) => lines[idx]),
    [visibleLineIndices, lines]
  );
  const displayValue = useMemo(() => displayLines.join("\n"), [displayLines]);

  const matchedBrackets = useMemo(
    () => findMatchingBracket(displayValue, cursorOffset),
    [displayValue, cursorOffset]
  );
  const activeWord = useMemo(() => getWordAtCursor(displayValue, cursorOffset), [displayValue, cursorOffset]);

  const highlightedLines = useMemo(
    () => highlightCodeLines(displayLines, useHashComment, matchedBrackets, findOpen ? findQuery : "", activeWord),
    [displayLines, useHashComment, matchedBrackets, findOpen, findQuery, activeWord]
  );

  const toggleFold = (startLine: number) => {
    setFoldedStarts((prev) => {
      const next = new Set(prev);
      if (next.has(startLine)) next.delete(startLine);
      else next.add(startLine);
      return next;
    });
  };

  const displayOffsetToFullOffset = (dispOffset: number): number => {
    if (foldedStarts.size === 0) return dispOffset;
    let remaining = Math.max(0, dispOffset);
    let dispLineIdx = 0;
    while (dispLineIdx < displayLines.length - 1 && remaining > displayLines[dispLineIdx].length) {
      remaining -= displayLines[dispLineIdx].length + 1;
      dispLineIdx += 1;
    }
    const origLineIdx = visibleLineIndices[dispLineIdx] ?? lines.length - 1;
    let fullOffset = 0;
    for (let k = 0; k < origLineIdx; k++) {
      fullOffset += lines[k].length + 1;
    }
    return fullOffset + Math.min(remaining, (lines[origLineIdx] ?? "").length);
  };

  const handleDisplayChange = (nextDisplay: string) => {
    if (foldedStarts.size === 0) {
      commitValue(nextDisplay);
      return;
    }
    const nextDisplayLines = nextDisplay.split("\n");
    if (nextDisplayLines.length === visibleLineIndices.length) {
      const nextFull = [...lines];
      for (let i = 0; i < visibleLineIndices.length; i++) {
        nextFull[visibleLineIndices[i]] = nextDisplayLines[i];
      }
      commitValue(nextFull.join("\n"));
      return;
    }

    // Preserve all hidden folded lines when line count changes while folded
    let prefixLen = 0;
    const minLen = Math.min(displayLines.length, nextDisplayLines.length);
    while (prefixLen < minLen && displayLines[prefixLen] === nextDisplayLines[prefixLen]) {
      prefixLen += 1;
    }
    let suffixLen = 0;
    while (
      suffixLen < minLen - prefixLen &&
      displayLines[displayLines.length - 1 - suffixLen] ===
        nextDisplayLines[nextDisplayLines.length - 1 - suffixLen]
    ) {
      suffixLen += 1;
    }

    const newEndDisp = nextDisplayLines.length - suffixLen;
    const replacementLines = nextDisplayLines.slice(prefixLen, newEndDisp);

    const origStart =
      prefixLen < visibleLineIndices.length ? visibleLineIndices[prefixLen] : lines.length;
    const origEnd =
      suffixLen > 0 ? visibleLineIndices[visibleLineIndices.length - suffixLen] : lines.length;

    // Collect any hidden lines that belonged to folds inside the modified visible span
    const preservedHidden: string[] = [];
    const visibleSet = new Set(visibleLineIndices);
    for (let idx = origStart; idx < origEnd; idx++) {
      if (!visibleSet.has(idx)) {
        preservedHidden.push(lines[idx]);
      }
    }

    const nextFull = [
      ...lines.slice(0, origStart),
      ...replacementLines,
      ...preservedHidden,
      ...lines.slice(origEnd),
    ];
    setFoldedStarts(new Set());
    commitValue(nextFull.join("\n"));
  };

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [];
    const indices: number[] = [];
    const lower = value.toLowerCase();
    let idx = lower.indexOf(q);
    while (idx !== -1) {
      indices.push(idx);
      idx = lower.indexOf(q, idx + Math.max(1, q.length));
    }
    return indices;
  }, [value, findQuery]);

  const jumpToMatch = (idx: number) => {
    if (!findMatches.length || !textareaRef.current) return;
    if (foldedStarts.size > 0) setFoldedStarts(new Set());
    const safeIdx = ((idx % findMatches.length) + findMatches.length) % findMatches.length;
    setFindMatchIdx(safeIdx);
    const pos = findMatches[safeIdx];
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(pos, pos + findQuery.trim().length);
      }
    });
  };

  const handleReplaceCurrent = () => {
    if (!findMatches.length || !findQuery) return;
    const safeIdx = Math.min(findMatchIdx, findMatches.length - 1);
    const pos = findMatches[safeIdx];
    const nextVal = value.slice(0, pos) + replaceText + value.slice(pos + findQuery.length);
    commitValue(nextVal);
  };

  const handleReplaceAll = () => {
    if (!findQuery) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const nextVal = value.replace(new RegExp(escaped, "gi"), replaceText);
    commitValue(nextVal);
  };

  const handleJumpToLine = (lineNum: number) => {
    if (foldedStarts.size > 0) setFoldedStarts(new Set());
    const clamped = Math.max(1, Math.min(lines.length, lineNum));
    let offset = 0;
    for (let i = 0; i < clamped - 1; i++) {
      offset += lines[i].length + 1;
    }
    setGotoOpen(false);
    setGotoLine("");
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(offset, offset);
        textareaRef.current.scrollTop = Math.max(0, (clamped - 4) * 24);
        syncCursor(textareaRef.current);
      }
    });
  };

  const allSuggestions = useMemo(() => {
    const snippets = getSnippetsForLanguage(languageKey);
    const kwItems: CompletionItem[] = Array.from(KEYWORDS).map((k) => ({
      label: k,
      insertText: k,
      detail: "keyword",
    }));
    const biItems: CompletionItem[] = Array.from(BUILTINS).map((b) => ({
      label: b,
      insertText: b,
      detail: "builtin",
    }));
    return [...snippets, ...biItems, ...kwItems];
  }, [languageKey]);

  const updateAutocomplete = (code: string, pos: number, force = false) => {
    const before = code.slice(0, pos);
    const m = before.match(/([A-Za-z_][A-Za-z0-9_]*)$/);
    const prefix = m?.[1] || "";
    if (!force && prefix.length < 2) {
      setAcItems([]);
      return;
    }
    const lowerPrefix = prefix.toLowerCase();
    const matches = allSuggestions
      .filter((item) => item.label.toLowerCase().startsWith(lowerPrefix) && item.label !== prefix)
      .slice(0, 8);
    setAcWordStart(pos - prefix.length);
    setAcIdx(0);
    setAcItems(matches);
  };

  const applyCompletion = (item: CompletionItem) => {
    if (!textareaRef.current) return;
    const fullStart = displayOffsetToFullOffset(acWordStart);
    const fullPos = displayOffsetToFullOffset(textareaRef.current.selectionStart);
    if (foldedStarts.size > 0) setFoldedStarts(new Set());
    const nextVal = value.slice(0, fullStart) + item.insertText + value.slice(fullPos);
    const nextPos = fullStart + item.insertText.length;
    commitValue(nextVal);
    setAcItems([]);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.selectionStart = textareaRef.current.selectionEnd = nextPos;
        syncCursor(textareaRef.current);
      }
    });
  };

  const syncCursor = (el: HTMLTextAreaElement) => {
    const pos = el.selectionStart || 0;
    const end = el.selectionEnd || pos;
    const before = el.value.slice(0, pos);
    const line = before.split("\n").length;
    const lastNl = before.lastIndexOf("\n");
    const col = pos - lastNl;
    setActiveLine(line);
    setCursorOffset(pos);
    onCursorChange?.({ line, col, selected: Math.abs(end - pos) });
  };

  const toggleComment = (el: HTMLTextAreaElement) => {
    const start = displayOffsetToFullOffset(el.selectionStart);
    const end = displayOffsetToFullOffset(el.selectionEnd);
    if (foldedStarts.size > 0) setFoldedStarts(new Set());
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const lineEndIdx = value.indexOf("\n", end);
    const blockEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
    const block = value.slice(lineStart, blockEnd);
    const blockLines = block.split("\n");
    const prefix = useHashComment ? "# " : "// ";
    const barePrefix = useHashComment ? "#" : "//";

    const allCommented = blockLines.every((l) => l.trim() === "" || l.trimStart().startsWith(barePrefix));
    let firstDelta = 0;
    let totalDelta = 0;

    const updated = blockLines.map((line, idx) => {
      if (line.trim() === "") return line;
      if (allCommented) {
        const leading = (line.match(/^[ \t]*/) || [""])[0];
        const rest = line.slice(leading.length);
        const stripLen = rest.startsWith(prefix) ? prefix.length : rest.startsWith(barePrefix) ? barePrefix.length : 0;
        if (idx === 0) firstDelta = -stripLen;
        totalDelta -= stripLen;
        return leading + rest.slice(stripLen);
      } else {
        if (idx === 0) firstDelta = prefix.length;
        totalDelta += prefix.length;
        return prefix + line;
      }
    });

    const nextValue = value.slice(0, lineStart) + updated.join("\n") + value.slice(blockEnd);
    commitValue(nextValue);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.selectionStart = Math.max(lineStart, start + firstDelta);
        textareaRef.current.selectionEnd = Math.max(lineStart, end + totalDelta);
        syncCursor(textareaRef.current);
      }
    });
  };

  const paletteCommands = useMemo(
    () => [
      {
        id: "format",
        label: "Format Document",
        shortcut: "Shift+Alt+F",
        run: () => commitValue(formatCodeByLanguage(value, languageKey)),
      },
      {
        id: "fold-all",
        label: "Fold All Code Blocks",
        shortcut: "",
        run: () => setFoldedStarts(new Set(foldRanges.keys())),
      },
      {
        id: "unfold-all",
        label: "Unfold All Code Blocks",
        shortcut: "",
        run: () => setFoldedStarts(new Set()),
      },
      {
        id: "find",
        label: "Find in Editor",
        shortcut: "Ctrl+F",
        run: () => {
          setFindOpen(true);
          setReplaceOpen(false);
          requestAnimationFrame(() => findInputRef.current?.focus());
        },
      },
      {
        id: "replace",
        label: "Find and Replace",
        shortcut: "Ctrl+H",
        run: () => {
          setFindOpen(true);
          setReplaceOpen(true);
          requestAnimationFrame(() => findInputRef.current?.focus());
        },
      },
      {
        id: "goto",
        label: "Go to Line...",
        shortcut: "Ctrl+G",
        run: () => {
          setGotoOpen(true);
          requestAnimationFrame(() => gotoInputRef.current?.focus());
        },
      },
      {
        id: "wrap",
        label: "Toggle Word Wrap",
        shortcut: "Alt+Z",
        run: () => onToggleWordWrap?.(),
      },
      {
        id: "sort-lines",
        label: "Sort Lines Ascending",
        shortcut: "",
        run: () => {
          const sorted = value.split("\n").sort((a, b) => a.localeCompare(b)).join("\n");
          commitValue(sorted);
        },
      },
      {
        id: "dedupe-lines",
        label: "Remove Duplicate Lines",
        shortcut: "",
        run: () => {
          const seen = new Set<string>();
          const out = value
            .split("\n")
            .filter((l) => {
              if (l.trim() === "") return true;
              if (seen.has(l)) return false;
              seen.add(l);
              return true;
            })
            .join("\n");
          commitValue(out);
        },
      },
      {
        id: "trim-ws",
        label: "Trim Trailing Whitespace",
        shortcut: "",
        run: () => commitValue(value.split("\n").map((l) => l.replace(/[ \t]+$/g, "")).join("\n")),
      },
      {
        id: "undo",
        label: "Undo",
        shortcut: "Ctrl+Z",
        run: handleUndo,
      },
      {
        id: "redo",
        label: "Redo",
        shortcut: "Ctrl+Y",
        run: handleRedo,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [value, languageKey, foldRanges]
  );

  const filteredPalette = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return paletteCommands;
    return paletteCommands.filter((c) => c.label.toLowerCase().includes(q));
  }, [paletteCommands, paletteQuery]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const mod = e.ctrlKey || e.metaKey;

    if (acItems.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setAcIdx((i) => (i + 1) % acItems.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setAcIdx((i) => (i - 1 + acItems.length) % acItems.length);
        return;
      }
      if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        applyCompletion(acItems[acIdx]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setAcItems([]);
        return;
      }
    }

    if ((mod && e.shiftKey && e.key.toLowerCase() === "p") || e.key === "F1") {
      e.preventDefault();
      setPaletteOpen(true);
      setPaletteQuery("");
      requestAnimationFrame(() => paletteInputRef.current?.focus());
      return;
    }

    if (mod && !e.shiftKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      handleUndo();
      return;
    }

    if ((mod && e.key.toLowerCase() === "y") || (mod && e.shiftKey && e.key.toLowerCase() === "z")) {
      e.preventDefault();
      handleRedo();
      return;
    }

    if (mod && !e.shiftKey && e.key.toLowerCase() === "j") {
      e.preventDefault();
      const pos = displayOffsetToFullOffset(el.selectionStart);
      if (foldedStarts.size > 0) setFoldedStarts(new Set());
      const nl = value.indexOf("\n", pos);
      if (nl !== -1) {
        const after = value.slice(nl + 1).replace(/^[ \t]+/, "");
        const nextVal = value.slice(0, nl) + " " + after;
        commitValue(nextVal);
      }
      return;
    }

    if (mod && e.key.toLowerCase() === "f") {
      e.preventDefault();
      setFindOpen(true);
      setReplaceOpen(false);
      requestAnimationFrame(() => findInputRef.current?.focus());
      return;
    }

    if (mod && e.key.toLowerCase() === "h") {
      e.preventDefault();
      setFindOpen(true);
      setReplaceOpen(true);
      requestAnimationFrame(() => findInputRef.current?.focus());
      return;
    }

    if (mod && e.key.toLowerCase() === "g") {
      e.preventDefault();
      setGotoOpen(true);
      requestAnimationFrame(() => gotoInputRef.current?.focus());
      return;
    }

    if (e.altKey && e.shiftKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      commitValue(formatCodeByLanguage(value, languageKey));
      return;
    }

    if (e.altKey && !e.shiftKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      onToggleWordWrap?.();
      return;
    }

    if (mod && e.code === "Space") {
      e.preventDefault();
      updateAutocomplete(displayValue, el.selectionStart, true);
      return;
    }

    if (mod && e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) onSubmit?.();
      else onRunTests?.();
      return;
    }

    if (mod && e.key === "/") {
      e.preventDefault();
      toggleComment(el);
      return;
    }

    const fullSelStart = displayOffsetToFullOffset(el.selectionStart);
    const fullSelEnd = displayOffsetToFullOffset(el.selectionEnd);
    const res = computeEditorKeyEdit(e, value, fullSelStart, fullSelEnd, languageKey);
    if (!res) return;
    e.preventDefault();
    if (foldedStarts.size > 0) setFoldedStarts(new Set());
    commitValue(res.value);
    setAcItems([]);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.selectionStart = res.selectionStart;
        textareaRef.current.selectionEnd = res.selectionEnd;
        syncCursor(textareaRef.current);
      }
    });
  };

  const handleScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const top = e.currentTarget.scrollTop;
    const left = e.currentTarget.scrollLeft;
    if (gutterRef.current) gutterRef.current.scrollTop = top;
    if (preRef.current) {
      preRef.current.scrollTop = top;
      preRef.current.scrollLeft = left;
    }
  };

  return (
    <div
      className="relative flex flex-1 overflow-hidden bg-canvas font-mono leading-6"
      style={{ fontSize: `${fontSize}px` }}
    >
      {/* Command Palette (Ctrl+Shift+P / F1) */}
      {paletteOpen && (
        <div className="absolute left-1/2 top-3 z-40 w-80 max-w-[92%] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface/95 p-1.5 text-xs shadow-2xl backdrop-blur-xl">
          <input
            ref={paletteInputRef}
            value={paletteQuery}
            onChange={(e) => setPaletteQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setPaletteOpen(false);
                textareaRef.current?.focus();
              } else if (e.key === "Enter" && filteredPalette[0]) {
                e.preventDefault();
                filteredPalette[0].run();
                setPaletteOpen(false);
              }
            }}
            placeholder="Type a command (e.g. Format, Fold, Sort)..."
            className="mb-1 h-8 w-full rounded-lg bg-canvas px-2.5 font-mono text-xs text-text-main outline-none"
          />
          <div className="max-h-56 overflow-y-auto">
            {filteredPalette.map((cmd) => (
              <button
                key={cmd.id}
                type="button"
                onClick={() => {
                  cmd.run();
                  setPaletteOpen(false);
                  textareaRef.current?.focus();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-text-main hover:bg-primary/20 hover:text-primary"
              >
                <span>{cmd.label}</span>
                {cmd.shortcut && <span className="font-mono text-[10px] text-text-muted">{cmd.shortcut}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Go to Line Modal */}
      {gotoOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(gotoLine.replace(/[^0-9]/g, ""));
            if (n > 0) handleJumpToLine(n);
          }}
          className="absolute left-1/2 top-2.5 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-border bg-surface/95 px-3 py-1.5 text-xs shadow-2xl backdrop-blur-xl"
        >
          <span className="font-mono text-[11px] text-text-muted">Go to line:</span>
          <input
            ref={gotoInputRef}
            value={gotoLine}
            onChange={(e) => setGotoLine(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setGotoOpen(false);
                textareaRef.current?.focus();
              }
            }}
            placeholder={`1-${lines.length}`}
            className="h-7 w-24 rounded-lg bg-canvas px-2 font-mono text-xs text-text-main outline-none"
          />
          <button type="submit" className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-white">
            Go
          </button>
        </form>
      )}

      {/* VS Code Find & Replace Bar */}
      {findOpen && (
        <div className="absolute right-3 top-2.5 z-30 space-y-1.5 rounded-xl border border-border bg-surface/95 p-2 text-xs shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setReplaceOpen((r) => !r)}
              className="rounded p-0.5 text-text-muted hover:text-text-main"
              title="Toggle Replace"
            >
              <span className="material-symbols-outlined text-[15px]">
                {replaceOpen ? "expand_more" : "chevron_right"}
              </span>
            </button>
            <input
              ref={findInputRef}
              value={findQuery}
              onChange={(e) => {
                setFindQuery(e.target.value);
                setFindMatchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  jumpToMatch(e.shiftKey ? findMatchIdx - 1 : findMatchIdx + 1);
                } else if (e.key === "Escape") {
                  setFindOpen(false);
                  textareaRef.current?.focus();
                }
              }}
              placeholder="Find..."
              className="h-7 w-36 rounded-lg bg-canvas px-2 font-mono text-xs text-text-main outline-none"
            />
            <span className="min-w-[40px] text-center font-mono text-[10px] text-text-muted tabular-nums">
              {findMatches.length ? `${findMatchIdx + 1}/${findMatches.length}` : "0/0"}
            </span>
            <button
              type="button"
              onClick={() => jumpToMatch(findMatchIdx - 1)}
              className="rounded p-0.5 text-text-muted hover:text-text-main"
              title="Previous match"
            >
              <span className="material-symbols-outlined text-[15px]">keyboard_arrow_up</span>
            </button>
            <button
              type="button"
              onClick={() => jumpToMatch(findMatchIdx + 1)}
              className="rounded p-0.5 text-text-muted hover:text-text-main"
              title="Next match"
            >
              <span className="material-symbols-outlined text-[15px]">keyboard_arrow_down</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFindOpen(false);
                textareaRef.current?.focus();
              }}
              className="rounded p-0.5 text-text-muted hover:text-text-main"
              title="Close Find"
            >
              <span className="material-symbols-outlined text-[15px]">close</span>
            </button>
          </div>

          {replaceOpen && (
            <div className="flex items-center gap-1.5 pl-5">
              <input
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder="Replace..."
                className="h-7 w-36 rounded-lg bg-canvas px-2 font-mono text-xs text-text-main outline-none"
              />
              <button
                type="button"
                onClick={handleReplaceCurrent}
                className="rounded-lg bg-surface-elevated px-2 py-1 text-[10px] font-semibold text-text-main hover:bg-primary/20 hover:text-primary"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={handleReplaceAll}
                className="rounded-lg bg-surface-elevated px-2 py-1 text-[10px] font-semibold text-text-main hover:bg-primary/20 hover:text-primary"
              >
                All
              </button>
            </div>
          )}
        </div>
      )}

      {/* Autocomplete Popup */}
      {acItems.length > 0 && (
        <div className="absolute bottom-3 right-3 z-30 w-64 overflow-hidden rounded-xl border border-border bg-surface/95 p-1 text-xs shadow-2xl backdrop-blur-xl">
          <div className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-text-muted">
            Suggestions (Tab / Enter)
          </div>
          {acItems.map((item, idx) => (
            <button
              key={item.label}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyCompletion(item);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-xs ${
                idx === acIdx ? "bg-primary/20 text-primary" : "text-text-main hover:bg-surface-elevated/60"
              }`}
            >
              <span className="truncate font-semibold">{item.label}</span>
              <span className="shrink-0 text-[10px] text-text-muted">{item.detail}</span>
            </button>
          ))}
        </div>
      )}

      {/* Line Numbers Gutter with Collapse / Fold Chevrons */}
      <div
        ref={gutterRef}
        className="select-none overflow-hidden bg-surface-elevated/35 py-4 pl-2 pr-2.5 text-right text-xs"
        style={{ minWidth: "60px" }}
      >
        {visibleLineIndices.map((origIdx, dispIdx) => {
          const ln = origIdx + 1;
          const isFoldable = foldRanges.has(ln);
          const isFolded = foldedStarts.has(ln);
          return (
            <div
              key={ln}
              className={`flex items-center justify-end gap-1 leading-6 tabular-nums ${
                dispIdx + 1 === activeLine ? "font-semibold text-primary" : "text-text-muted/55"
              }`}
            >
              {isFoldable ? (
                <button
                  type="button"
                  onClick={() => toggleFold(ln)}
                  className="inline-flex h-4 w-4 items-center justify-center rounded text-text-muted/70 hover:bg-surface-elevated hover:text-primary"
                  title={isFolded ? "Expand block" : "Collapse block"}
                >
                  <span className="material-symbols-outlined text-[13px]">
                    {isFolded ? "chevron_right" : "expand_more"}
                  </span>
                </button>
              ) : (
                <span className="inline-block w-4" />
              )}
              <span>{ln}</span>
            </div>
          );
        })}
      </div>

      {/* Layered Highlighted Code + Indent Guides + Transparent Input */}
      <div
        className="relative flex-1 overflow-hidden"
        style={{
          backgroundImage: wordWrap
            ? undefined
            : `repeating-linear-gradient(to right, rgba(148,163,184,0.08) 0 1px, transparent 1px ${indentConfig.size}ch)`,
          backgroundPosition: "16px 0",
        }}
      >
        <pre
          ref={preRef}
          aria-hidden="true"
          style={{ tabSize: indentConfig.size }}
          className={`pointer-events-none absolute inset-0 m-0 overflow-hidden p-4 font-mono leading-6 text-text-main ${
            wordWrap ? "whitespace-pre-wrap break-words" : "whitespace-pre"
          }`}
        >
          {highlightedLines.map((htmlLine, idx) => {
            const origLn = visibleLineIndices[idx] + 1;
            const isFolded = foldedStarts.has(origLn);
            const foldEnd = foldRanges.get(origLn);
            const hiddenCount = isFolded && foldEnd ? foldEnd - origLn : 0;
            return (
              <div
                key={origLn}
                className={idx + 1 === activeLine ? "-mx-4 bg-primary/[0.07] px-4" : undefined}
              >
                <span dangerouslySetInnerHTML={{ __html: htmlLine }} />
                {hiddenCount > 0 && (
                  <span className="ml-2 rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    ... {hiddenCount} lines
                  </span>
                )}
              </div>
            );
          })}
        </pre>

        <textarea
          ref={textareaRef}
          value={displayValue}
          onChange={(e) => {
            handleDisplayChange(e.target.value);
            syncCursor(e.currentTarget);
            updateAutocomplete(e.target.value, e.currentTarget.selectionStart || 0);
          }}
          onKeyDown={handleKeyDown}
          onClick={(e) => {
            syncCursor(e.currentTarget);
            setAcItems([]);
          }}
          onKeyUp={(e) => syncCursor(e.currentTarget)}
          onBlur={() => setTimeout(() => setAcItems([]), 150)}
          onScroll={handleScroll}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          wrap={wordWrap ? "soft" : "off"}
          style={{ tabSize: indentConfig.size, caretColor: "rgb(var(--accent-rgb))" }}
          className={`relative z-10 h-full w-full resize-none overflow-auto border-0 bg-transparent p-4 font-mono leading-6 text-transparent outline-none selection:bg-primary/30 focus:shadow-none ${
            wordWrap ? "whitespace-pre-wrap break-words" : "whitespace-pre"
          }`}
          placeholder={placeholder}
        />
      </div>
    </div>
  );
};

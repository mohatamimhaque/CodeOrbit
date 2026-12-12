from html import unescape
from html.parser import HTMLParser
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Any, Dict, List, Optional, Tuple
import httpx


_STATEMENT_CACHE: Dict[str, Dict[str, Any]] = {}
_CF_PROBLEMS_CACHE: Optional[Dict[Tuple[int, str], Dict[str, Any]]] = None

ALLOWED_TAGS = {
    "p", "pre", "code", "strong", "b", "em", "i", "u", "ul", "ol", "li",
    "h1", "h2", "h3", "h4", "h5", "h6", "br", "hr", "sup", "sub", "var",
    "span", "div", "table", "thead", "tbody", "tr", "th", "td", "blockquote", "a", "img",
}
VOID_TAGS = {"br", "hr", "img"}
SKIP_CONTENT_TAGS = {"script", "style", "iframe", "object", "embed", "svg"}


class _SafeHtmlSanitizer(HTMLParser):
    """Sanitizes external problem statement HTML to a safe allowlisted subset."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.out: List[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t in SKIP_CONTENT_TAGS:
            self._skip_depth += 1
            return
        if self._skip_depth > 0 or t not in ALLOWED_TAGS:
            return

        safe_attrs: List[str] = []
        for k, v in attrs:
            kl = k.lower()
            val = v or ""
            if kl.startswith("on"):
                continue
            if kl == "href" and t == "a":
                if val.startswith(("http://", "https://")):
                    safe_attrs.append(f'href="{val.replace(chr(34), "&quot;")}" target="_blank" rel="noreferrer"')
            elif kl == "src" and t == "img":
                if val.startswith(("http://", "https://")):
                    safe_attrs.append(f'src="{val.replace(chr(34), "&quot;")}" loading="lazy"')
            elif kl in ("alt", "colspan", "rowspan"):
                safe_attrs.append(f'{kl}="{val.replace(chr(34), "&quot;")}"')

        attr_str = (" " + " ".join(safe_attrs)) if safe_attrs else ""
        self.out.append(f"<{t}{attr_str}>")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in SKIP_CONTENT_TAGS:
            if self._skip_depth > 0:
                self._skip_depth -= 1
            return
        if self._skip_depth > 0 or t in VOID_TAGS or t not in ALLOWED_TAGS:
            return
        self.out.append(f"</{t}>")

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0:
            self.out.append(data)

    def handle_entityref(self, name: str) -> None:
        if self._skip_depth == 0:
            self.out.append(f"&{name};")

    def handle_charref(self, name: str) -> None:
        if self._skip_depth == 0:
            self.out.append(f"&#{name};")


def sanitize_html(raw_html: str) -> str:
    parser = _SafeHtmlSanitizer()
    parser.feed(raw_html or "")
    parser.close()
    return "".join(parser.out)


THEORY_ALLOWED_TAGS = ALLOWED_TAGS | {
    "figure", "figcaption", "section", "article", "small", "mark",
    "svg", "g", "path", "rect", "circle", "ellipse", "line",
    "polyline", "polygon", "text", "tspan", "defs", "marker",
    "lineargradient", "stop",
}
THEORY_VOID_TAGS = VOID_TAGS | {"path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "stop"}
THEORY_SKIP_TAGS = {"script", "style", "iframe", "object", "embed"}
THEORY_SVG_ATTRS = {
    "viewbox", "xmlns", "width", "height", "x", "y", "x1", "y1", "x2", "y2",
    "cx", "cy", "r", "rx", "ry", "d", "points", "fill", "fill-opacity",
    "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray",
    "stroke-linecap", "stroke-linejoin", "marker-end", "text-anchor",
    "font-size", "font-family", "font-weight", "transform", "offset",
    "stop-color", "role", "aria-label",
}


class _SafeTheoryHtmlSanitizer(HTMLParser):
    """Sanitizes DB-backed theoretical HTML & SVG while preserving single co-th-* classes."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.out: List[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t in THEORY_SKIP_TAGS:
            self._skip_depth += 1
            return
        if self._skip_depth > 0 or t not in THEORY_ALLOWED_TAGS:
            return

        safe_attrs: List[str] = []
        for k, v in attrs:
            kl = k.lower()
            val = v or ""
            if kl.startswith("on"):
                continue
            escaped = val.replace('"', "&quot;")
            if kl == "class":
                # Preserve only a single safe class identifier token
                first_cls = next((tok for tok in val.strip().split() if re.match(r"^[A-Za-z0-9_-]+$", tok)), "")
                if first_cls:
                    safe_attrs.append(f'class="{first_cls}"')
            elif kl == "href" and t == "a":
                if val.startswith(("http://", "https://")):
                    safe_attrs.append(f'href="{escaped}" target="_blank" rel="noreferrer"')
            elif kl == "src" and t == "img":
                if val.startswith(("http://", "https://", "data:image/png", "data:image/jpeg", "data:image/webp")):
                    safe_attrs.append(f'src="{escaped}" loading="lazy"')
            elif kl in ("alt", "colspan", "rowspan") or kl in THEORY_SVG_ATTRS:
                safe_attrs.append(f'{k}="{escaped}"')

        attr_str = (" " + " ".join(safe_attrs)) if safe_attrs else ""
        self.out.append(f"<{tag}{attr_str}>")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in THEORY_SKIP_TAGS:
            if self._skip_depth > 0:
                self._skip_depth -= 1
            return
        if self._skip_depth > 0 or t in THEORY_VOID_TAGS or t not in THEORY_ALLOWED_TAGS:
            return
        self.out.append(f"</{tag}>")

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0:
            self.out.append(data)

    def handle_entityref(self, name: str) -> None:
        if self._skip_depth == 0:
            self.out.append(f"&{name};")

    def handle_charref(self, name: str) -> None:
        if self._skip_depth == 0:
            self.out.append(f"&#{name};")


def sanitize_theory_html(raw_html: str) -> str:
    parser = _SafeTheoryHtmlSanitizer()
    parser.feed(raw_html or "")
    parser.close()
    return "".join(parser.out)


def sync_linked_daily_tasks(
    db: Any,
    user_id: str,
    column: str,
    ref_id: str,
    task_status: str,
) -> None:
    """Keeps daily checklist task progress synchronized when a linked resource or problem updates."""
    enrollments = db.select(
        "codeorbit_roadmap_enrollments",
        filters={"user_id": f"eq.{user_id}", "status": "eq.active"},
        limit=5,
    )
    if not enrollments:
        return
    tasks = db.select("codeorbit_daily_tasks", filters={column: f"eq.{ref_id}"})
    if not tasks:
        return

    from datetime import datetime, timezone

    now_iso = datetime.now(timezone.utc).isoformat()
    completed_at = now_iso if task_status == "completed" else None

    for enr in enrollments:
        for t in tasks:
            existing = db.select_one(
                "codeorbit_task_progress",
                filters={
                    "user_id": f"eq.{user_id}",
                    "enrollment_id": f"eq.{enr['id']}",
                    "daily_task_id": f"eq.{t['id']}",
                },
            )
            next_ver = (existing["sync_version"] + 1) if existing else 1
            db.upsert(
                "codeorbit_task_progress",
                {
                    "user_id": user_id,
                    "enrollment_id": enr["id"],
                    "daily_task_id": t["id"],
                    "status": task_status,
                    "completed_at": completed_at,
                    "sync_version": next_ver,
                },
                on_conflict="user_id,enrollment_id,daily_task_id",
            )


def _strip_tags(html_fragment: str) -> str:
    text = re.sub(r"<br\s*/?>", "\n", html_fragment, flags=re.I)
    text = re.sub(r"</p>|</div>|</li>|</pre>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    return unescape(text).strip()


def _default_stdin_templates(problem_title: str) -> Dict[str, str]:
    return {
        "python": (
            f"# {problem_title}\n"
            "import sys\n\n"
            "def solve() -> None:\n"
            "    data = sys.stdin.read().strip().split()\n"
            "    if not data:\n"
            "        return\n"
            "    # Write your solution here\n"
            "    print(data[0])\n\n"
            "if __name__ == \"__main__\":\n"
            "    solve()\n"
        ),
        "cpp": (
            f"// {problem_title}\n"
            "#include <bits/stdc++.h>\n"
            "using namespace std;\n\n"
            "int main() {\n"
            "    ios::sync_with_stdio(false);\n"
            "    cin.tie(nullptr);\n\n"
            "    // Write your solution here\n"
            "    return 0;\n"
            "}\n"
        ),
        "javascript": (
            f"// {problem_title}\n"
            "const fs = require('fs');\n\n"
            "function solve() {\n"
            "  const input = fs.readFileSync(0, 'utf8').trim();\n"
            "  if (!input) return;\n"
            "  // Write your solution here\n"
            "  console.log(input);\n"
            "}\n\n"
            "solve();\n"
        ),
        "c": (
            f"// {problem_title}\n"
            "#include <stdio.h>\n\n"
            "int main(void) {\n"
            "    // Write your solution here\n"
            "    return 0;\n"
            "}\n"
        ),
    }


def _parse_leetcode_examples(content_html: str, raw_inputs: List[str]) -> List[Dict[str, Any]]:
    samples: List[Dict[str, Any]] = []
    pre_blocks = re.findall(r"<pre>(.*?)</pre>", content_html or "", flags=re.S | re.I)
    for idx, block in enumerate(pre_blocks):
        clean = _strip_tags(block)
        m_out = re.search(r"Output:\s*(.*?)(?:\nExplanation:|\Z)", clean, flags=re.S)
        expected = m_out.group(1).strip() if m_out else ""
        if idx < len(raw_inputs):
            inp = raw_inputs[idx]
        else:
            m_in = re.search(r"Input:\s*(.*?)(?:\nOutput:|\Z)", clean, flags=re.S)
            inp = m_in.group(1).strip() if m_in else clean
        if inp or expected:
            samples.append({
                "id": f"sample-{len(samples) + 1}",
                "name": f"Case {len(samples) + 1}",
                "input": inp,
                "expected_output": expected,
            })

    if not samples and raw_inputs:
        for idx, inp in enumerate(raw_inputs):
            samples.append({
                "id": f"sample-{idx + 1}",
                "name": f"Case {idx + 1}",
                "input": inp,
                "expected_output": "",
            })
    return samples[:8]


def _fetch_leetcode_statement(problem: Dict[str, Any]) -> Dict[str, Any]:
    url = problem.get("url") or ""
    m = re.search(r"leetcode\.com/problems/([^/]+)", url)
    slug = m.group(1) if m else ""
    templates = _default_stdin_templates(problem.get("title") or "Problem")

    if not slug:
        return {
            "source_status": "fallback",
            "source_message": "Problem URL missing LeetCode slug. Edit custom test cases below or open on LeetCode.",
            "statement_html": "",
            "samples": [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}],
            "snippets": templates,
            "hints": [],
            "meta_data": None,
            "constraints": [],
        }

    query = """query questionData($titleSlug: String!) {
      question(titleSlug: $titleSlug) {
        questionId
        title
        content
        difficulty
        exampleTestcaseList
        metaData
        hints
        codeSnippets { langSlug code }
      }
    }"""
    try:
        resp = httpx.post(
            "https://leetcode.com/graphql",
            json={"query": query, "variables": {"titleSlug": slug}},
            timeout=12.0,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"HTTP {resp.status_code}")
        q = (resp.json().get("data") or {}).get("question")
        if not q or not q.get("content"):
            raise RuntimeError("Unavailable or premium-only problem")
    except Exception as exc:
        return {
            "source_status": "restricted",
            "source_message": f"Could not load LeetCode statement ({exc}). You can still test code locally or open on LeetCode.",
            "statement_html": "",
            "samples": [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}],
            "snippets": templates,
            "hints": [],
            "meta_data": None,
            "constraints": [],
        }

    snippets = dict(templates)
    for item in q.get("codeSnippets") or []:
        ls = item.get("langSlug")
        if ls == "python3":
            snippets["python"] = item.get("code") or snippets["python"]
        elif ls in ("cpp", "javascript", "c"):
            snippets[ls] = item.get("code") or snippets[ls]

    meta_data = None
    if q.get("metaData"):
        try:
            meta_data = json.loads(q["metaData"])
        except Exception:
            meta_data = None

    raw_inputs = q.get("exampleTestcaseList") or []
    samples = _parse_leetcode_examples(q.get("content") or "", raw_inputs)
    if not samples:
        samples = [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}]

    return {
        "source_status": "ok",
        "source_message": None,
        "statement_html": sanitize_html(q.get("content") or ""),
        "samples": samples,
        "snippets": snippets,
        "hints": [sanitize_html(h) for h in (q.get("hints") or [])],
        "meta_data": meta_data,
        "constraints": [],
    }


def _fetch_cses_statement(problem: Dict[str, Any]) -> Dict[str, Any]:
    url = problem.get("url") or f"https://cses.fi/problemset/task/{problem.get('external_problem_id')}"
    templates = _default_stdin_templates(problem.get("title") or "Problem")
    try:
        resp = httpx.get(url, timeout=12.0, follow_redirects=True)
        if resp.status_code != 200:
            raise RuntimeError(f"HTTP {resp.status_code}")
        html = resp.text
        constraints = [
            _strip_tags(c)
            for c in re.findall(r"<ul class=\"task-constraints\"[^>]*>(.*?)</ul>", html, flags=re.S | re.I)
        ]
        m = re.search(r'<div class="md">(.*?)</div>\s*<div class="nav', html, flags=re.S | re.I)
        if not m:
            raise RuntimeError("Statement section missing")
        raw_md = m.group(1)
    except Exception as exc:
        return {
            "source_status": "restricted",
            "source_message": f"Could not load CSES statement ({exc}). Use custom test cases or open on CSES.",
            "statement_html": "",
            "samples": [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}],
            "snippets": templates,
            "hints": [],
            "meta_data": None,
            "constraints": [],
        }

    samples: List[Dict[str, Any]] = []
    ex_match = re.search(r"Example(.*)", raw_md, flags=re.S | re.I)
    if ex_match:
        pres = re.findall(r"<pre>(.*?)</pre>", ex_match.group(1), flags=re.S | re.I)
        for i in range(0, len(pres) - 1, 2):
            samples.append({
                "id": f"sample-{len(samples) + 1}",
                "name": f"Case {len(samples) + 1}",
                "input": unescape(pres[i]).strip(),
                "expected_output": unescape(pres[i + 1]).strip(),
            })
    if not samples:
        samples = [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}]

    return {
        "source_status": "ok",
        "source_message": None,
        "statement_html": sanitize_html(raw_md),
        "samples": samples,
        "snippets": templates,
        "hints": [],
        "meta_data": None,
        "constraints": constraints,
    }


def _fetch_atcoder_statement(problem: Dict[str, Any]) -> Dict[str, Any]:
    url = problem.get("url") or ""
    templates = _default_stdin_templates(problem.get("title") or "Problem")
    try:
        resp = httpx.get(url, timeout=12.0, follow_redirects=True)
        if resp.status_code != 200:
            raise RuntimeError(f"HTTP {resp.status_code}")
        html = resp.text
        m = re.search(r'<span class="lang-en">(.*?)</span>\s*</span>', html, flags=re.S | re.I)
        if not m:
            m = re.search(r'<div id="task-statement">(.*?)</div>\s*<hr', html, flags=re.S | re.I)
        if not m:
            raise RuntimeError("Statement section missing")
        raw_html = m.group(1)
    except Exception as exc:
        return {
            "source_status": "restricted",
            "source_message": f"Could not load AtCoder statement ({exc}). Use custom test cases or open on AtCoder.",
            "statement_html": "",
            "samples": [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}],
            "snippets": templates,
            "hints": [],
            "meta_data": None,
            "constraints": [],
        }

    samples: List[Dict[str, Any]] = []
    pairs = re.findall(
        r"Sample Input\s*\d*</h3>\s*<pre[^>]*>(.*?)</pre>.*?Sample Output\s*\d*</h3>\s*<pre[^>]*>(.*?)</pre>",
        raw_html,
        flags=re.S | re.I,
    )
    for inp, out in pairs:
        samples.append({
            "id": f"sample-{len(samples) + 1}",
            "name": f"Case {len(samples) + 1}",
            "input": unescape(inp).replace("\r\n", "\n").strip(),
            "expected_output": unescape(out).replace("\r\n", "\n").strip(),
        })
    if not samples:
        samples = [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}]

    return {
        "source_status": "ok",
        "source_message": None,
        "statement_html": sanitize_html(raw_html),
        "samples": samples,
        "snippets": templates,
        "hints": [],
        "meta_data": None,
        "constraints": [],
    }


def _get_cf_problem_meta(contest_id: int, index: str) -> Optional[Dict[str, Any]]:
    global _CF_PROBLEMS_CACHE
    if _CF_PROBLEMS_CACHE is None:
        try:
            r = httpx.get("https://codeforces.com/api/problemset.problems", timeout=15.0)
            if r.status_code == 200 and r.json().get("status") == "OK":
                cache: Dict[Tuple[int, str], Dict[str, Any]] = {}
                for p in r.json().get("result", {}).get("problems", []):
                    cid = p.get("contestId")
                    idx = p.get("index")
                    if cid and idx:
                        cache[(int(cid), str(idx).upper())] = p
                _CF_PROBLEMS_CACHE = cache
        except Exception:
            return None
    return (_CF_PROBLEMS_CACHE or {}).get((contest_id, index.upper()))


def _extract_div_by_class(html: str, class_name: str) -> Optional[str]:
    """Extract a balanced <div class="...class_name...">...</div> block."""
    m = re.search(rf'<div\b[^>]*class="[^"]*\b{re.escape(class_name)}\b[^"]*"[^>]*>', html, flags=re.I)
    if not m:
        return None
    start = m.start()
    depth = 0
    for tag_m in re.finditer(r"<(/?)div\b[^>]*>", html[start:], flags=re.I):
        if tag_m.group(1) == "/":
            depth -= 1
            if depth <= 0:
                return html[start : start + tag_m.end()]
        else:
            depth += 1
    return html[start:]


def _clean_cf_pre(pre_inner: str) -> str:
    """Convert Codeforces <pre> inner HTML (including <br> and test-example-line divs) into plain text."""
    text = re.sub(r"<br\s*/?>", "\n", pre_inner, flags=re.I)
    text = re.sub(r"</div>\s*<div[^>]*>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    lines = [line.rstrip() for line in unescape(text).replace("\r\n", "\n").split("\n")]
    return "\n".join(lines).strip()


def parse_codeforces_statement_html(
    raw_html: str,
    *,
    rating: Optional[int] = None,
    tags: Optional[List[str]] = None,
) -> Optional[Dict[str, Any]]:
    """Parse a Codeforces .problem-statement HTML fragment into statement_html, constraints, and samples."""
    block = _extract_div_by_class(raw_html, "problem-statement") or raw_html
    if not block or "<div" not in block.lower():
        return None

    constraints: List[str] = []
    if rating:
        constraints.append(f"Rating: {rating}")

    tl = re.search(r'<div[^>]*class="[^"]*time-limit[^"]*"[^>]*>(.*?)</div>\s*</div>|(<div[^>]*class="[^"]*time-limit[^"]*"[^>]*>.*?</div>)', block, flags=re.S | re.I)
    tl_block = _extract_div_by_class(block, "time-limit")
    if tl_block:
        tl_val = re.sub(r'<div[^>]*class="[^"]*property-title[^"]*"[^>]*>.*?</div>', "", tl_block, flags=re.S | re.I)
        tl_val = re.sub(r"<[^>]+>", " ", tl_val).strip()
        if tl_val:
            constraints.append(f"Time: {unescape(tl_val)}")

    ml_block = _extract_div_by_class(block, "memory-limit")
    if ml_block:
        ml_val = re.sub(r'<div[^>]*class="[^"]*property-title[^"]*"[^>]*>.*?</div>', "", ml_block, flags=re.S | re.I)
        ml_val = re.sub(r"<[^>]+>", " ", ml_val).strip()
        if ml_val:
            constraints.append(f"Memory: {unescape(ml_val)}")

    # Strip .input-output-copier buttons first so "input-output-copier" never matches .input/.output
    cleaned_block = re.sub(
        r'<div[^>]*class="[^"]*input-output-copier[^"]*"[^>]*>.*?</div>',
        "",
        block,
        flags=re.S | re.I,
    )

    # Extract sample test cases from .sample-tests
    samples: List[Dict[str, Any]] = []
    sample_section = _extract_div_by_class(cleaned_block, "sample-tests") or cleaned_block
    inputs = re.findall(
        r'<div[^>]*class="(?:[^"]*\s)?input(?:\s[^"]*)?"[^>]*>.*?<pre[^>]*>(.*?)</pre>',
        sample_section,
        flags=re.S | re.I,
    )
    outputs = re.findall(
        r'<div[^>]*class="(?:[^"]*\s)?output(?:\s[^"]*)?"[^>]*>.*?<pre[^>]*>(.*?)</pre>',
        sample_section,
        flags=re.S | re.I,
    )
    for inp_html, out_html in zip(inputs, outputs):
        samples.append({
            "id": f"sample-{len(samples) + 1}",
            "name": f"Case {len(samples) + 1}",
            "input": _clean_cf_pre(inp_html),
            "expected_output": _clean_cf_pre(out_html),
        })
    if not samples:
        samples = [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}]

    # Build clean description HTML: strip .header and promote .section-title
    desc_html = cleaned_block
    header_block = _extract_div_by_class(desc_html, "header")
    if header_block:
        desc_html = desc_html.replace(header_block, "", 1)
    desc_html = re.sub(
        r'<div[^>]*class="[^"]*section-title[^"]*"[^>]*>(.*?)</div>',
        r"<h3>\1</h3>",
        desc_html,
        flags=re.S | re.I,
    )
    desc_html = re.sub(
        r'<div[^>]*class="title"[^>]*>(Input|Output)</div>',
        r"<h4>\1</h4>",
        desc_html,
        flags=re.S | re.I,
    )

    tags_html = (
        f"<p><strong>Problem Tags:</strong> {', '.join(unescape(t) for t in tags)}</p>"
        if tags
        else ""
    )

    return {
        "source_status": "ok",
        "source_message": None,
        "statement_html": sanitize_html(f"{tags_html}{desc_html}"),
        "samples": samples,
        "constraints": constraints,
    }


def _fetch_codeforces_statement(problem: Dict[str, Any]) -> Dict[str, Any]:
    templates = _default_stdin_templates(problem.get("title") or "Problem")
    ext_id = str(problem.get("external_problem_id") or "")
    m = re.match(r"^(\d+)([A-Za-z0-9]+)$", ext_id.strip())
    cf_meta = _get_cf_problem_meta(int(m.group(1)), m.group(2)) if m else None
    rating = cf_meta.get("rating") if cf_meta else None
    tags = cf_meta.get("tags", []) if cf_meta else []

    url = problem.get("url") or (
        f"https://codeforces.com/problemset/problem/{m.group(1)}/{m.group(2)}" if m else ""
    )
    if url:
        try:
            resp = httpx.get(
                url,
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"},
                timeout=12.0,
                follow_redirects=True,
            )
            if resp.status_code == 200 and "problem-statement" in resp.text:
                parsed = parse_codeforces_statement_html(resp.text, rating=rating, tags=tags)
                if parsed:
                    return {
                        **parsed,
                        "snippets": templates,
                        "hints": [],
                        "meta_data": None,
                    }
        except Exception:
            pass

    tags_html = (
        f"<p><strong>Problem Tags:</strong> {', '.join(unescape(t) for t in tags)}</p>"
        if tags
        else ""
    )
    statement_html = (
        f"{tags_html}"
        "<p>Codeforces does not allow embedding external problem statements here. "
        "Open the problem page to read the prompt and copy sample cases into Test Cases, then write and verify your solution in the editor.</p>"
    )
    return {
        "source_status": "restricted",
        "source_message": None,
        "statement_html": statement_html,
        "samples": [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}],
        "snippets": templates,
        "hints": [],
        "meta_data": None,
        "constraints": ([f"Rating: {rating}"] if rating else []),
    }


def fetch_problem_statement(problem: Dict[str, Any]) -> Dict[str, Any]:
    pid = str(problem["id"])
    if pid in _STATEMENT_CACHE:
        return _STATEMENT_CACHE[pid]

    platform = (problem.get("platform") or "").lower()
    if platform == "leetcode":
        data = _fetch_leetcode_statement(problem)
    elif platform == "cses":
        data = _fetch_cses_statement(problem)
    elif platform == "atcoder":
        data = _fetch_atcoder_statement(problem)
    elif platform == "codeforces":
        data = _fetch_codeforces_statement(problem)
    else:
        data = {
            "source_status": "fallback",
            "source_message": "External statement preview is unavailable for this platform.",
            "statement_html": "",
            "samples": [{"id": "sample-1", "name": "Case 1", "input": "", "expected_output": ""}],
            "snippets": _default_stdin_templates(problem.get("title") or "Problem"),
            "hints": [],
            "meta_data": None,
            "constraints": [],
        }

    # Cache successful results or Codeforces API metadata
    if data.get("source_status") == "ok" or platform == "codeforces":
        _STATEMENT_CACHE[pid] = data
    return data


def _normalize_output(text: str) -> str:
    lines = [line.rstrip() for line in (text or "").replace("\r\n", "\n").split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)


def _wrap_python_leetcode(user_code: str, method_name: str, param_count: int) -> str:
    harness = f"""
import json as __json, sys as __sys
from typing import *

{user_code}

if __name__ == "__main__":
    __raw = __sys.stdin.read().splitlines()
    __lines = [ln for ln in __raw if ln.strip() != ""]
    __args = []
    for __i in range(min({param_count}, len(__lines))):
        __v = __lines[__i].strip()
        try:
            __args.append(__json.loads(__v))
        except Exception:
            __args.append(__v)
    __sol = Solution()
    __fn = getattr(__sol, {method_name!r})
    __res = __fn(*__args)
    if __res is None and __args:
        print(__json.dumps(__args[0], separators=(",", ":")))
    elif isinstance(__res, (list, dict, bool)):
        print(__json.dumps(__res, separators=(",", ":")))
    else:
        print(__res)
"""
    return harness


def _wrap_js_leetcode(user_code: str, method_name: str, param_count: int) -> str:
    harness = f"""
const __fs = require('fs');
{user_code}

const __raw = __fs.readFileSync(0, 'utf8').split(/\\r?\\n/).filter(l => l.trim() !== '');
const __args = [];
for (let __i = 0; __i < Math.min({param_count}, __raw.length); __i++) {{
  try {{
    __args.push(JSON.parse(__raw[__i]));
  }} catch {{
    __args.push(__raw[__i]);
  }}
}}
if (typeof {method_name} === 'function') {{
  const __res = {method_name}(...__args);
  if (__res === undefined && __args.length > 0) {{
    console.log(JSON.stringify(__args[0]));
  }} else if (typeof __res === 'object' || typeof __res === 'boolean') {{
    console.log(JSON.stringify(__res));
  }} else {{
    console.log(String(__res));
  }}
}}
"""
    return harness


WANDBOX_COMPILERS: Dict[str, Tuple[str, Optional[str]]] = {
    "cpp": ("gcc-13.2.0", "c++20"),
    "cpp20": ("gcc-13.2.0", "c++20"),
    "cpp23": ("gcc-13.2.0", "c++2b"),
    "cpp17": ("gcc-13.2.0", "c++17"),
    "cpp11": ("gcc-13.2.0", "c++11"),
    "c": ("gcc-13.2.0-c", None),
    "c11": ("gcc-13.2.0-c", None),
    "python": ("cpython-3.15.2", None),
    "python3": ("cpython-3.15.2", None),
    "pypy3": ("cpython-3.15.2", None),
    "javascript": ("nodejs-20.17.0", None),
    "nodejs": ("nodejs-20.17.0", None),
    "typescript": ("typescript-5.6.2", None),
    "java": ("openjdk-jdk-21+35", None),
    "java17": ("openjdk-jdk-21+35", None),
    "java21": ("openjdk-jdk-21+35", None),
    "rust": ("rust-1.100.0", None),
    "go": ("go-1.27.4", None),
    "csharp": ("dotnetcore-8.0.402", None),
    "ruby": ("ruby-3.4.9", None),
    "php": ("php-8.3.12", None),
    "haskell": ("ghc-9.10.1", None),
    "scala": ("scala-3.5.1", None),
    "swift": ("swift-6.0.1", None),
}


def run_code_against_cases(
    language: str,
    code: str,
    test_cases: List[Dict[str, str]],
    meta_data: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    lang_key = (language or "").lower().strip()
    compiler_entry = WANDBOX_COMPILERS.get(lang_key)
    if not compiler_entry:
        return {"compiled": False, "compile_error": f"Unsupported language on online compiler: {language}", "results": []}

    compiler_name, compiler_options = compiler_entry
    is_lc_func = bool(meta_data and meta_data.get("name"))
    method_name = str(meta_data.get("name")) if meta_data else ""
    param_count = len(meta_data.get("params") or []) if meta_data else 0

    final_code = code
    if lang_key in ("python", "python3", "pypy3"):
        if is_lc_func and "class Solution" in code and "__main__" not in code and "sys.stdin" not in code:
            final_code = _wrap_python_leetcode(code, method_name, param_count)
    elif lang_key in ("javascript", "nodejs"):
        if is_lc_func and "readFileSync" not in code:
            final_code = _wrap_js_leetcode(code, method_name, param_count)
    elif lang_key in ("java", "java17", "java21"):
        # Wandbox saves source as prog.java, so top-level `public class Main` must be non-public `class Main`
        final_code = re.sub(r"\bpublic\s+(?=class\s+)", "", code)
    elif lang_key.startswith("cpp") or lang_key in ("c", "c11"):
        if is_lc_func and "int main" not in code:
            return {
                "compiled": False,
                "compile_error": "Include an int main() entrypoint to compile and test C/C++, or switch to Python 3 / JavaScript.",
                "results": [],
            }

    results: List[Dict[str, Any]] = []
    passed_count = 0

    for idx, tc in enumerate(test_cases[:15]):
        tc_input = tc.get("input") or ""
        tc_expected = tc.get("expected_output") or ""
        tc_name = tc.get("name") or f"Case {idx + 1}"
        payload: Dict[str, Any] = {
            "compiler": compiler_name,
            "code": final_code,
            "stdin": tc_input,
        }
        if compiler_options:
            payload["options"] = compiler_options

        t0 = time.perf_counter()
        try:
            resp = httpx.post("https://wandbox.org/api/compile.json", json=payload, timeout=20.0)
            elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
            if resp.status_code != 200:
                return {
                    "compiled": False,
                    "compile_error": f"Online compiler returned HTTP {resp.status_code}.",
                    "results": [],
                }
            data = resp.json()
            if not isinstance(data, dict):
                return {
                    "compiled": False,
                    "compile_error": "Online compiler returned an invalid response.",
                    "results": [],
                }
        except httpx.TimeoutException:
            results.append({
                "name": tc_name,
                "input": tc_input,
                "expected_output": tc_expected,
                "actual_output": "",
                "stderr": "Online compiler request timed out.",
                "status": "Time Limit Exceeded",
                "runtime_ms": 20000.0,
            })
            continue
        except (httpx.HTTPError, ValueError) as exc:
            return {
                "compiled": False,
                "compile_error": f"Online compiler unavailable: {exc}",
                "results": [],
            }
        except Exception as exc:
            return {
                "compiled": False,
                "compile_error": f"Online compiler error: {exc}",
                "results": [],
            }

        comp_err = (data.get("compiler_error") or "").strip()
        prog_err = (data.get("program_error") or "").strip()
        signal = (data.get("signal") or "").strip()
        raw_status = data.get("status")
        exit_status = str(raw_status) if raw_status is not None else "0"
        program_ran = bool(
            data.get("program_output")
            or prog_err
            or data.get("program_message")
            or signal
        )
        if comp_err and not program_ran and exit_status != "0":
            return {"compiled": False, "compile_error": comp_err, "results": []}

        actual = _normalize_output(data.get("program_output") or "")
        expected_norm = _normalize_output(tc_expected)

        if signal == "SIGXCPU" or signal == "SIGKILL":
            status = "Time Limit Exceeded"
        elif exit_status != "0" or signal:
            status = "Runtime Error"
        elif expected_norm == "":
            status = "Ran"
            passed_count += 1
        elif actual == expected_norm:
            status = "Accepted"
            passed_count += 1
        else:
            status = "Wrong Answer"

        results.append({
            "name": tc_name,
            "input": tc_input,
            "expected_output": tc_expected,
            "actual_output": actual,
            "stderr": prog_err or (f"Signal: {signal}" if signal else ""),
            "status": status,
            "runtime_ms": elapsed_ms,
        })

    total = len(results)
    return {
        "compiled": True,
        "compile_error": None,
        "passed": passed_count,
        "total": total,
        "all_passed": total > 0 and passed_count == total,
        "results": results,
    }

const DISALLOWED_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "option",
  "meta",
  "link",
  "base",
  "svg",
  "math",
  "template",
  "noscript",
  "frame",
  "frameset",
  "applet",
  "audio",
  "video",
  "source",
]);

const URL_ATTRS = new Set(["href", "src", "action", "formaction", "poster", "xlink:href", "cite"]);
const BLOCKED_ATTRS = new Set(["srcdoc", "formaction", "xlink:href"]);

function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("#") || trimmed.startsWith("/") || trimmed.startsWith("./") || trimmed.startsWith("../")) {
    return !trimmed.startsWith("//");
  }
  const normalized = trimmed.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  if (
    normalized.startsWith("http://") ||
    normalized.startsWith("https://") ||
    normalized.startsWith("mailto:")
  ) {
    return true;
  }
  // Allow only safe raster data URIs; explicitly block data:text/html and data:image/svg+xml
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(normalized)) {
    return true;
  }
  return false;
}

function sanitizeNode(node: Node): void {
  const children = Array.from(node.childNodes);
  for (const child of children) {
    if (child.nodeType === Node.COMMENT_NODE) {
      node.removeChild(child);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (DISALLOWED_TAGS.has(tag)) {
      node.removeChild(el);
      continue;
    }

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || BLOCKED_ATTRS.has(name)) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (URL_ATTRS.has(name) && !isSafeUrl(attr.value)) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === "style") {
        const val = attr.value.toLowerCase();
        if (val.includes("expression(") || val.includes("javascript:") || val.includes("url(")) {
          el.removeAttribute(attr.name);
        }
      }
    }

    if (tag === "a" && el.getAttribute("target") === "_blank") {
      el.setAttribute("rel", "noopener noreferrer");
    }

    sanitizeNode(el);
  }
}

export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty) return "";
  if (typeof DOMParser === "undefined") {
    return String(dirty).replace(/[&<>"']/g, (ch) => {
      switch (ch) {
        case "&":
          return "&amp;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        case '"':
          return "&quot;";
        case "'":
          return "&#39;";
        default:
          return ch;
      }
    });
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(String(dirty), "text/html");
  sanitizeNode(doc.body);
  return doc.body.innerHTML;
}

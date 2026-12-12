
# StackFlow — UI/UX CSS Design System

A professional, CSS-only design specification extracted from the project (`web/src/index.css`, `web/tailwind.config.js`, `web/index.html`, `web/src/app/AppShell.tsx`, `web/src/components/CursorAurora.tsx`, and `web/src/features/dashboard/DashboardPage.tsx`).

Drop these styles into any web application to replicate the exact **dark-first glassmorphic UI**, **violet/teal accent palette**, **dotted canvas**, and **surface elevation system**.

---

## 1. Typography & Icon Fonts

Include in `<head>`:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0,0&display=swap"
  rel="stylesheet"
/>
```

| Role                     | Font Family                        | Weights                               | Usage                                        |
| :----------------------- | :--------------------------------- | :------------------------------------ | :------------------------------------------- |
| **UI / Body**      | `"Inter", system-ui, sans-serif` | 400, 500, 600, 700                    | Headings, body copy, navigation, buttons     |
| **Code / Metrics** | `"JetBrains Mono", monospace`    | 400, 500, 600, 700                    | Badges, counters, tabular stats, code blocks |
| **Icons**          | `"Material Symbols Outlined"`    | `FILL 0, wght 400, GRAD 0, opsz 24` | Navigation, actions, status indicators       |

---

## 2. Color Tokens & Theme Variables

Switch themes by toggling `.dark` on `<html>` (`<html class="dark">`). RGB triplets are stored space-separated so they work with modern alpha syntax (`rgb(var(--primary-rgb) / 0.15)`).

```css
:root {
  color-scheme: light;

  /* Surface & Canvas */
  --bg-canvas-rgb: 245 247 252;
  --bg-surface-rgb: 255 255 255;
  --bg-surface-elevated-rgb: 238 242 255;
  --border-subtle-rgb: 203 213 225;
  --border-alpha: 0.55;

  /* Brand & Semantic Accents */
  --primary-rgb: 109 40 217;   /* Violet #6d28d9 */
  --accent-rgb: 13 148 136;    /* Teal   #0d9488 */
  --primary: rgb(109, 40, 217);
  --accent: rgb(13, 148, 136);

  /* Typography */
  --text-main-rgb: 15 23 42;
  --text-muted-rgb: 71 85 105;

  /* Skeleton Loading */
  --skeleton-base: #e2e8f0;
  --skeleton-highlight: rgba(255, 255, 255, 0.72);

  /* Elevation & Inner-Ring Shadows */
  --shadow-sidebar: 4px 0 28px rgba(15, 23, 42, 0.06), inset -1px 0 0 rgba(15, 23, 42, 0.06);
  --shadow-nav: 0 4px 24px rgba(15, 23, 42, 0.06), inset 0 -1px 0 rgba(15, 23, 42, 0.06);
  --shadow-card: 0 8px 28px rgba(15, 23, 42, 0.06), inset 0 0 0 1px rgba(15, 23, 42, 0.06);
  --shadow-card-hover: 0 14px 36px rgba(109, 40, 217, 0.1), 0 8px 24px rgba(15, 23, 42, 0.07), inset 0 0 0 1px rgba(109, 40, 217, 0.14);
}

html.dark {
  color-scheme: dark;

  /* Surface & Canvas */
  --bg-canvas-rgb: 7 9 18;
  --bg-surface-rgb: 16 20 35;
  --bg-surface-elevated-rgb: 24 31 54;
  --border-subtle-rgb: 148 163 184;
  --border-alpha: 0.10;

  /* Brand & Semantic Accents */
  --primary-rgb: 139 92 246;   /* Violet #8b5cf6 */
  --accent-rgb: 45 212 191;    /* Teal   #2dd4bf */
  --primary: rgb(139, 92, 246);
  --accent: rgb(45, 212, 191);

  /* Typography */
  --text-main-rgb: 241 245 249;
  --text-muted-rgb: 148 163 184;

  /* Skeleton Loading */
  --skeleton-base: rgba(30, 38, 66, 0.75);
  --skeleton-highlight: rgba(148, 163, 184, 0.18);

  /* Elevation & Inner-Ring Shadows */
  --shadow-sidebar: 4px 0 32px rgba(0, 0, 0, 0.12), inset -1px 0 0 rgba(148, 163, 184, 0.08);
  --shadow-nav: 0 4px 28px rgba(0, 0, 0, 0.12), inset 0 -1px 0 rgba(148, 163, 184, 0.08);
  --shadow-card: 0 8px 30px rgba(0, 0, 0, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.05), inset 0 0 0 1px rgba(148, 163, 184, 0.08);
  --shadow-card-hover: 0 14px 38px rgba(0, 0, 0, 0.16), 0 4px 26px rgba(139, 92, 246, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.08), inset 0 0 0 1px rgba(139, 92, 246, 0.18);
}
```

### Tailwind CSS Integration (Optional)

```js
/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--bg-canvas-rgb) / <alpha-value>)",
        surface: "rgb(var(--bg-surface-rgb) / <alpha-value>)",
        "surface-elevated": "rgb(var(--bg-surface-elevated-rgb) / <alpha-value>)",
        border: "rgb(var(--border-subtle-rgb) / var(--border-alpha, 1))",
        primary: "rgb(var(--primary-rgb) / <alpha-value>)",
        accent: "rgb(var(--accent-rgb) / <alpha-value>)",
        "text-main": "rgb(var(--text-main-rgb) / <alpha-value>)",
        "text-muted": "rgb(var(--text-muted-rgb) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
    },
  },
};
```

---

## 3. Global Canvas, Dotted Grid & Ambient Glow

```css
body {
  background-color: rgb(var(--bg-canvas-rgb));
  background-image: radial-gradient(rgba(148, 163, 184, 0.08) 1px, transparent 0);
  background-size: 24px 24px;
  color: rgb(var(--text-main-rgb));
  font-family: "Inter", system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  overflow-x: hidden;
}

::selection {
  background: rgba(139, 92, 246, 0.28);
  color: #ffffff;
}

a,
a:hover,
a:focus-visible {
  text-decoration: none;
}

.material-symbols-outlined {
  font-variation-settings: "FILL" 0, "wght" 400, "GRAD" 0, "opsz" 24;
}

/* Fixed ambient mesh glow layer behind content */
.ambient-glow-layer {
  pointer-events: none;
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
}

.ambient-glow-primary {
  position: absolute;
  top: -8rem;
  left: -8rem;
  width: 420px;
  height: 420px;
  border-radius: 9999px;
  opacity: 0.2;
  filter: blur(110px);
  background: radial-gradient(circle, rgba(139, 92, 246, 0.55), transparent 70%);
}

.ambient-glow-accent {
  position: absolute;
  bottom: -8rem;
  right: -6rem;
  width: 420px;
  height: 420px;
  border-radius: 9999px;
  opacity: 0.15;
  filter: blur(110px);
  background: radial-gradient(circle, rgba(45, 212, 191, 0.5), transparent 70%);
}
```

---

## 4. App Shell: Glassmorphic Sidebar & Sticky Navbar

```css
.orbit-sidebar {
  background-color: rgb(var(--bg-canvas-rgb) / 0.7);
  box-shadow: var(--shadow-sidebar);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
}

.orbit-navbar {
  position: sticky;
  top: 0;
  z-index: 30;
  height: 4rem;
  background-color: rgb(var(--bg-canvas-rgb) / 0.65);
  box-shadow: var(--shadow-nav);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
}

.nav-section-label {
  font-family: "JetBrains Mono", monospace;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(var(--text-muted-rgb) / 0.7);
}

.nav-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.75rem;
  border-radius: 0.75rem;
  font-size: 0.875rem;
  font-weight: 500;
  color: rgb(var(--text-muted-rgb));
  transition: all 150ms ease;
}

.nav-item:hover {
  background-color: rgb(var(--bg-surface-elevated-rgb) / 0.7);
  color: rgb(var(--text-main-rgb));
}

.nav-item.is-active {
  background: linear-gradient(
    90deg,
    rgb(var(--primary-rgb) / 0.2),
    rgb(var(--primary-rgb) / 0.1),
    transparent
  );
  color: rgb(var(--primary-rgb));
  box-shadow: 0 4px 16px rgba(139, 92, 246, 0.12);
}

.glow-dot-primary {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background-color: rgb(var(--primary-rgb));
  box-shadow: 0 0 10px rgba(139, 92, 246, 0.9);
}

.glow-dot-accent {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background-color: rgb(var(--accent-rgb));
  box-shadow: 0 0 8px rgba(45, 212, 191, 0.8);
}
```

---

## 5. Glassmorphic Cards & Hero Containers

Cards use transparent backgrounds with `backdrop-filter: blur(14px) saturate(130%)` and crisp 1px inset borders via `box-shadow`.

```css
.glass-card,
.rounded-2xl {
  border-radius: 1rem;
  background-color: transparent;
  box-shadow: var(--shadow-card);
  backdrop-filter: blur(14px) saturate(130%);
  -webkit-backdrop-filter: blur(14px) saturate(130%);
  transition:
    box-shadow 220ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 180ms ease;
}

.glass-card:hover,
.rounded-2xl:hover {
  box-shadow: var(--shadow-card-hover);
}

.glass-card-hero {
  background: linear-gradient(
    90deg,
    rgb(var(--bg-surface-rgb) / 0.95),
    rgb(var(--bg-surface-rgb) / 0.9),
    rgb(var(--primary-rgb) / 0.1)
  );
}
```

---

## 6. Form Controls, Buttons, Badges & Progress Bars

```css
input:not([type="checkbox"]):not([type="radio"]),
select,
textarea {
  background-color: rgb(var(--bg-canvas-rgb));
  color: rgb(var(--text-main-rgb));
  border: 1px solid rgb(var(--border-subtle-rgb) / var(--border-alpha, 1));
  border-radius: 0.75rem;
  transition: border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease;
}

input:not([type="checkbox"]):not([type="radio"]):focus,
select:focus,
textarea:focus {
  outline: none;
  border-color: rgb(var(--primary-rgb) / 0.6);
  box-shadow: 0 0 0 3px rgb(var(--primary-rgb) / 0.14);
}

input[type="number"]::-webkit-inner-spin-button,
input[type="number"]::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

input[type="number"] {
  -moz-appearance: textfield;
  appearance: textfield;
}

textarea {
  resize: none;
}

textarea::-webkit-resizer {
  display: none;
}

/* Buttons */
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.625rem 1.25rem;
  border-radius: 0.75rem;
  background-color: rgb(var(--primary-rgb));
  color: #ffffff;
  font-size: 0.875rem;
  font-weight: 600;
  transition: opacity 150ms ease, transform 150ms ease;
}

.btn-primary-soft {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.375rem 0.75rem;
  border-radius: 0.75rem;
  background-color: rgb(var(--primary-rgb) / 0.15);
  color: rgb(var(--primary-rgb));
  font-size: 0.75rem;
  font-weight: 600;
  transition: background-color 150ms ease;
}

.btn-primary-soft:hover {
  background-color: rgb(var(--primary-rgb) / 0.25);
}

.btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.375rem 0.75rem;
  border-radius: 0.75rem;
  background-color: rgb(var(--bg-surface-elevated-rgb) / 0.45);
  color: rgb(var(--text-main-rgb));
  font-size: 0.75rem;
  font-weight: 500;
  transition: background-color 150ms ease;
}

.btn-ghost:hover {
  background-color: rgb(var(--bg-surface-elevated-rgb) / 0.8);
}

/* Badges */
.badge-primary {
  border-radius: 0.5rem;
  background-color: rgb(var(--primary-rgb) / 0.15);
  color: rgb(var(--primary-rgb));
  padding: 0.25rem 0.625rem;
  font-family: "JetBrains Mono", monospace;
  font-size: 0.75rem;
  font-weight: 600;
}

.badge-muted {
  border-radius: 0.5rem;
  background-color: rgb(var(--bg-surface-elevated-rgb));
  color: rgb(var(--text-muted-rgb));
  padding: 0.25rem 0.625rem;
  font-size: 11px;
}

/* Progress Bar */
.progress-track {
  height: 0.5rem;
  overflow: hidden;
  border-radius: 9999px;
  background-color: rgb(var(--bg-surface-elevated-rgb));
}

.progress-fill {
  height: 100%;
  border-radius: 9999px;
  background: linear-gradient(90deg, rgb(var(--primary-rgb)), rgb(var(--accent-rgb)));
  transition: width 300ms ease;
}
```

---

## 7. Scrollbars, Loaders & Reduced Motion

```css
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

::-webkit-scrollbar-track {
  background: transparent;
}

::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.25);
  border-radius: 9999px;
}

::-webkit-scrollbar-thumb:hover {
  background: rgba(139, 92, 246, 0.45);
}

@keyframes orbit-spin {
  to {
    transform: rotate(360deg);
  }
}

.animate-orbit {
  animation: orbit-spin 1.15s linear infinite;
}

@keyframes skeleton-wave-slide {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}

.skeleton-wave {
  position: relative;
  overflow: hidden;
  background-color: var(--skeleton-base);
}

.skeleton-wave::after {
  content: "";
  position: absolute;
  inset: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent 0%, var(--skeleton-highlight) 50%, transparent 100%);
  animation: skeleton-wave-slide 1.35s linear infinite;
  will-change: transform;
}

@media (prefers-reduced-motion: reduce) {
  .animate-orbit,
  .skeleton-wave::after {
    animation: none;
  }
}
```

---

## 8. Long-Form Documentation & Technical Prose (`.co-th-*`)

```css
.co-th-root {
  font-size: 0.92rem;
  line-height: 1.72;
  color: rgb(var(--text-main-rgb));
  overflow-wrap: anywhere;
}

.co-th-hero {
  margin-bottom: 1.25rem;
  padding: 1.25rem 1.35rem;
  border-radius: 1rem;
  background: linear-gradient(135deg, rgb(var(--primary-rgb) / 0.12), rgb(var(--accent-rgb) / 0.08));
}

.co-th-inline-code {
  padding: 0.14rem 0.42rem;
  border-radius: 0.4rem;
  background-color: rgb(var(--bg-surface-elevated-rgb));
  font-family: "JetBrains Mono", monospace;
  font-size: 0.84em;
  color: rgb(var(--primary-rgb));
}

.co-th-callout {
  margin: 1.15rem 0;
  padding: 0.95rem 1.15rem;
  border-left: 3px solid rgb(var(--primary-rgb));
  border-radius: 0.5rem 0.9rem 0.9rem 0.5rem;
  background-color: rgb(var(--primary-rgb) / 0.1);
  font-size: 0.88rem;
}

.co-th-warning {
  margin: 1.25rem 0 0;
  padding: 0.95rem 1.15rem;
  border-left: 3px solid #f59e0b;
  border-radius: 0.5rem 0.9rem 0.9rem 0.5rem;
  background-color: rgba(245, 158, 11, 0.12);
  font-size: 0.88rem;
}

.co-th-code-wrap {
  margin: 1rem 0 1.25rem;
  border-radius: 0.95rem;
  overflow: hidden;
  background-color: rgb(var(--bg-canvas-rgb));
}

.co-th-code-header {
  padding: 0.6rem 1rem;
  background-color: rgb(var(--bg-surface-elevated-rgb));
  font-family: "JetBrains Mono", monospace;
  font-size: 0.74rem;
  font-weight: 600;
  color: rgb(var(--text-muted-rgb));
}

.co-th-pre {
  margin: 0;
  padding: 1rem 1.1rem;
  overflow-x: auto;
  font-family: "JetBrains Mono", monospace;
  font-size: 0.8rem;
  line-height: 1.6;
}
```

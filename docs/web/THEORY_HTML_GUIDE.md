# AI Agent Master Prompt: Automated Roadmap Day Theoretical Study Guides (Day 1 to Day 270)

> **HOW TO USE THIS FILE**: Pass this entire document (`@[d:\New folder\codeorbit\docs\web\THEORY_HTML_GUIDE.md]`) as the prompt to an AI coding agent. Follow every rule below strictly.

---

## 1. Mission & Strict Scope Boundary (CRITICAL)

You are tasked **exclusively** with generating, validating, and uploading high-quality HTML theoretical study guides for each roadmap day (`day_number` `1` through `270`) into Supabase PostgreSQL (`public.codeorbit_day_theory_articles`), uploading mandatory generated images to Cloudflare R2 when needed, and tracking/resuming progress in an Excel file.

### Strict Non-Modification Rules
1. **DO NOT touch, edit, refactor, or modify ANY application source code** (`web/**`, `backend/**`, `app/**`, `db/001_schema.sql` through `db/006_day_theory_html.sql`).
2. **ONLY** perform:
   - Reading curriculum metadata from Supabase (`codeorbit_roadmap_days`, `codeorbit_day_topics`, `codeorbit_topics`, `codeorbit_day_resources`, `codeorbit_day_problems`).
   - Authoring original HTML content (`content_html`) using the approved single-class `co-th-*` design system.
   - Generating and uploading mandatory raster images to Cloudflare R2 (when inline SVG is insufficient) and verifying the public R2 image URL.
   - Validating and upserting rows into `public.codeorbit_day_theory_articles`.
   - Updating the Excel tracker (`d:\New folder\codeorbit\docs\web\theory_upload_tracker.xlsx`) for resume support.
   - Any temporary helper scripts must live in a temporary scratch script or `docs/web/` utility without altering existing app code.

---

## 2. Project Files & Environment Credentials Reference

### Credentials File
All database and Cloudflare R2 credentials are located in:
- **`d:\New folder\codeorbit\env.local`** *(Read credentials programmatically via `python-dotenv`; never print or commit secret values.)*

#### Supabase Variables in `env.local`
- `SUPABASE_URL` — Supabase project base URL (`https://<project_ref>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` — Service-role key for PostgREST (`apikey` + `Bearer` header, bypasses RLS for admin content population)
- `SUPABASE_ACCESS_TOKEN` — Personal access token for Supabase Management SQL API (`POST https://api.supabase.com/v1/projects/<project_ref>/database/query`)
- `POSTGRES_URL_NON_POOLING` / `POSTGRES_URL` / `POSTGRES_HOST` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DATABASE` — Direct PostgreSQL connection settings

#### Cloudflare R2 Variables in `env.local`
- `R2_ACCOUNT_ID` — Cloudflare account ID (S3 API endpoint: `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`)
- `R2_ACCESS_KEY_ID` — R2 S3 Access Key ID
- `R2_SECRET_ACCESS_KEY` — R2 S3 Secret Access Key
- `R2_BUCKET_NAME` — Target R2 bucket name
- `R2_PUBLIC_URL` — Public base URL mapped to the R2 bucket (used to construct `<img class="co-th-img" src="<R2_PUBLIC_URL>/<object_key>" />`)

### Related Reference Files (Read-Only Reference)
- `d:\New folder\codeorbit\db\006_day_theory_html.sql` — Target table DDL and RLS policies
- `d:\New folder\codeorbit\db\upload_sql.py` — Example of loading `env.local` and querying Supabase Management API
- `d:\New folder\codeorbit\backend\app\services\problem_workspace.py` — Contains `sanitize_theory_html()` (HTML/SVG tag & attribute allowlist)
- `d:\New folder\codeorbit\web\src\index.css` — Contains `.co-th-*` CSS styling definitions
- `d:\New folder\codeorbit\web\src\features\roadmap\RoadmapDayPage.tsx` — Renders each article inside `<div class="co-th-root">` on `/roadmap/days/:dayNumber`

---

## 3. Database Schema & Exact Table / Column Names

### Source Curriculum Lookup Tables (Read-Only)
Query these tables to understand the exact context of each `day_number` (`1` to `270`):
1. **`public.codeorbit_roadmap_days`**
   - `id` (`UUID`, primary key — used as `roadmap_day_id` foreign key)
   - `roadmap_version_id` (`UUID`)
   - `month_id` (`UUID`)
   - `day_number` (`INTEGER`, `1..270`)
   - `day_type` (`TEXT`: `'study'`, `'revision'`, `'assessment'`)
   - `title` (`TEXT`, e.g. `'[001] Complexity Analysis (Big-O, Time & Space)'`)
   - `estimated_minutes` (`INTEGER`)
2. **`public.codeorbit_day_topics`** joined with **`public.codeorbit_topics`**
   - `codeorbit_day_topics`: `roadmap_day_id`, `topic_id`, `part_label`, `display_order`
   - `codeorbit_topics`: `id`, `topic_serial`, `name`, `slug`, `level_number`, `level_name`, `description`
3. **`public.codeorbit_day_resources`** joined with **`public.codeorbit_resources`**
   - `codeorbit_resources`: `title`, `resource_type`, `url`, `publisher_or_channel`
4. **`public.codeorbit_day_problems`** joined with **`public.codeorbit_problems`**
   - `codeorbit_problems`: `problem_serial`, `platform`, `external_problem_id`, `title`, `difficulty`, `url`

### Target Table to Populate (Read / Write)
**Table**: `public.codeorbit_day_theory_articles`

| Column Name | Data Type | Nullable / Default | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `DEFAULT gen_random_uuid()` | Primary key |
| `roadmap_day_id` | `UUID` | `NOT NULL` | FK to `public.codeorbit_roadmap_days(id)` |
| `slug` | `TEXT` | `NOT NULL` | URL-safe unique slug per day, e.g. `day-001-complexity-analysis` |
| `title` | `TEXT` | `NOT NULL` | Clear human-readable guide title (no `[001]` prefix or AI dashes) |
| `summary` | `TEXT` | `NULL` | 1-sentence practical summary shown under the title |
| `content_html` | `TEXT` | `NOT NULL` | Inner HTML using **only** single-class `co-th-*` tags |
| `estimated_minutes` | `INTEGER` | `NOT NULL DEFAULT 15` | Estimated reading time in minutes (`8` to `25`) |
| `display_order` | `INTEGER` | `NOT NULL DEFAULT 1` | Order within the day (`1` for primary article) |
| `is_published` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Must be `TRUE` to appear on `/roadmap/days/:dayNumber` |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT timezone('utc', now())` | Auto-managed |
| `updated_at` | `TIMESTAMPTZ` | `DEFAULT timezone('utc', now())` | Auto-updated by trigger |

- **Unique Constraint**: `UNIQUE (roadmap_day_id, slug)` — always use `ON CONFLICT (roadmap_day_id, slug) DO UPDATE` so runs are idempotent.

---

## 4. Content Research, Humanization & Writing Rules

### Knowledge Sources & Original Synthesis
- Align each day's guide with its assigned `day_type`, `title`, linked `codeorbit_topics`, and assigned practice problem patterns.
- Draw conceptual coverage, edge cases, standard dry-runs, and implementation patterns from established CS references such as **GeeksforGeeks, Stack Overflow, TutorialsPoint, Javatpoint, CP-Algorithms, USACO Guide**, and language documentation.
- **Do NOT copy-paste raw HTML, verbatim paragraphs, or direct hotlinked image URLs** from external sites. Rewrite explanations, traces, diagrams, and code cleanly so formatting is 100% consistent with `co-th-*` and never breaks from external hotlink blocks.
- For `day_type = 'revision'` days: write a focused synthesis & pattern-recognition cheat sheet covering the preceding days' topics, common pitfalls, complexity comparisons, and how to choose between data structures.
- For `day_type = 'assessment'` days: write a concise pre-contest strategy guide covering time allocation, constraint-to-complexity mapping, debugging checklist, and overflow/corner-case checks relevant to that month's topics.

### Strict Humanization Rules (Zero AI Indicators)
1. **Forbidden Characters & Symbols** (Fail validation if ANY appear outside `<code class="co-th-code">`):
   - **NO em-dashes** (`—` or `&mdash;`)
   - **NO en-dashes** (`–` or `&ndash;`)
   - **NO Unicode checkmarks or decorative symbols** (`✓`, `✔`, `✦`, `🚀`, emojis, etc.)
2. **Forbidden AI Filler Phrasing**:
   - Avoid robotic openings/closings ("Let's dive in", "In today's digital landscape", "Delve into", "Crucial", "Seamless", "In conclusion", "Mastering X is paramount").
   - Write direct, practical engineering prose the way a strong competitive programmer or CS mentor explains a concept: state the intuition, walk through a concrete small input, show clean code, state exact time/space bounds, and point out real bugs (off-by-one, integer overflow, 0-indexing, empty input).

---

## 5. Strict HTML & Single-Class Design System (`co-th-*`)

### Mandatory Tag & Class Rules
1. **ONE CLASS PER TAG ONLY**: Every HTML tag inside `content_html` may have **at most ONE class name** (e.g. `<div class="co-th-card">`). **NEVER** write multiple space-separated classes (`class="co-th-card extra"` is strictly forbidden; the backend sanitizer strips extra classes).
2. **DO NOT wrap in `<div class="co-th-root">`**: `RoadmapDayPage.tsx` already wraps `content_html` inside `<div className="co-th-root">`. Start directly with `<div class="co-th-hero">` or `<h2 class="co-th-h2">`.
3. **USE ONLY RELEVANT ELEMENTS**: Do **not** force every single tag onto every day if it is unnatural. Pick only the elements (`code`, `example`, `complexity`, `svg`, `img`, `table`, `list`, `callout`, `warning`) that genuinely clarify that day's topic!
4. **Allowed Sanitizer Tags**: `div`, `section`, `article`, `h1`..`h6`, `p`, `pre`, `code`, `strong`, `b`, `em`, `i`, `u`, `small`, `mark`, `ul`, `ol`, `li`, `blockquote`, `table`, `thead`, `tbody`, `tr`, `th`, `td`, `figure`, `figcaption`, `img`, `a`, `br`, `hr`, `sup`, `sub`, `var`, `span`, plus inline SVG tags (`svg`, `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `text`, `tspan`, `defs`, `marker`, `linearGradient`, `stop`). Never use `<script>`, `<style>`, `<iframe>`, or `on*` attributes.
5. **Escape `<` and `>` inside text and `<code>`**: Always write `&lt;` and `&gt;` inside `<code class="co-th-code">` and prose (e.g., `vector&lt;int&gt;`, `N &lt;= 10^5`) so the HTML parser never misinterprets generics or comparisons as HTML tags!

### Complete Single-Class Catalog

| HTML Tag | Exact Single Class | When to Use |
| :--- | :--- | :--- |
| `<div>` | `co-th-hero` | Opening summary banner at the top of the lesson |
| `<h2>` | `co-th-h2` | Main section heading |
| `<h3>` | `co-th-h3` | Subsection heading |
| `<p>` | `co-th-lead` | Intro sentence inside `div.co-th-hero` |
| `<p>` | `co-th-p` | Standard body paragraph |
| `<strong>` | `co-th-strong` | Important bold term |
| `<em>` | `co-th-em` | Subtle italic emphasis |
| `<code>` | `co-th-inline-code` | Inline variable, expression, or function name |
| `<blockquote>` | `co-th-callout` | Key insight, invariant, or tip box |
| `<div>` | `co-th-warning` | Common mistake, overflow risk, or edge-case warning |
| `<div>` | `co-th-complexity-row` | Wrapper around time & space boxes |
| `<div>` | `co-th-time-box` | Time complexity card inside `co-th-complexity-row` |
| `<div>` | `co-th-space-box` | Space complexity card inside `co-th-complexity-row` |
| `<span>` | `co-th-metric-label` | Small uppercase label (`Time Complexity`, `Auxiliary Space`) |
| `<span>` | `co-th-notation` | Big-O notation text (`O(N log N)`, `O(1)`) |
| `<div>` | `co-th-code-wrap` | Wrapper around `co-th-code-header` + `co-th-pre` |
| `<div>` | `co-th-code-header` | Language / file title bar above code (e.g., `C++17 Iterative Binary Search`) |
| `<pre>` | `co-th-pre` | Preformatted code container |
| `<code>` | `co-th-code` | Inner code element inside `pre.co-th-pre` |
| `<div>` | `co-th-example` | Worked dry-run example container |
| `<div>` | `co-th-example-title` | Title inside `div.co-th-example` (e.g., `Dry Run on Small Array`) |
| `<div>` | `co-th-io-grid` | 2-column Input / Output grid inside `div.co-th-example` |
| `<pre>` | `co-th-io-box` | Input or Output trace box inside `div.co-th-io-grid` |
| `<div>` | `co-th-grid` | 2-column card layout for comparing two ideas or checklists |
| `<div>` | `co-th-card` | Individual card inside `div.co-th-grid` |
| `<ul>` | `co-th-ul` | Unordered bullet list |
| `<ol>` | `co-th-ol` | Numbered step-by-step algorithm walkthrough |
| `<li>` | `co-th-li` | List item inside `co-th-ul` or `co-th-ol` |
| `<div>` | `co-th-table-wrap` | Scrollable wrapper around `table.co-th-table` |
| `<table>` | `co-th-table` | Comparison or state-transition table |
| `<thead>` | `co-th-thead` | Table head |
| `<tbody>` | `co-th-tbody` | Table body |
| `<tr>` | `co-th-tr` | Table row |
| `<th>` | `co-th-th` | Table header cell |
| `<td>` | `co-th-td` | Table data cell |
| `<div>` | `co-th-diagram` | Wrapper for inline `<svg class="co-th-svg">` + optional caption |
| `<svg>` | `co-th-svg` | Inline vector diagram (`viewBox="0 0 640 ..."` using `currentColor`, `#8b5cf6`, `#2dd4bf`) |
| `<figure>` | `co-th-figure` | Wrapper for R2-hosted `<img class="co-th-img">` + caption |
| `<img>` | `co-th-img` | Responsive image hosted on Cloudflare R2 |
| `<figcaption>` | `co-th-figcaption` | Caption inside `co-th-diagram` or `co-th-figure` |
| `<hr>` | `co-th-hr` | Horizontal section divider |

---

## 6. Visuals: Inline SVG & Cloudflare R2 Image Workflow

1. **Inline SVG First (Preferred for Data Structures & Dry Runs)**:
   - For arrays, two pointers, sliding windows, linked lists, stacks/queues, binary trees, graphs, recursion trees, DP grids, and complexity curves, write a clean, readable inline `<svg class="co-th-svg" viewBox="0 0 640 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="...">` inside `<div class="co-th-diagram">`.
   - Use `currentColor` for neutral strokes/labels so the SVG remains legible in **both Light Mode and Dark Mode**, accented with `#8b5cf6` (violet), `#2dd4bf` (teal), `#34d399` (emerald), and `#f87171` (coral).
2. **Cloudflare R2 Image Workflow (When a Generated Raster Image is Mandatory)**:
   - If a complex visual cannot be cleanly represented as compact inline SVG:
     1. Generate the clean diagram/image locally (PNG or WebP).
     2. Upload to Cloudflare R2 using `boto3` (or AWS SigV4 S3 client) with credentials from `d:\New folder\codeorbit\env.local`:
        - Endpoint: `https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
        - Bucket: `{R2_BUCKET_NAME}`
        - Object key convention: `theory/day-{day_number:03d}/{slug}-fig-{n}.png`
        - Set `ContentType='image/png'` (or `'image/webp'`).
     3. Build public URL: `{R2_PUBLIC_URL.rstrip('/')}/{object_key}`.
     4. **Verify Image URL Before Embedding**: Perform an HTTP `GET` / `HEAD` check on the public URL and confirm status `200` and `image/*` content-type.
     5. Embed inside HTML using:
        ```html
        <figure class="co-th-figure">
          <img class="co-th-img" src="https://..." alt="Descriptive diagram alt text" />
          <figcaption class="co-th-figcaption">Clear explanation of what the diagram shows.</figcaption>
        </figure>
        ```

---

## 7. Sequential Execution, Validation, Excel Tracking & Resume Protocol

Process **one day at a time sequentially (`Day 1 -> Day 2 -> ... -> Day 270`)** — never batch-upload unverified content blindly.

### Step A: Excel Progress Tracker & Automatic Resume
Maintain the tracker workbook at:
- **`d:\New folder\codeorbit\docs\web\theory_upload_tracker.xlsx`** (use `openpyxl`)

#### Required Columns in `theory_upload_tracker.xlsx`:
1. `day_number` (`1..270`)
2. `roadmap_day_id` (`UUID`)
3. `day_type` (`study` / `revision` / `assessment`)
4. `day_title`
5. `topics` (comma-separated topic names)
6. `article_slug`
7. `status` (`pending` | `in_progress` | `verified` | `failed`)
8. `used_svg` (`TRUE` / `FALSE`)
9. `r2_image_urls` (comma-separated URLs or empty)
10. `html_char_length` (`INTEGER`)
11. `db_verified` (`TRUE` / `FALSE`)
12. `updated_at` (ISO-8601 UTC timestamp)
13. `notes` (error details or verification summary)

#### Resume Behavior (Run First Every Session):
1. Query all `270` days from `public.codeorbit_roadmap_days` ordered by `day_number ASC`, along with existing rows in `public.codeorbit_day_theory_articles`.
2. If `theory_upload_tracker.xlsx` does not exist yet, initialize it with all 270 days (`status = 'pending'`, or `'verified'` for any day already verified in DB).
3. If `theory_upload_tracker.xlsx` already exists, reconcile it against live Supabase (`public.codeorbit_day_theory_articles`):
   - Any day where `status == 'verified'` in Excel **AND** the row exists in `public.codeorbit_day_theory_articles` with `length(content_html) > 300` is skipped.
   - Automatically **resume from the lowest `day_number` whose status is not `verified`**.

### Step B: Per-Day Pipeline (Repeat One Day After Another)
For the current `day_number`:
1. **Mark `in_progress`** in `theory_upload_tracker.xlsx` and save the workbook.
2. **Inspect Day Context**: Read the day's `title`, `day_type`, linked `codeorbit_topics`, `codeorbit_resources`, and `codeorbit_problems` so examples and complexity notes directly prepare the student for that day's problems.
3. **Author HTML**: Write original, humanized `content_html` using only relevant single-class `co-th-*` elements.
4. **Local Pre-Upload Verification (Must Pass All Checks)**:
   - Parse HTML with Python `HTMLParser` to ensure well-formed tags and balanced open/close tags.
   - Assert **zero** multi-class attributes: every `class="..."` attribute contains **at most 1 class token**, and every token starts with `co-th-` (and is not `co-th-root`).
   - Assert **zero** forbidden characters (`—`, `–`, `&mdash;`, `&ndash;`, `✓`, `✔`) in prose/headings.
   - Assert every `<img class="co-th-img" src="...">` URL returns HTTP `200`.
   - Pass through `sanitize_theory_html()` (or equivalent allowlist check) and confirm no tags or attributes are unexpectedly stripped.
5. **Upload to Supabase**:
   - Upsert into `public.codeorbit_day_theory_articles` on conflict `(roadmap_day_id, slug)` via Supabase Management SQL API or Service-Role REST API (`is_published = TRUE`).
6. **Post-Upload Live DB Verification**:
   - Query `public.codeorbit_day_theory_articles` back from Supabase for `roadmap_day_id` and confirm:
     - Row exists in Supabase
     - `is_published` is `TRUE`
     - Stored `content_html` length matches what was uploaded
7. **Record & Advance**:
   - Update `theory_upload_tracker.xlsx` row for `day_number` (`status = 'verified'`, `db_verified = TRUE`, `html_char_length`, `used_svg`, `r2_image_urls`, `updated_at`), save the Excel file immediately, and proceed to `day_number + 1`.
   - If any validation or network step fails, log the exact error in `notes`, mark `status = 'failed'`, fix or stop cleanly without corrupting subsequent days.

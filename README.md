# CodeOrbit

**CodeOrbit** is a DSA and Competitive Programming learning management system with a React web workspace, FastAPI backend, Supabase PostgreSQL database, and Chrome/Edge Judge Bridge extension.

## Project Structure

- `web/` - React + TypeScript + Vite web application
- `backend/` - FastAPI backend API (`app/main.py`)
- `extension/` - Chrome/Edge Manifest V3 extension (**CodeOrbit Judge Bridge**) for LeetCode, Codeforces, CSES, and AtCoder login verification, test runs, and submissions
- `db/` - PostgreSQL schema, RLS policies, and curriculum seed SQL scripts
- `docs/` - Architecture, API, schema, and UI documentation

## Quick Start

### 1. Environment Variables
Copy the example env files and fill in your credentials:
- Root `env.local` (see `.env.example`)
- `web/.env.local` (see `web/.env.example`)

### 2. Backend (FastAPI)
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 3. Web Frontend (Vite)
```bash
cd web
npm install
npm run dev
```

### 4. Browser Extension (CodeOrbit Judge Bridge)
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder.
4. Reload your `http://localhost:5173` tab.

### 5. Database
Apply the SQL scripts in `db/` in order (`001_schema.sql` through `006_day_theory_html.sql`) — see `db/README.md` for details.

## Vercel Deployment

Deploy from the repository root with Vercel Services enabled. The root `vercel.json` routes `/api/*` requests to the `backend` service and all other paths to the `web` service. The web service rewrites frontend paths such as `/analytics` to `index.html` so React Router can handle direct visits and refreshes.

Configure these environment variables in the Vercel project:

- Backend: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_JWT_SECRET`
- Web build: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`

Leave `VITE_API_BASE_URL` unset in Vercel so browser requests use the same-origin `/api/v1` route. The Vite development server proxies `/api/*` to the local backend. The backend is public through the `/api/*` rewrite; this static frontend has no server-side runtime to consume service bindings.

The web app loads the Google Tag Manager container `GTM-KNHT6TJ5` and pushes `codeorbit_page_view` events on SPA navigation. In GTM, configure a Google tag with GA4 measurement ID `G-P87M1L85W2`, disable its automatic page view, and add a GA4 Event tag for `page_view` triggered by the `codeorbit_page_view` custom event.

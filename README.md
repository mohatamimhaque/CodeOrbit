# algeX

**algeX** is a cross-platform DSA and Competitive Programming learning management system with a React web workspace, FastAPI backend, Supabase PostgreSQL database, Chrome/Edge Judge Bridge extension, and Android companion app.

## Project Structure

- `web/` — React + TypeScript + Vite web application
- `backend/` — FastAPI backend API (`app/main.py`)
- `extension/` — Chrome/Edge Manifest V3 extension (**algeX Judge Bridge**) for LeetCode, Codeforces, CSES, and AtCoder login verification, test runs, and submissions
- `db/` — PostgreSQL schema, RLS policies, and curriculum seed SQL scripts
- `app/` — Android companion application (Gradle / Java)
- `docs/` — Architecture, API, schema, and UI documentation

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

### 4. Browser Extension (algeX Judge Bridge)
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder.
4. Reload your `http://localhost:5173` tab.

### 5. Database
Apply the SQL scripts in `db/` in order (`001_schema.sql` through `006_day_theory_html.sql`) — see `db/README.md` for details.

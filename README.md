# GrooveBox Backend — Phase 1 Setup

## Prerequisites
- Node.js 18+
- A free Supabase account → https://supabase.com

---

## Step 1 — Supabase Setup

1. Go to https://supabase.com and create a new project
2. Once created, go to **SQL Editor**
3. Copy and paste the contents of `supabase_setup.sql` and run it
4. Go to **Project Settings → API** and copy:
   - `Project URL`
   - `anon public` key
   - `service_role` key (keep this secret!)

---

## Step 2 — Environment Variables

```bash
cp .env.example .env
```

Fill in your `.env` file:
```
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_KEY=your_service_role_key
PORT=3001
FRONTEND_URL=http://localhost:5173
```

---

## Step 3 — Install & Run

```bash
npm install
npm run dev
```

Backend will start on http://localhost:3001

---

## API Endpoints (Phase 1)

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | /api/auth/signup | ❌ | Create account |
| POST | /api/auth/login | ❌ | Login |
| POST | /api/auth/logout | ✅ | Logout |
| POST | /api/auth/refresh | ❌ | Refresh token |
| GET | /api/auth/me | ✅ | Get current user |
| GET | /health | ❌ | Health check |

---

## Test the API

```bash
# Signup
curl -X POST http://localhost:3001/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@test.com","password":"password123","username":"testuser"}'

# Login
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@test.com","password":"password123"}'
```
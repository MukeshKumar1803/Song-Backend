# Song — Backend API

> REST API server powering the **[Song Frontend](https://github.com/MukeshKumar1803/Song-Frontend)** music streaming PWA. Built with Node.js, Express, and Supabase (Auth + PostgreSQL with Row Level Security), featuring a hardened upstream JioSaavn proxy and Spotify playlist parser.

[![Node.js](https://img.shields.io/badge/Node.js-ESM-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth_%26_Postgres-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![Zod](https://img.shields.io/badge/Zod-Validation-3E67B1?style=flat-square)](https://zod.dev/)

> **Frontend Repository:** Looking for the React 19 PWA client? View it at **[MukeshKumar1803/Song-Frontend](https://github.com/MukeshKumar1803/Song-Frontend)**.

---

## Architecture & Security Highlights

- **Authenticated Upstream Proxy** (`src/controllers/saavnController.js`) — Keeps `SAAVN_URL` strictly server-side behind `requireAuth` and per-minute rate limiting instead of exposing upstream music API endpoints in client bundles.
- **Hardened HTTP & Transport Security** (`src/index.js`) — Configured with Helmet (2-year HSTS preload, strict `Content-Security-Policy`, `frameguard: deny`, `noSniff`, `strict-origin-when-cross-origin` referrer policy), explicit `Permissions-Policy`, production HTTPS redirect (`trust proxy`), `10kb` JSON payload limit, and an explicit CORS allowlist.
- **Tiered Rate Limiting** (`src/middleware/rateLimiter.js`) — Applies separate `express-rate-limit` policies for global API traffic, brute-force auth endpoints, token refresh, and music search/proxy routes.
- **Schema Validation & Database RLS** (`src/middleware/validate.js`, `supabase_setup.sql`) — Validates auth inputs with Zod and enforces PostgreSQL Row Level Security alongside an automatic `handle_new_user` trigger that provisions user profiles on signup.
- **Spotify Playlist Metadata Extraction** (`POST /api/saavn/import-spotify`) — Parses public Spotify playlist URLs via `spotify-url-info` and returns normalized track/artist pairs for concurrent client-side matching.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Runtime** | Node.js (ESM) |
| **Framework** | Express 4 |
| **Database & Auth** | Supabase (PostgreSQL + JWT Auth + RLS) |
| **Validation** | Zod |
| **Security** | Helmet, CORS, `express-rate-limit` |
| **Music & Import** | Upstream JioSaavn API (`SAAVN_URL`), `spotify-url-info`, `node-fetch` |
| **Dev Tooling** | Nodemon, dotenv |

---

## Project Structure

```text
backend/
├── src/
│   ├── index.js                  # Express app, security headers, CORS, rate limiters & routes
│   ├── config/
│   │   └── supabase.js           # Supabase public & admin (service-key) clients
│   ├── controllers/
│   │   ├── authController.js     # signup, login, logout, refresh, me
│   │   ├── libraryController.js  # liked songs, playlists, listening history
│   │   └── saavnController.js    # authenticated Saavn proxy & Spotify playlist parser
│   ├── middleware/
│   │   ├── auth.js               # requireAuth — Supabase JWT verification
│   │   ├── rateLimiter.js        # apiLimiter, authLimiter, refreshLimiter, musicLimiter
│   │   └── validate.js           # Zod request-body validation middleware & schemas
│   └── routes/
│       ├── auth.js               # /api/auth/*
│       ├── library.js            # /api/library/*
│       └── saavn.js              # /api/saavn/*
├── supabase_setup.sql            # PostgreSQL tables, RLS policies & signup trigger
└── package.json
```

---

## API Reference

All API routes are mounted under `/api` and covered by the global rate limiter. Protected endpoints require an `Authorization: Bearer <access_token>` header.

### Health

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Returns `{ status: "ok", timestamp }` |

### Auth — `/api/auth`

| Method | Path | Auth | Limiter | Description |
| --- | --- | --- | --- | --- |
| `POST` | `/signup` | No | `authLimiter` | Create account (`email`, `password`, `username`), validated by Zod |
| `POST` | `/login` | No | `authLimiter` | Sign in and return `access_token` + `refresh_token` |
| `POST` | `/refresh` | No | `refreshLimiter` | Exchange a `refresh_token` for fresh tokens |
| `POST` | `/logout` | Yes | `apiLimiter` | Invalidate the current user session |
| `GET` | `/me` | Yes | `apiLimiter` | Return the authenticated user profile |

### Library — `/api/library`

All library routes require authentication (`requireAuth`).

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/liked` | Fetch all liked songs for the current user |
| `POST` | `/liked` | Upsert a liked song (`saavn_id`, `title`, `artist`, `thumbnail_url`, `duration_seconds`) |
| `DELETE` | `/liked/:songId` | Remove a song from liked songs |
| `GET` | `/liked/:songId` | Check if a song is liked (`{ liked: boolean }`) |
| `GET` | `/playlists` | List all user playlists |
| `POST` | `/playlists` | Create a playlist (`name`, `description`) — capped at 50 per user |
| `DELETE` | `/playlists/:id` | Delete a user-owned playlist |
| `GET` | `/playlists/:id/songs` | Fetch playlist tracks ordered by `position` |
| `POST` | `/playlists/:id/songs` | Add a song to a playlist — capped at 500 songs per playlist |
| `DELETE` | `/playlists/:id/songs/:songId` | Remove a song from a playlist |
| `POST` | `/history` | Record played song — automatically trims history to the latest 100 entries |
| `GET` | `/history` | Fetch the 50 most recent played songs |

### Saavn & Import — `/api/saavn`

All routes require authentication (`requireAuth`) and `musicLimiter`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/songs/:id` | Fetch full song details by Saavn ID |
| `GET` | `/songs/:id/suggestions` | Fetch related songs (`?limit=`, `?stationId=`) |
| `GET` | `/search/songs` | Search songs (`?query=`, `?limit=`) |
| `GET` | `/search/artists` | Search artists (`?query=`, `?limit=`) |
| `GET` | `/search/playlists` | Search playlists (`?query=`, `?limit=`) |
| `GET` | `/playlists/:id` | Fetch a Saavn playlist by ID |
| `GET` | `/artists/:id/songs` | Fetch an artist's songs (`?limit=`) |
| `POST` | `/import-spotify` | Parse track titles and artists from a public Spotify playlist `{ url }` |

---

## Rate Limiting & Middleware

| Limiter | Window | Max Requests | Scope |
| --- | --- | --- | --- |
| `apiLimiter` | 15 min | 200 | All `/api/*` routes |
| `authLimiter` | 15 min | 10 | `/api/auth/signup`, `/api/auth/login` |
| `refreshLimiter` | 15 min | 30 | `/api/auth/refresh` |
| `musicLimiter` | 1 min | 30 | All `/api/saavn/*` routes |

---

## Database Setup (Supabase)

Run `supabase_setup.sql` in the Supabase SQL Editor to provision:

- **Tables:** `profiles`, `playlists`, `playlist_songs`, `liked_songs`, `listening_history`
- **Row Level Security (RLS):** Enabled across all tables so users can only manage their own data (public playlists remain readable when `is_public = true`)
- **Trigger:** `on_auth_user_created` (`handle_new_user()`) automatically inserts a profile row when a new user signs up

---

## Environment Variables

Create a `.env` file in the backend root:

```env
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_KEY=your-service-role-key

# Upstream JioSaavn API URL (kept server-side only)
SAAVN_URL=https://your-saavn-instance.example.com

# Server configuration
PORT=3001
NODE_ENV=development
```

> `SUPABASE_SERVICE_KEY` is only used server-side by the admin client and must never be exposed to browsers.

---

## Running Locally

```bash
# 1. Clone the repository
git clone https://github.com/MukeshKumar1803/Song-Backend.git
cd Song-Backend

# 2. Install dependencies
npm install

# 3. Start development server with hot reload (http://localhost:3001)
npm run dev

# Or run in production mode
npm start
```

### CORS & Deployment

`src/index.js` allows credentialed requests from `http://localhost:5173` and `https://song-frontend.pages.dev` (`GET`, `POST`, `PUT`, `DELETE`, `PATCH`). In production (`NODE_ENV=production`), requests with `x-forwarded-proto !== "https"` are redirected to HTTPS (`301`), making it ready for Render or similar PaaS hosts.

---

## Related Repositories

- **Frontend PWA:** [github.com/MukeshKumar1803/Song-Frontend](https://github.com/MukeshKumar1803/Song-Frontend)
- **Backend API (this repo):** [github.com/MukeshKumar1803/Song-Backend](https://github.com/MukeshKumar1803/Song-Backend)

---

## Disclaimer

This project is built **strictly for educational purposes** as a personal learning exercise in API security, authentication flows, and database design. It is not intended for commercial use or distribution.

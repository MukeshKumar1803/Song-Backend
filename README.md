# GrooveBox — Backend

REST API server for the GrooveBox music player. Built with **Node.js + Express**, backed by **Supabase** for auth and data persistence, and **JioSaavn** as the music source.

> ⚠️ **Educational project.** This backend is for personal/learning use only and is not intended for commercial deployment.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js (ESM) |
| Framework | Express 4 |
| Database & Auth | Supabase (PostgreSQL + Auth) |
| Music API | JioSaavn (self-hosted instance via `SAAVN_URL`) |
| Spotify Import | `spotify-url-info` — extracts track metadata from public playlists |
| Validation | Zod |
| Security | Helmet · CORS · express-rate-limit |
| Dev server | Nodemon |

---

## Project Structure

```
backend/
├── src/
│   ├── index.js                  # Entry point — Express app, middleware, route mounting
│   ├── config/
│   │   └── supabase.js           # Supabase client + admin client
│   ├── controllers/
│   │   ├── authController.js     # signup, login, logout, refresh, me
│   │   ├── libraryController.js  # liked songs, playlists, history
│   │   └── saavnController.js    # Saavn proxy + Spotify import
│   ├── middleware/
│   │   ├── auth.js               # requireAuth — JWT verification via Supabase
│   │   ├── rateLimiter.js        # apiLimiter, authLimiter, musicLimiter
│   │   └── validate.js           # Zod schema validation middleware
│   └── routes/
│       ├── auth.js               # /api/auth/*
│       ├── library.js            # /api/library/*
│       └── saavn.js              # /api/saavn/*
├── supabase_setup.sql            # Full DB schema + RLS policies
├── package.json
└── .env                          # Environment variables (not committed)
```

---

## API Reference

All routes are prefixed with `/api`. Protected routes require an `Authorization: Bearer <access_token>` header.

### Auth — `/api/auth`

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/signup` | ✗ | Create a new account (email, password, username) |
| `POST` | `/login` | ✗ | Sign in — returns `access_token` + `refresh_token` |
| `POST` | `/refresh` | ✗ | Exchange a refresh token for new tokens |
| `POST` | `/logout` | ✓ | Invalidate the current session |
| `GET` | `/me` | ✓ | Return the authenticated user's profile |

**Rate limit:** 10 requests / 15 min per IP on all auth routes (brute-force protection).

---

### Library — `/api/library`

All library routes require authentication.

#### Liked Songs

| Method | Path | Description |
|---|---|---|
| `GET` | `/liked` | Get all liked songs for the current user |
| `POST` | `/liked` | Like a song (`saavn_id`, `title`, `artist`, `thumbnail_url`, `duration_seconds`) |
| `DELETE` | `/liked/:songId` | Unlike a song |
| `GET` | `/liked/:songId` | Check if a specific song is liked → `{ liked: bool }` |

#### Playlists

| Method | Path | Description |
|---|---|---|
| `GET` | `/playlists` | Get all playlists (with song count) |
| `POST` | `/playlists` | Create a playlist (`name`, `description`) — max 50 per user |
| `DELETE` | `/playlists/:id` | Delete a playlist |
| `GET` | `/playlists/:id/songs` | Get songs in a playlist (ordered by position) |
| `POST` | `/playlists/:id/songs` | Add a song to a playlist — max 500 songs |
| `DELETE` | `/playlists/:id/songs/:songId` | Remove a song from a playlist |

#### History

| Method | Path | Description |
|---|---|---|
| `POST` | `/history` | Record a played song — auto-trims to last 100 entries |
| `GET` | `/history` | Get the last 50 played songs |

---

### Saavn — `/api/saavn`

All Saavn routes require authentication and are subject to the music rate limiter (30 req / min).

#### Songs

| Method | Path | Description |
|---|---|---|
| `GET` | `/songs/:id` | Get full song details by Saavn song ID |
| `GET` | `/songs/:id/suggestions` | Get song suggestions (`?limit=`, `?stationId=`) |

#### Search

| Method | Path | Description |
|---|---|---|
| `GET` | `/search/songs` | Search songs (`?query=`, `?limit=`) |
| `GET` | `/search/artists` | Search artists (`?query=`, `?limit=`) |
| `GET` | `/search/playlists` | Search playlists (`?query=`, `?limit=`) |

#### Playlists & Artists

| Method | Path | Description |
|---|---|---|
| `GET` | `/playlists/:id` | Get a Saavn playlist by ID |
| `GET` | `/artists/:id/songs` | Get songs by a Saavn artist (`?limit=`) |

#### Spotify Import

| Method | Path | Description |
|---|---|---|
| `POST` | `/import-spotify` | Extracts track names & artists from a public Spotify playlist URL. The frontend then matches each track to Saavn independently. Body: `{ url }` |

---

## Middleware

### `requireAuth`
Reads the `Authorization: Bearer <token>` header and verifies it with Supabase. Attaches `req.user` and `req.token` for downstream handlers. Returns `401` if the token is missing, invalid, or expired.

### Rate Limiters
Three tiers, all using `express-rate-limit`:

| Limiter | Window | Max Requests | Applied To |
|---|---|---|---|
| `apiLimiter` | 15 min | 200 | All `/api/*` routes globally |
| `authLimiter` | 15 min | 10 | Auth routes (signup, login, refresh) |
| `musicLimiter` | 1 min | 30 | All `/api/saavn/*` routes |

### `validate(schema)`
Zod-powered body validation. Sanitises and type-checks request bodies before they reach controllers. Schemas defined for `signup` and `login`.

---

## Database Schema (Supabase / PostgreSQL)

Run `supabase_setup.sql` in your Supabase SQL editor to create all tables, enable RLS, and install triggers.

### Tables

| Table | Description |
|---|---|
| `profiles` | One row per user — `id` (FK → `auth.users`), `username`, `email`, `avatar_url` |
| `playlists` | User-created playlists — `user_id`, `name`, `description`, `is_public` |
| `playlist_songs` | Songs inside playlists — `saavn_id`, `title`, `artist`, `position` |
| `liked_songs` | Liked songs per user — unique on `(user_id, saavn_id)` |
| `listening_history` | Play history per user — capped at 100 rows |

### Row Level Security (RLS)
RLS is enabled on all tables. Each user can only read and write their own rows. Public playlists (`is_public = true`) are additionally readable by everyone.

### Auto-profile Trigger
A `handle_new_user` PostgreSQL trigger fires on `auth.users` insert and automatically creates a matching row in `profiles` using the `username` from signup metadata.

---

## Environment Variables

Create a `.env` file in the backend root:

```env
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# JioSaavn self-hosted API instance URL
SAAVN_URL=https://your-saavn-instance.com

# Server port (optional, defaults to 3001)
PORT=3001
```

> `SUPABASE_SERVICE_ROLE_KEY` is used only server-side (admin client) for operations that bypass RLS. It is never exposed to the client.

---

## Running Locally

```bash
# Install dependencies
npm install

# Start dev server with hot reload
npm run dev

# Start production server
npm start
```

The server starts on `http://localhost:3001` by default.

### Health Check

```
GET /health
→ { "status": "ok", "timestamp": "..." }
```

---

## CORS

Allowed origins are explicitly whitelisted in `index.js`:

- `http://localhost:5173` (local frontend dev)
- `https://song-frontend.pages.dev` (production frontend)

Credentials are enabled. Methods allowed: `GET`, `POST`, `PUT`, `DELETE`, `PATCH`.

---

## Deployment

The backend is designed to deploy on **Render** (free tier). Set all environment variables in the Render dashboard under *Environment*. The start command is `node src/index.js`.
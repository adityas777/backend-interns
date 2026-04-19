# Waygood Backend Assignment — Aditya Singh

This is my completed submission for the Waygood backend engineering assignment. I built on top of the provided starter template and implemented all required features from scratch.

---

## What I Built

The starter had several controllers throwing `501 Not Implemented`. Here is exactly what I completed:

### 1. Authentication (`src/controllers/authController.js`)

The starter had empty stubs for all three auth endpoints. I implemented:

- `POST /api/auth/register` — validates required fields, checks for duplicate email (409), hashes password via bcrypt, creates the user, returns a signed JWT
- `POST /api/auth/login` — looks up user by email, compares password using `student.comparePassword()`, returns JWT on success, generic 401 on failure (no email enumeration)
- `GET /api/auth/me` — protected by `requireAuth` middleware, returns the authenticated user without the password field

### 2. Application Workflow (`src/controllers/applicationController.js`)

The starter had `createApplication` and `updateApplicationStatus` both throwing 501. I implemented:

- `POST /api/applications` — requires JWT, validates `programId` and `intake`, checks for a duplicate application (same student + program + intake = 409), creates the application with an initial `draft` timeline entry
- `PATCH /api/applications/:id/status` — requires JWT, enforces transition rules from `config/constants.js`, appends a timestamped entry to the `timeline` array on every change. Counselors can update any application; students can only update their own (403 otherwise)

Valid status flow:
```
draft → submitted → under-review → offer-received → visa-processing → enrolled
                ↘              ↘               ↘                ↘
             rejected       rejected         rejected          rejected
```

### 3. Recommendation Engine (`src/services/recommendationService.js`)

The starter had a JavaScript scoring loop that fetched programs into memory and scored them in Node. I replaced this entirely with a MongoDB aggregation pipeline:

- Stage 1: `$match` on `targetCountries` — uses the compound index `(country, degreeLevel, field, tuitionFeeUsd)`
- Stage 2: `$addFields` to compute signal scores — country match (35pts), field alignment (30pts, case-insensitive regex), within budget (20pts), preferred intake (10pts), IELTS sufficient (5pts)
- Stage 3: sum `matchScore`
- Stage 4: drop zero-score results
- Stage 5: sort by score desc, tuition asc as tiebreaker
- Stage 6: limit to top 5
- Stage 7: `$lookup` to join university details
- Stage 8: `$project` output with a `reasons` array explaining each match

### 4. Rate Limiting (`src/middleware/rateLimiter.js`)

Added `express-rate-limit` with two tiers:

- Auth routes (`/api/auth`): 10 requests per 15 minutes per IP
- All API routes (`/api/`): 200 requests per minute per IP

Rate limiting is skipped automatically when `NODE_ENV=test`.

### 5. Route Protection (`src/routes/applicationRoutes.js`)

Added `requireAuth` to `POST /api/applications` and `PATCH /api/applications/:id/status`.

### 6. Tests (`src/tests/`)

17 tests across two files using Jest and Supertest:

`auth.test.js` (9 tests):
- Register creates user and returns JWT
- Register rejects duplicate email with 409
- Register rejects missing fields with 400
- Login returns JWT on valid credentials
- Login rejects wrong password with 401
- Login rejects unknown email with 401
- GET /me returns profile without password field
- GET /me returns 401 without token
- GET /me returns 401 with tampered token

`applications.test.js` (8 tests):
- Create application returns 201 with draft status and timeline
- Duplicate application returns 409
- Missing programId returns 400
- No auth token returns 401
- Non-existent program returns 404
- Valid transition (draft to submitted) updates status and appends timeline entry
- Invalid transition (draft to enrolled) returns 422
- Non-existent application returns 404

---

## Setup

### Prerequisites

- Node.js >= 18
- MongoDB running on `localhost:27017`

### Backend

```bash
cd backend
npm install
copy .env.example .env
npm run seed
npm run dev
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### Tests

```bash
cd backend
npm test
```

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `4000` | API port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/waygood-evaluation` | Database connection |
| `JWT_SECRET` | `dev-secret` | Change in production |
| `JWT_EXPIRES_IN` | `1d` | Token expiry |
| `CACHE_TTL_SECONDS` | `300` | In-memory cache TTL (seconds) |

---

## Seeded Credentials

| Email | Password | Role |
|---|---|---|
| `aarav@example.com` | `Candidate123!` | student |
| `sara@example.com` | `Candidate123!` | student |
| `counselor@example.com` | `Candidate123!` | counselor |

---

## API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Register, returns JWT |
| POST | `/api/auth/login` | — | Login, returns JWT |
| GET | `/api/auth/me` | Bearer | Own profile |
| GET | `/api/universities` | — | List with filters and pagination |
| GET | `/api/universities/popular` | — | Top 6 by popularity (cached) |
| GET | `/api/programs` | — | List with filters and pagination |
| GET | `/api/recommendations/:studentId` | — | Top 5 matched programs via aggregation |
| GET | `/api/applications` | — | List applications |
| POST | `/api/applications` | Bearer | Create application |
| PATCH | `/api/applications/:id/status` | Bearer | Update status with timeline |
| GET | `/api/dashboard/overview` | — | Aggregated stats (cached) |

---

## Key Decisions

**Why aggregation instead of JS scoring?**
The starter fetched up to 25 programs into Node memory and scored them in JavaScript. My pipeline does the same work inside MongoDB, uses the existing compound index for the initial filter, and avoids hydrating documents just to discard most of them.

**Why generic 401 on login failure?**
Same error for wrong password and unknown email prevents email enumeration attacks.

**Why is GET /api/applications open?**
Counselors need to list all applications without being tied to a student ID. In production this would be role-gated.

**Caching**
Popular universities and dashboard overview use the in-memory `MemoryCacheService` with a 5-minute TTL. The interface matches a Redis client so swapping it in production is a one-line change.

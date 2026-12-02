# Task API — Supabase Authentication (A4)

A Node.js and Express REST API that combines Supabase email/password authentication with PostgreSQL-backed task management. Supabase issues JWT access tokens; protected routes verify tokens with Supabase before returning user data.

## Features

- Email/password signup and login through Supabase Auth.
- Bearer-token middleware validates access tokens with `supabase.auth.getUser(token)`.
- Protected profile and dashboard endpoints plus a public information endpoint.
- Swagger UI with HTTP Bearer/JWT authorization at `/docs`.
- PostgreSQL-backed task CRUD retained from the earlier CRUD assignment.
- Docker Compose starts the API and PostgreSQL services.
- Local `.env` files are ignored; `.env.example` contains placeholders only.

## Requirements

- Node.js 22+ and npm for running the tests locally
- Docker Desktop with Docker Compose
- A Supabase project

## Supabase setup

1. Create a Supabase project.
2. In **Project Settings → API Keys**, copy the Project URL and the public anon/publishable key. Do not use a service-role or secret key.
3. For this practice assignment, turn off **Confirm email** under **Authentication → Sign In / Providers → Email** so a test account can log in immediately. In production, email confirmation should normally remain enabled.
4. Create a local environment file:

```powershell
Copy-Item .env.example .env
```

Set the values in `.env`:

```env
DATABASE_URL=postgres://postgres:dev@localhost:5432/tasks
POSTGRES_PASSWORD=dev
PORT=3000
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_KEY=your_public_anon_or_publishable_key
```

Never commit `.env`. The example file contains placeholders and is safe to publish.

## Run the project

From the project folder, build and start the API and database:

```powershell
docker compose up --build
```

The API listens on `http://localhost:3000`. Keep the terminal running while testing. Stop it with `Ctrl+C`; `docker compose down` stops containers without deleting the named database volume. Do not add `-v` unless you intend to delete the database volume.

Useful URLs:

- Health: http://localhost:3000/health
- Swagger UI: http://localhost:3000/docs
- Public information: http://localhost:3000/public/info

## Authentication endpoints

| Method | Endpoint | Purpose | Authentication |
|---|---|---|---|
| POST | `/auth/signup` | Create a Supabase user | None |
| POST | `/auth/login` | Verify credentials and return JWT tokens | None |
| POST | `/auth/logout` | End the caller’s current Supabase session | Bearer token |
| GET | `/protected/profile` | Return the verified user's profile | Bearer token |
| GET | `/protected/dashboard` | Return protected dashboard data | Bearer token |
| GET | `/public/info` | Return public welcome information | None |

### Swagger authentication flow

1. Execute `POST /auth/signup` with an email and password.
2. Execute `POST /auth/login` using the same credentials.
3. Copy the `access_token` value from the login response.
4. Click **Authorize** in Swagger UI and paste only the token value. Swagger adds the `Bearer` prefix.
5. Execute `GET /protected/profile`. A valid token returns `200`; a missing or invalid token returns `401`.
6. Execute `POST /auth/logout` with the bearer token.

Expected successful status codes: signup `201`, login `200`, protected profile `200`, logout `204`.

### Logout behavior

The middleware verifies the bearer token. The logout handler passes that same token to Supabase with local scope and returns `204` once Supabase accepts the request. The client should discard both tokens. Logout revokes the session’s ability to refresh. An existing access token can remain valid until expiry.

## Swagger screenshot

![Swagger UI showing the protected profile URL and its 401 response](screenshots/swagger-auth.png)

This crop from an earlier W4 Swagger run shows `401` for an invalid token. To check the successful path against your own project, follow the Swagger steps above. When capturing the `200` response, keep the curl Authorization header, account ID and email out of the screenshot.

## Existing PostgreSQL task API

| Method | Endpoint | Purpose | Success |
|---|---|---|---|
| GET | `/tasks` | List tasks; supports `done` and `search` filters | 200 |
| GET | `/tasks/:id` | Get one task | 200 |
| POST | `/tasks` | Create a task | 201 |
| PUT | `/tasks/:id` | Update a task | 200 |
| DELETE | `/tasks/:id` | Delete a task | 204 |
| GET | `/stats` | Get task counts | 200 |
| POST | `/reset` | Restore sample tasks | 200 |

## Tests

```powershell
npm ci
npm test
```

The auth tests exercise the Express routes with a local test double for the Supabase SDK. They check the caller’s token and logout scope, successful and failed responses, and whether protected routes reject invalid requests.

The PostgreSQL CRUD test requires a disposable database in `TEST_DATABASE_URL`. It clears the tasks table in that database. Without this setting it is skipped.

With the API running and email confirmation turned off for this practice project, run the live curl checks using a fresh test email you control. The script creates a test account, checks the signup, login, public and protected routes, and logs the account out. Tokens and passwords stay out of the output.

```powershell
node scripts/check-live.js your-fresh-test-email@example.com
```

## Capture the live Swagger result on Windows

Put your practice project's `.env` beside `compose.yaml` and start Docker Desktop. Double-click `Verify-Live.bat` and enter a fresh test email you control. The verifier starts the stack, runs the curl flow, then uses Microsoft Edge to log in again through Swagger, authorize and execute the protected profile request. It saves `screenshots/protected-profile.png` only after receiving the expected verified identity and HTTP 200, and signs out. It masks sensitive values, updates the README, and builds `AUTH-LOGIN-Verified.zip` containing the successful screenshot. Python 3.10+, Node.js 22+, curl and Edge are required. On first run it installs Playwright into a temporary virtual environment.

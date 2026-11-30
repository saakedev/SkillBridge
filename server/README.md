# SkillBridge authenticated API

This server subtree contains the recovered Express and Prisma API. Production starts the compiled authenticated server. The frontend and deployment configuration live outside this subtree.

## Install and run

Use Node.js 22 or newer, npm, and PostgreSQL. The test suite uses a disposable PostgreSQL 16.16 instance. The lockfile pins the exact npm dependency tree.

~~~sh
cd server
npm ci
npm run build
npm run db:validate
npm run db:migrate
npm start
~~~

Supply configuration through the service's environment. Keep credentials in the service secret store and keep production database migration privileges separate from the long-running API. Run migrations explicitly before startup. The server checks that it can reach PostgreSQL and query the authentication tables before binding its listener. The public GET /health endpoint reports process liveness.

| Variable | Production configuration |
| --- | --- |
| NODE_ENV | Set to production. An unset value also applies production validation. |
| HOST | Required loopback listener IP, 127.0.0.1 or ::1. The HTTPS reverse proxy runs on the same machine. |
| PORT | Required TCP port from 1 to 65535. |
| TRUST_LOOPBACK_PROXY | Set to true in production. The trusted local proxy must terminate HTTPS and overwrite forwarding headers. The production API rejects non-HTTPS requests. |
| FRONTEND_URL | Required HTTPS origin with no path, query, fragment, or credentials, such as https://app.example.test. CORS and browser exchange use this exact origin. |
| GITHUB_CALLBACK_URL | Required HTTPS public API URL ending in /api/auth/github/callback. Register that exact URL on the GitHub OAuth App. |
| GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET | Required GitHub OAuth App client credentials. |
| JWT_SECRET and JWT_REFRESH_SECRET | Two independently generated 32-byte random values, each encoded as exactly 64 hexadecimal characters. Store them separately and use the same pair across API instances. |
| DATABASE_URL | Required PostgreSQL connection URI with user, host, and database. Non-loopback production URLs require sslmode=require and sslaccept=strict. |

For local development, set NODE_ENV to development. The listener defaults to 127.0.0.1:3001. Use the same loopback hostname for the frontend and API and register the local callback with a separate OAuth app when exercising real GitHub. HTTP public URLs are accepted only on loopback in development or test mode.

Keep the public frontend and API on the same site so the browser will send the HttpOnly exchange cookie. Serving both via one HTTPS origin is also supported. Configure proxy access logs and tracing to omit OAuth callback query strings, request bodies, Authorization and Cookie headers, and Set-Cookie response headers.

## Auth and legacy clients

1. Navigate the browser to GET /api/auth/github. The API creates a short-lived, single-use, browser-bound OAuth state, then redirects to GitHub with PKCE S256.
2. The GitHub callback consumes the state before contacting GitHub. On success it sends a 60-second, one-time HttpOnly exchange cookie and redirects to the frontend's /auth/callback with a clean URL.
3. From that page, POST to /api/auth/exchange with credentials: 'include'. Use the configured frontend origin. A successful response returns accessToken, refreshToken, and user as JSON. Keep access tokens in memory where possible and avoid logging either token.
4. Use Authorization: Bearer for protected HTTP routes. Access tokens last 15 minutes. POST /api/auth/refresh with the current refreshToken in JSON and replace both tokens after each successful rotation. Serialize refresh requests. Refresh tokens expire after seven days and a successful rotation starts a new seven-day window.
5. POST /api/auth/logout with an access token. An optional legacy refreshToken field selects the authenticated session for logout. Omit that field to end all sessions for the authenticated user.

The authenticated React app under src/ now follows this exchange flow. Set `REACT_APP_AUTH_API_ORIGIN` at build time to the API origin without a path. The browser permits HTTPS origins and HTTP loopback origins. An unset or invalid origin disables sign-in. The public static `v2/` app requires no auth configuration. The access token is held in memory. The rotating refresh token is kept in origin-scoped `sessionStorage` so the same tab can reload, and is cleared on sign-out or rejected renewal. The dashboard uses the profile returned by `/api/auth/me` to choose onboarding or the dashboard. Auth API requests stay on the configured API origin. The server retains the authenticated /me, /refresh, /logout and user, profile, skill, dashboard, and MCP routes. The /me response includes profile, skills, and user identity fields. Previous demo credentials and JWTs are invalid. The recovered MCP routes still return local fixture results. Private GitHub repository activity, legacy profile preferences, full account export, and roadmap progress writes require backend support beyond this auth integration.

## Existing PostgreSQL installations

For a fresh database, run npm run db:migrate. For a database previously initialized from the recovered Prisma schema using db push, first confirm its schema matches the recovered baseline migration and back up the database. Only then mark the baseline as applied and run the new migration:

~~~sh
npx prisma migrate resolve --applied 20250701000000_recovered_baseline
npm run db:migrate
~~~

The hardening migration revokes existing sessions and replaces plaintext refresh storage with hashes. Users, profiles, skills, and other product data remain in place. Users sign in again after the migration. Installations with other migration histories require a schema review before either command.

## Synthetic tests

Run npm test from this directory. It builds the real server, starts disposable PostgreSQL on loopback, applies the migrations, and exercises auth and protected API routes with synthetic records and a stubbed GitHub HTTP adapter. It needs the embedded PostgreSQL binaries for the host OS and a writable temporary directory. No external database or GitHub credentials are required. Set SKILLBRIDGE_TEST_CHROME to a Chrome executable to also inspect the real production entry point in headless Chrome against the fixture database. The test suite does not verify live GitHub OAuth, production cookie delivery, proxy logging, or external MCP services.

### Browser OAuth regression checks

From the repository root, run the browser client tests with:

~~~sh
npm ci
npm test -- --watchAll=false --runInBand --runTestsByPath src/__tests__/browser-auth.test.tsx
~~~

For the full Chrome check, install the existing browser test runner with npm ci --prefix v2/tests and the server dependencies with npm ci --prefix server. Build the React app for a free loopback port, then run the server suite with that same origin and a local Chrome executable. For example, in PowerShell:

~~~powershell
$env:REACT_APP_AUTH_API_ORIGIN = 'http://127.0.0.1:43139'
npm run build
$env:SKILLBRIDGE_TEST_BROWSER_ORIGIN = $env:REACT_APP_AUTH_API_ORIGIN
$env:SKILLBRIDGE_TEST_CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
npm test --prefix server
~~~

The Chrome test serves only the compiled local build. It stubs the OAuth provider, uses real one-time cookies and disposable PostgreSQL, and blocks browser requests to other origins. It checks clean callback URLs, exchange replay rejection, refresh on reload, and server session revocation on logout. Its loopback transport does not substitute for staging validation of the HTTPS proxy, Secure cookies, or live GitHub OAuth.

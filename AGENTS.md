# TV Tracker - Agent Instructions

## Project Overview

This is a personal TV show tracking web application. Users can search for TV shows (via TVMaze API), add them to their watchlist, and mark episodes as watched. The application includes authentication and statistics visualization with Recharts.

**Architecture**: Full-stack React Router SSR application - previously known as Remix.run

- **Frontend**: React Router v7 with SSR, Tailwind CSS v4, TypeScript
- **Backend**: React Router server functions, Prisma ORM, PostgreSQL
- **External APIs**: TVMaze API for show/episode data
- **Testing**: Vitest (unit), Playwright (E2E), React Testing Library
- **Runtime**: Node.js 24+

Use context7 for framework/library documentation.

## Development Setup & Build Process

### Prerequisites

- **vp** (Vite+): Install globally via `curl -fsSL https://vite.plus | bash`
- **Docker**: Required for E2E tests and local PostgreSQL

**Important**: This project uses Vite+ (`vp`). Always use `vp install` for installation. Only use `vp add <package>` when explicitly adding new dependencies.

### Initial Setup (Required Order)

```bash
# Always install dependencies first
vp install

# Start development dependencies (PostgreSQL in Docker)
vp run dev:deps     # Required before setup - starts PostgreSQL container

# Database setup (requires DATABASE_URL in .env)
cp .env.example .env  # Configure DATABASE_URL first
vp run setup        # Generates Prisma client, pushes schema, seeds DB

# For E2E tests (optional, requires Docker)
vp exec playwright install
```

**Critical**:

- Always run `vp run dev:deps` before `vp run setup` to start the PostgreSQL database container
- Always run `vp run setup` after `vp install` but before any development or testing. This is essential for Prisma client generation and database initialization
- If `vp run setup` fails with "Can't reach database server", run `vp run dev:deps` first
- Never force-push to the database

**Development dependencies management**:

- Start: `vp run dev:deps` (starts PostgreSQL in Docker)
- Stop: `vp run dev:deps:stop` (stops the containers)

### Environment Configuration

Create `.env` file from `.env.example`:

- `DATABASE_URL`: PostgreSQL connection string (required)
- `SESSION_SECRET`: Session encryption key (required)
- `RP_NAME`, `RP_ID`, `RP_ORIGIN`: Passkey relying party, also used as the origin of links in emails. Read them only through `getRelyingPartyConfig()` in `app/config.server.ts`. Outside production they default to `localhost` and `http://localhost:5173`; in production `RP_ID` and `RP_ORIGIN` are required. `entry.server.tsx` validates them when the server starts: `RP_ORIGIN` must be a bare origin, using https unless it is localhost, and `RP_ID` must be its hostname or a parent domain of it
- `SENTRY_ENVIRONMENT`: Environment name reported to Sentry (optional, defaults to `NODE_ENV`). Set it per environment on Vercel, because previews also run with `NODE_ENV=production`; CI uses `ci`. Read it only through `getSentryEnvironment()` in `app/config.server.ts`. The root layout renders it as `data-sentry-environment` on `<html>`, where `entry.client.tsx` reads it, so server and client report the same name
- `SENTRY_TRACES_SAMPLE_RATE`: Share of requests and page loads traced by Sentry, from `0` to `1` (optional, defaults to `1`, also for invalid values). Read it only through `getSentryTracesSampleRate()` in `app/config.server.ts`. It reaches the client as `data-sentry-traces-sample-rate` on `<html>`, like the environment name
- SMTP settings (optional, for email features)
- Feature flags: Handled through flipt.io, using the `app/flags.server.ts` file. The environment is set in the `FLIPT_ENVIRONMENT` variable. An empty string means everything is enabled.

Never override an already existing `.env` file.

### Feature Flags

This project uses [flipt.io](https://flipt.io) for feature flag management, enabling gradual rollouts and A/B testing.

#### Checking Flags in Code

**In loaders/actions:** pass the user ID, or `undefined` for a logged-out visitor. Flipt uses it as the entity ID. `flags.server.ts` doesn't import the session module, so scripts can load it without `SESSION_SECRET`.

```typescript
export async function loader({ request }: LoaderFunctionArgs) {
  const userId = await getUserId(request);
  const isSearchEnabled = await evaluateBoolean(FLAGS.SEARCH, userId);
}
```

**In scripts:**

```typescript
const shouldFetchFromSource = await evaluateBooleanFromScripts(
  FLAGS.FETCH_FROM_SOURCE
);
```

**For variant flags (A/B testing):**

```typescript
const variant = await evaluateVariant("experimental-feature", userId);
```

`evaluateVariant` returns the key of the matching variant, or `null` when no variant matches, flipt.io is unreachable or `FLIPT_ENVIRONMENT` is empty. Treat `null` as the control group.

#### Flag Names

Boolean flags must be listed in `FLAGS`, and the `Flag` type makes TypeScript require a default for each one in `DEFAULT_FLAG_VALUES`. Add new flags to `app/__mocks__/flags.server.ts` too. The values in `FLAGS` are the keys configured in flipt.io, so changing one needs the same change there first. Two of them are easy to misread:

- `MAINTENANCE_MODE_DISABLED` is inverted, because an empty `FLIPT_ENVIRONMENT` turns flags on: `true` means the app is available
- `ARCHIVE` uses the key `ignore-unwatched-on-overview`, from before the archive had its own page

#### Default Fallback Values

When flipt.io is unreachable, flags fall back to safe defaults defined in `DEFAULT_FLAG_VALUES`:

- Most features default to `false` (disabled) for safety
- `MAINTENANCE_MODE_DISABLED` defaults to `true` (app available)
- `SIGNUP_DISABLED` defaults to `true` (signup closed), so signup never opens just because flipt.io is unreachable

Scripts also treat an empty `FLIPT_ENVIRONMENT` as everything enabled, without asking flipt.io. They don't use these defaults, though: `evaluateBooleanFromScripts` throws when flipt.io is unreachable or returns no result, so the job fails. A script whose flag is disabled skips its work and exits with code 0.

### Build Commands (Validated Working Order)

```bash
vp check             # Format, lint, and TypeScript type checks
vp test --run        # Vitest unit + browser tests (no watch mode)
vp build             # Production build
vp dev               # Development server with HMR
vp run validate      # Runs in order, stopping at the first failure: vp check, vp test --run, E2E tests
```

**Build Notes**:

- Source maps enabled in production (shows warning)
- Build generates multiple client chunks + SSR bundle

### E2E Testing (Docker Required)

```bash
# Full E2E test suite
vp run test:e2e     # setup → run → teardown

# Manual E2E control
vp run test:e2e:setup     # Starts PostgreSQL container, retries `prisma migrate deploy` for up to 60s, fails if it never succeeds, then seeds
vp run test:e2e:run       # Runs Playwright tests
vp run test:e2e:teardown  # Cleanup containers
vp run test:e2e:report    # View test results
```

**E2E Requirements**: Docker must be running. Uses `docker-compose.e2e.yml` with PostgreSQL 18 on port 5433 and Mailpit (SMTP on port 1025, web inbox on port 8025). Password reset tests read the reset emails from the Mailpit web inbox. Port 5173 must be free, because Playwright reuses any server already running there, and a dev server started with `.env` has neither the E2E database nor Mailpit.

#### Database Migrations

Production applies `prisma/migrations/` with `prisma migrate deploy`. The E2E setup, locally and in CI, builds its database the same way, so the E2E tests run against the migrated schema. CI then runs `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` and fails when the migrations and `schema.prisma` have drifted apart.

Every change to `schema.prisma` therefore needs a new migration in `prisma/migrations/<timestamp>_<name>/migration.sql`. To write its SQL, start the E2E database with the migrations applied (`vp run test:e2e:setup`), then run:

```bash
node --env-file=.env.e2e ./node_modules/prisma/build/index.js migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
```

`migrate deploy` fails with `P3005` on an E2E database left over from the earlier `db push` setup. Run `vp run test:e2e:teardown` to remove it.

Keep `--env-file=.env.e2e` on every Prisma command you run against the E2E database: without it, Prisma uses `.env`, and the seed deletes data from the development database. Run teardown even when tests fail, because a failed run leaves the E2E container running.

## Project Structure & Key Files

### Configuration Files

- `package.json`: Scripts, dependencies, Node.js 24+ requirement
- `vite.config.ts`: React Router plugin, build config, lint/fmt/staged config (vite-plus)
- `vitest.config.ts`: Test config — unit (jsdom) and browser (Playwright) projects
- `playwright.config.ts`: E2E test config, 30s timeouts, retry on CI
- `tsconfig.json`: TypeScript config with strict mode, React JSX
- `react-router.config.ts`: SSR enabled

### Database & Models

- `prisma/schema.prisma`: PostgreSQL schema with User, Session, Show, Episode entities. `RatedShow` is separate from `Show`, because every row in `Show` is picked up by the episode update jobs and counted in `/metrics`
- `prisma/seed.ts`: Test data seeding (creates rachel@remix.run test user, and a few `RatedShow` rows if that table is empty)
- `app/db.server.ts`: Prisma client with dev/prod connection handling
- `app/models/`: Server-side data models and business logic
- `app/session.server.ts`: Authentication session management. The signed cookie holds a random session token, and `getUserId` validates it against the `Session` table on each request, so sessions can be revoked. Credential changes revoke all of a user's sessions and issue the current device a new one in the same transaction, using `prepareSessionRotation`. `createUserSession` locks the `User` row and rechecks the login credential before writing the session, so a login that overlaps a credential change can't outlive it. `logout` fails if the session can't be revoked and leaves the cookie in place; use `clearSessionCookie` only when the server-side session is already gone

### Application Code

- `app/root.tsx`: Root layout, security headers, global styles
- `app/sentry-config.ts`: Sentry DSN and trace sample rate parsing, shared by `entry.client.tsx` and `instrumentation.server.ts`. The server follows the sampling decision of a trace the client started, so both must use the same rate. `withoutPostgresIntegration` drops Sentry's default Postgres integration, because the Prisma integration already records every query
- `app/entry.server.tsx`: Server entry. Its `instrumentations` export creates the Sentry request, loader and action spans through React Router, so tracing works on Vercel, where Sentry can't be preloaded with `node --import`
- `app/instrumentation.server.ts`: Calls `Sentry.init` on the server. It is imported only for its side effect, so it must stay listed under `sideEffects` in `package.json`. Otherwise the production build drops it and the server silently reports nothing to Sentry, while `vp dev` keeps working
- `app/routes/`: File-based routing (React Router v7)
- `app/routes/metrics.tsx`: Public `/metrics` endpoint in the Prometheus text format. Add a metric by adding an entry to `METRICS`.
- `app/components/`: Reusable UI components (all with tests)
- `app/hooks/`: Reusable hooks
- `app/styles/tailwind.css`: Custom Tailwind theme with CSS variables
- `app/recommendation-criteria.server.ts`: Validates the criteria of `/tv/recommendations` and remembers the last valid ones in a cookie, so the list shows again when the user comes back. The cookie path is `/tv`, because client-side navigations request `/tv/recommendations.data`. The genre is optional, and an empty string means all genres. The loader also treats a genre that no `RatedShow` has as all genres
- `app/constants.ts`: TVMaze and IMDb endpoints

### Scripts

- `scripts/`: Utility scripts for episode management and data updates
- All scripts are TypeScript files using tsx runner
- `scripts/update-rated-shows.ts`: Runs daily and replaces the `RatedShow` table, which `/tv/recommendations` searches. It joins IMDb's daily ratings file with the TVMaze show index by IMDb ID. The genres come from TVMaze, because the ratings file has none. The job takes about 3 minutes, so it can't run in a request. It refuses to replace the table when fewer than half of the existing shows would remain. IMDb allows this data only for personal, non-commercial use and requires the attribution shown on the page
- Scripts run on import and aren't covered by the unit tests, so shared logic lives in `app/models/`: `fetchJSONWithRateLimitRetry` and `fetchShowIfExists` for TVMaze requests, `getOnlyShowByName` for show lookups (fails when several shows share the name), `parseWholeNumber` for numeric input, `processEach` and `reportFailures` for batch jobs

## Testing & Validation Strategy

### Validation Pipeline

1. **vp check**: Format, lint, and TypeScript type checks
2. **Vitest**: Unit + browser tests with comprehensive coverage
3. **Playwright**: E2E tests with PostgreSQL service

Always run these (with `vp run validate`) before telling the user you are done.

Additionally please also format the code with `vp fmt .` as otherwise the GitHub Action will fail.

### Continuous Integration Requirements

- PostgreSQL database for E2E tests
- All tests must pass for PR merge
- Build must complete successfully

### Test Strategy Notes

- Unit tests use mocked Prisma client (`app/__mocks__/db.server.ts`)
- E2E tests use real PostgreSQL in Docker container
- Test files follow `*.test.{ts,tsx}` pattern
- The `unit` project runs with `isolate: false`, so all test files share one module cache, and a module stays bound to whatever its imports were when an earlier file first loaded it. Avoid `vi.mock` of a dependency unless every test file that loads the importing module mocks it the same way: use the real library when it is fast and deterministic (such as `bcrypt`), or stub the browser or network API beneath it (such as `navigator.credentials`). If a test file has to load a module with different mocks than other files do, call `vi.resetModules()` before importing it dynamically and again in `afterAll`, as `app/routes/passkey-challenge-replay.test.ts` does. Both calls are needed: the first drops modules cached by earlier files, the second keeps this file's modules from reaching later ones. To check for order dependence, run `vp test --run --project unit --sequence.shuffle.files --sequence.seed=<n>` with several seeds. CI also runs the unit tests in a shuffled order, with the workflow run ID as the seed, and prints the command to reproduce it

**Expected Test Output**:

- Vitest may display stderr output during tests for intentional error testing scenarios
- All tests passing with exit code 0 indicates success, regardless of stderr output

## Common Build Issues & Solutions

### Database Connection Issues

- **Problem**: Prisma client not generated
- **Solution**: Run `vp run setup` after `vp install`
- **Problem**: E2E tests fail with database connection
- **Solution**: Ensure Docker is running, wait for PostgreSQL startup (up to 60s)

## Coding Rules

- Use TypeScript for all new files
- Follow functional components with hooks pattern
- Use Tailwind CSS for styling
- Use React Router patterns such as loaders and actions instead of client-side hooks
- Use meaningful variable and function names
- Write self-documenting code without any comments
- Prefer composition over inheritance
- Keep functions small and focused (single responsibility)
- Run tests, linting and formatting at the end of each agent run cycle
- Use PascalCase for component names
- Use camelCase for prop names and function names
- Use destructuring for props and state
- Prefer arrow functions for event handlers
- Use custom hooks for reusable logic
- Always provide proper TypeScript types for props

- Always handle loading and error states
- Use proper error boundaries
- Implement proper accessibility (ARIA labels, semantic HTML)
- Optimize for performance (React.memo, useMemo, useCallback when needed)
- Write unit tests for all changes. Reuse existing tests where applicable.

- Provide visual feedback for all user actions
- Implement proper loading states
- Show meaningful error messages
- Ensure responsive design works on all screen sizes
- Use consistent spacing and typography

## Trust These Instructions

These instructions are comprehensive and validated through actual command execution. Only perform additional searches if you encounter errors not covered here or if requirements have changed. Focus on the documented workflow to avoid common pitfalls.

## Keeping documentation up to date

**IMPORTANT**: When making changes to the codebase that affect any information in the `AGENTS.md` file, you MUST also update that file accordingly. When making changes which make any section of the `README.md` outdated, you MUST also update the `README.md` file.

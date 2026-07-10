# Kanbo

Kanbo is a Trello-style board app. You make boards, add lists to them, and move
cards between the lists by dragging. Boards can be shared with other people as
editors or viewers, and every change is written to a per-board activity log.

I built it as a portfolio piece, so the interesting part is not the feature list
but how carefully the boring things are done: authentication, authorization,
input validation, and the handful of ways an app like this usually leaks data.

![Kanbo board](docs/screenshot.svg)

## Stack

The backend is Node with Express and MongoDB through Mongoose, written in
TypeScript. The frontend is React with Vite, also TypeScript, styled with plain
CSS through CSS custom properties and CSS Modules. There is no CSS framework and
no component library. Drag and drop uses dnd-kit. Validation is zod on every
request. Tests are vitest, with supertest on the backend and Testing Library on
the frontend.

## Ordering

Lists and cards store a floating point `position` rather than an integer index.
Dropping an item between two neighbours stores the midpoint of their two
positions, so a drag rewrites a single document instead of renumbering every
item after it. When two neighbours drift closer than 1e-6 the siblings in that
list are renumbered onto evenly spaced integers, which is rare enough that the
cost does not matter.

## Running it locally

You need Node 20 or newer.

The server needs a MongoDB replica set (transactions are used for cascading
deletes, and those require a replica set). The simplest way to get one without
installing anything is the in-memory entry point, which boots a throwaway
replica set and the API together:

```
cd server
npm install
npm run dev:mem
```

That listens on port 4000. In another terminal:

```
cd client
npm install
npm run dev
```

The Vite dev server on port 5173 proxies `/api` to the backend, so the browser
only ever talks to one origin. Open http://localhost:5173.

If you would rather point at your own MongoDB, copy `server/.env.example` to
`server/.env`, fill it in, and run `npm run dev` instead. The two secrets must
be different and at least 32 characters; the server refuses to start otherwise.

## Tests

```
cd server && npm test
cd client && npm test
```

The server tests use an in-memory MongoDB, so they run with no network access.

## Architecture

The client is a single page app. It never stores a token anywhere in
JavaScript. Authentication is entirely in httpOnly cookies, and the only thing
the client reads is a non-httpOnly CSRF token that it echoes back in a header.
The API is a set of Express routers, one per resource, sitting behind a chain of
middleware that attaches a request id, applies security headers, checks CSRF,
sanitizes the body, and authenticates. Lists and cards are nested under their
board in the URL so that the board authorization middleware always runs before a
handler can touch them. Ordering, pagination, activity logging, and transactions
each live in a small module under `server/src/lib`.

## Security

This is the part I cared about most. Each item below names the class of problem
and where in the code it is handled.

Broken object-level authorization is the vulnerability this kind of app gets
wrong most often, so it has the most attention. Every board, list, and card
route goes through `authorizeBoard` in
[server/src/middleware/authorizeBoard.ts](server/src/middleware/authorizeBoard.ts),
which loads the board with the caller's membership baked into the query and
attaches it to the request. List and card lookups are always scoped by the board
id taken from the authorized request, never from the request body, so a card id
belonging to someone else's board matches nothing and returns 404. The whole
cross-user matrix is asserted in
[server/test/authz.test.ts](server/test/authz.test.ts): for every mutating
route, a second user attempts the operation on the first user's object and must
be refused.

Roles are enforced on the server. A viewer is rejected by the API on every
mutation, not merely hidden in the UI, and the tests cover that.

Authentication uses short-lived access tokens with rotating refresh tokens. A
refresh issues a new token and retires the old one; replaying a spent refresh
token is treated as a compromise and every session for that user is invalidated
by bumping a token version that is checked on every request. Logout and password
change bump the same version, so they take effect immediately rather than after
the access token expires. See
[server/src/routes/auth.ts](server/src/routes/auth.ts) and
[server/src/middleware/requireAuth.ts](server/src/middleware/requireAuth.ts).

User enumeration is avoided by returning one generic message for both unknown
email and wrong password, and by performing a dummy bcrypt hash on the paths
where no real hash would otherwise run, so response timing does not reveal
whether an account exists.

Cross-site request forgery is handled with a double-submit token compared in
constant time, in
[server/src/middleware/csrf.ts](server/src/middleware/csrf.ts), in addition to
SameSite=Strict cookies.

NoSQL operator injection is blocked twice: zod schemas assert `z.string()` and
reject an object like `{ "$gt": "" }` outright, and express-mongo-sanitize
strips any keys that begin with `$`. Mass assignment is prevented by parsing
every body with `.strict()`, which rejects unknown keys such as `role` or
`tokenVersion` rather than silently dropping them, and by destructuring only
whitelisted fields into models. Prototype pollution is blocked by rejecting any
body containing `__proto__`, `constructor`, or `prototype` at any depth. These
live in [server/src/middleware/sanitize.ts](server/src/middleware/sanitize.ts)
and [server/src/middleware/validate.ts](server/src/middleware/validate.ts), and
are exercised in
[server/test/injection.test.ts](server/test/injection.test.ts).

Stored cross-site scripting is prevented on the client by never using
`dangerouslySetInnerHTML`. Every server-returned string, including card and
board titles set by other members, is rendered as a React text node.
[client/src/test/xss.test.tsx](client/src/test/xss.test.tsx) feeds a card an
`<img src=x onerror=...>` title and asserts it renders as inert text.

Transport is hardened with helmet, a Content-Security-Policy with no
`unsafe-inline`, HSTS, and nosniff. CORS is an explicit allowlist read from the
environment, never a reflected origin. The central error handler returns only a
generic message and a request id in production, logging the real error against
that id, and returns 404 rather than 403 where a 403 would confirm that an
object exists.

## Deploying

The API deploys to Render from [render.yaml](render.yaml). The two JWT secrets
and the database URI are marked `sync: false`, so Render prompts for them in its
dashboard and they never enter this repo. Generate the secrets with
`openssl rand -base64 48`.

The database is a MongoDB Atlas M0 cluster. Render's free tier does not have
static egress IPs, so Atlas network access has to allow 0.0.0.0/0. Because the
database is reachable from anywhere, the database user has a long random password
and is scoped with read/write to one database only.

The frontend deploys to Vercel from [client/vercel.json](client/vercel.json).
The important part is the rewrite. The frontend and the API are on different
sites, vercel.app and onrender.com, and SameSite=Strict cookies are not sent
across sites, so the naive setup silently fails to send the session cookie. The
rewrite proxies `/api` from the Vercel origin to Render, so the browser only ever
sees one origin and the cookies stay first-party with SameSite=Strict intact.
The alternative would be SameSite=None with the CSRF token carrying the weight,
which is weaker; the proxy is the better answer, so that is what this uses. With
the proxy in place the client calls relative `/api` paths, so `VITE_API_URL` is
left empty on Vercel.

Render's free tier sleeps a service after fifteen minutes of no traffic, so the
first request after a quiet spell can take around thirty seconds while the
service wakes. That is the free tier, not a bug.

## npm audit

`npm audit --omit=dev` reports zero vulnerabilities in both packages, so nothing
ships to production with a known issue. The client's full dev tree reports five
advisories, all inside the vite, vitest, and esbuild toolchain and only
reachable by something that can talk to a running dev server or the Vitest UI on
a developer's machine. Their fixes are major version bumps of vitest and vite,
and since none of them touch the built artifact I have not pulled in those
breaking upgrades.

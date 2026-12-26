# Connect Social

Connect is a compact, responsive MERN social-post application built for the 3W Business Round 1 Full Stack assignment. It provides a public feed, email/password accounts, posts with text and/or images, persistent likes and comments, and cursor pagination. The interface is an original social-feed design inspired by the assignment's TaskPlanet reference (not an official TaskPlanet product). The implementation was developed with AI coding assistance; review the code and behavior before representing or submitting the work.

## Architecture

- **Frontend:** React + Vite, Lucide icons and custom CSS. No Tailwind.
- **Backend:** Node.js, Express API, MongoDB native driver.
- **Database:** exactly two application collections: `users` and `posts`.
- **Authentication:** salted scrypt hashes, signed JWT with expiration, browser session storage. Public responses never return passwords or emails.
- **Images:** user-selected PNG/JPEG/WebP compressed in browser and stored in the post document (bounded at 1.5 MB); no third collection.
- **Feed:** cursor-based ordering by creation timestamp and MongoDB ID, 6 posts by default. Like state is idempotent; comment and like writes are atomic MongoDB updates.

```
frontend/       React application
backend/src/    Express routes, security, database integration
backend/test/   MongoDB integration tests + ephemeral preview server
screenshots/    Local testing screenshots (fictional demo users)
render.yaml     Render deployment blueprint
```

## Run locally

Requirements: Node.js 20+ and MongoDB (local or Atlas). Use two terminals from the repo root:

```sh
cd backend
npm ci
cp .env.example .env
# Set MONGODB_URI and a randomly generated JWT_SECRET in .env.
npm run dev
```

```sh
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Open http://localhost:5173. Public feed loads without authentication, but creating posts, liking and commenting require an account. To generate a JWT secret locally, run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and store the output only in server-side environment variables.

### Quick isolated preview (no running MongoDB required)
Run `npm ci` in backend and frontend. Then from repo root:
```sh
node backend/test/local-preview.js
# second terminal
npm --prefix frontend run dev
```
This uses a temporary MongoDB memory-server instance and fixture-only data. It is designed for local review, not production.

## API endpoints

| Method | Path | Authorization |
|---|---|---|
| GET | /api/health | Public |
| POST | /api/auth/signup | Public, username/email/password |
| POST | /api/auth/login | Public, email/password |
| GET | /api/auth/me | Bearer JWT |
| GET | /api/posts?limit=6&cursor=... | Public; token optional |
| POST | /api/posts | Bearer JWT, text and/or image data URI |
| PUT | /api/posts/:id/like | Bearer JWT, { liked: true/false } |
| POST | /api/posts/:id/comments | Bearer JWT, { text } |

### Data model

`users`: _id, username, usernameKey (unique), email (unique), passwordHash, createdAt.

`posts`: _id, author {id,username}, text, image, likes [{id,username}], comments [{id,userId,username,text,createdAt}], createdAt. Like/comment counts derived from arrays; indexed createdAt + _id provides stable cursor ordering.

## Tests

```sh
cd backend && npm test
cd ../frontend && npm run build
```

The backend integration suite performs signup/login, duplicate registration checks, password hashing/privacy, text/image/combined posts, public feed and cursor pagination, idempotent likes, comments, persistent usernames, invalid token and missing-post behavior, and verifies exactly two MongoDB collections. It starts a temporary MongoDB server by default; set TEST_MONGODB_URI to use an isolated database on an existing local MongoDB. The test creates and deletes only its timestamp-named temporary database. Browser smoke testing used fictional accounts and a locally generated image, verifying sign-up, publishing, another account's likes/comments, reload persistence and responsive mobile layout.

## Deployment

The assignment requires a public GitHub repository and frontend Vercel/Netlify, backend Render, database MongoDB Atlas. The config examples are ready; deployment requires authorized accounts. See DEPLOYMENT.md for the checklist. Don't commit .env files or expose passwords, Atlas URIs, JWT secrets or access tokens. Use demo-only posts and avoid collecting sensitive information. This is a prototype; if publishing widely, add content moderation, password recovery and abuse safeguards, and review storage limits.

## Assignment references

- Reference app: https://play.google.com/store/apps/details?id=com.taskplanet
- Deployment: https://vercel.com/docs/frameworks/frontend/vite
- Render monorepos: https://render.com/docs/monorepo-support
- MongoDB Atlas: https://www.mongodb.com/docs/atlas/driver-connection/

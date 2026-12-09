# GameVerse

**Think. Strategize. Survive.** A browser gaming platform with a modular game registry. Chess is the first playable game.

## Stack

- React, Vite, JavaScript, React Router, Zustand
- Node.js, Express, Socket.IO, MongoDB, Mongoose
- `chess.js` for legal chess state and move validation
- A standalone minimax/alpha-beta chess bot with four difficulty levels

## Local setup

Requirements: Node.js 20+, npm 10+, and MongoDB (local or Atlas).

```powershell
npm install
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env.local
```

Set `MONGODB_URI`, `FIREBASE_PROJECT_ID`, and `FIREBASE_SERVICE_ACCOUNT_BASE64` in `server/.env`. In Firebase Console, create a Web App, enable **Google** under Authentication → Sign-in method, and add local/deployed site origins to Authentication → Settings → Authorized domains. Copy the public Web App values into `client/.env.local` using `client/.env.example`.

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('firebase-service-account.json'))
```

Run that command against a Firebase service-account JSON file stored outside the repository, then place its output in `FIREBASE_SERVICE_ACCOUNT_BASE64`. Never commit the service account JSON or its encoded value. The web API key and Firebase app IDs are public client configuration; the service account is private server configuration.

Start both apps with `npm run dev`:

- Frontend: http://localhost:5173
- API health: http://localhost:4000/api/health
- Online players: http://localhost:4000/api/games/online

For a custom deployed API, copy `client/.env.example` to `client/.env.local` and set `VITE_API_URL` and `VITE_SOCKET_URL` before building.

## Features

- Google sign-in and persistent browser sessions through Firebase Authentication. The Node server verifies Firebase ID tokens for protected REST and Socket.IO access; MongoDB stores GameVerse player profiles and records.
- Player profile settings, chess ratings, match history, achievements, and a sortable paginated leaderboard.
- Bot practice with beginner, intermediate, advanced, and expert search; undo, move notation, board flip, legal move hints, click and drag movement, and promotion.
- Server-validated multiplayer chess, private invitation rooms, rating-aware quick matchmaking, cancellation, explicit bot fallback, and reconnect handling.
- Health checks report the live MongoDB connection state.

## Production deployment

Deploy the client to Vercel and the persistent Node server to Render (or another Node host that supports WebSockets). Use MongoDB Atlas for the database.

### Backend environment

- `PORT` — supplied by the host or defaults to `4000`.
- `CLIENT_ORIGIN` — the deployed frontend origin, such as `https://gameverse.example`.
- `MONGODB_URI` — private MongoDB Atlas connection string.
- `FIREBASE_PROJECT_ID` — Firebase project ID.
- `FIREBASE_SERVICE_ACCOUNT_BASE64` — base64-encoded Firebase Admin service-account JSON; keep it private.

### Frontend build environment

- `VITE_API_URL` — backend API base, ending in `/api` (for example `https://gameverse-api.onrender.com/api`).
- `VITE_SOCKET_URL` — backend origin without `/api` (for example `https://gameverse-api.onrender.com`).
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` — Firebase Web App configuration.

Build the frontend with `npm run build`; serve `client/dist`. Start the API with `npm run start`. Configure the backend CORS origin and Firebase authorized domain to match the frontend. Keep a single backend instance for now: active Socket.IO rooms and matchmaking queues are held in server memory. Multi-instance deployments need a shared Socket.IO adapter and queue store.

## Verification

```powershell
npm run build
npm test
```

Chess rule and bot tests use Node's built-in test runner. API and real-time features require a reachable MongoDB service and two authenticated clients to exercise end to end.

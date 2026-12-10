# GameVerse Project Guide

This guide describes the repository as it is currently implemented. It is intended for a developer starting from a fresh checkout: what the system does, how to run it, where features live, and how browser, API, database, and realtime pieces fit together.

## 1. Product overview

GameVerse is a web platform for strategy and memory games. The current playable games are Chess, Knight’s Tour, Blind Gomoku, and Montage Memory. Users sign in with Google through Firebase. The application stores player profiles, game records, and game-specific results in MongoDB. It offers solo or bot play where supported, private rooms, matchmaking, guides, profiles, and game leaderboards.

The repository is a JavaScript monorepo. The browser application is in `client/`; the API and realtime server are in `server/`. The root `package.json` defines workspaces and commands shared by both.

## 2. Technology stack

| Area | Technology | Responsibility |
|---|---|---|
| Browser UI | React 18, React Router, Vite | Screens, routing, client build and development server |
| UI state and motion | Zustand, Framer Motion | Authentication/session state and screen transitions |
| Browser identity | Firebase Authentication | Google sign-in and Firebase ID tokens |
| Realtime client | Socket.IO Client | Matchmaking, rooms, moves, presence, game events |
| Chess rules | chess.js, react-chessboard | Legal chess state and board UI |
| API | Node.js, Express | Authentication bridge, profile, game and result endpoints |
| Realtime server | Socket.IO | Authenticated game sessions and multiplayer events |
| Persistence | MongoDB, Mongoose | Users, game records, room records and achievements |
| Server identity | Firebase Admin SDK | Verify Firebase ID tokens and resolve GameVerse users |
| Security/ops | Helmet, CORS, express-rate-limit | HTTP security headers, origin policy and abuse limits |

## 3. Repository map

```text
GameVerse/
├── client/
│   ├── public/                  # Static browser assets and app icons
│   └── src/
│       ├── components/          # Shared navigation, guards and UI pieces
│       ├── games/               # Game engines, screens and game-specific UI
│       ├── pages/               # Landing, catalog, profile, sign-in, rankings
│       ├── services/            # API and Socket.IO client setup
│       ├── store/               # Zustand stores (including auth)
│       ├── App.jsx              # Shared app composition
│       ├── main.jsx             # Routes and game catalog
│       └── styles/              # Global and feature styling
├── server/
│   └── src/
│       ├── config/              # Environment, MongoDB and Firebase Admin setup
│       ├── middleware/          # Authentication and request limits
│       ├── models/              # Mongoose schemas
│       ├── routes/              # REST endpoints
│       ├── services/            # Shared server-side services
│       ├── sockets/             # Socket.IO auth and realtime game handlers
│       ├── games/               # Server game registries and engines
│       └── index.js             # Express/Socket.IO entry point
├── render.yaml                  # Render Node service configuration
├── vercel.json                  # Vercel client/server service routing
└── package.json                 # npm workspaces and root scripts
```

Some feature folders may contain additional subfolders. When extending a game, follow the existing game’s own folder pattern and keep rules in engine/service modules rather than embedding all logic in a React component.

## 4. Architecture

```mermaid
flowchart LR
  U[Player browser] -->|React routes and UI| C[React + Vite client]
  C -->|Google sign-in| F[Firebase Authentication]
  C -->|HTTP /api requests with Firebase ID token| E[Express API]
  C <-->|Authenticated Socket.IO events| S[Socket.IO server]
  E -->|Verify ID token| A[Firebase Admin]
  S -->|Verify handshake token| A
  E --> M[(MongoDB)]
  S --> M
  E --> G[Game services and engines]
  S --> G
```

### Request lifecycle

1. The client initializes Firebase and performs Google sign-in. Firebase returns an ID token for the signed-in identity.
2. The client sends the token as a bearer token on protected REST requests. It also presents a Firebase token in the Socket.IO authentication payload when opening a realtime connection.
3. Server authentication middleware/socket middleware verifies that token with Firebase Admin. The server finds or creates the corresponding internal `User` using the Firebase UID; client-supplied user IDs are not trusted as identity.
4. REST controllers or socket handlers validate requested actions and invoke the game engine/service.
5. Persistent profile, room, and completed game data is written through Mongoose. Realtime handlers broadcast the resulting state to the authorized room participants.

## 5. Data model and ER diagram

The diagram distinguishes true references from embedded snapshots. Embedded player names/colors preserve the historical match view even if a profile later changes.

```mermaid
erDiagram
  USER ||--o{ GAME : participates
  USER ||--o{ GAMEROOM : hosts_or_joins
  USER ||--o{ ACHIEVEMENT : unlocks
  GAME ||--o| GAMEROOM : may_be_associated_with
  USER {
    ObjectId _id PK
    string firebaseUid UK
    string username
    string email
    string avatar
    number chessRating
    number gamesPlayed
    number wins
    number losses
    number draws
  }
  GAME {
    ObjectId _id PK
    string gameType
    string gameMode
    string status
    ObjectId winner FK
    string result
    Mixed gameData
    date startedAt
    date endedAt
  }
  GAMEROOM {
    ObjectId _id PK
    string roomCode UK
    ObjectId host FK
    string gameType
    string gameId
    string status
    boolean isPrivate
    Mixed settings
    date expiresAt
  }
  ACHIEVEMENT {
    ObjectId _id PK
    ObjectId userId FK
    string achievementType
    string title
    date unlockedAt
  }
```

`Game.players` and `GameRoom.players` are embedded arrays containing the internal user reference plus display-name/color snapshots. A game record also includes fields such as chess FEN/PGN/move history when applicable and a `Mixed gameData` payload for game-specific results. `GameRoom` uses an expiry date/TTL behavior for stale waiting rooms. Achievement type is unique per user.

## 6. Browser routes and UI map

The route table is defined in `client/src/main.jsx`. Private routes use the shared route guard and redirect unauthenticated visitors to sign-in.

| Path | Purpose | Access |
|---|---|---|
| `/` | Animated GameVerse landing page | Public |
| `/games` | Playable games catalog | Public/sign-in aware |
| `/games/chess` | Chess launch/mode selection | Authenticated for play |
| `/games/:gameId/guide` | Rules and how-to-play guide for a live game | Public |
| `/games/knights-tour` | Knight’s Tour intro/challenge flow | Authenticated for play |
| `/games/blind-gomoku` | Blind Gomoku mode selection and play | Authenticated for play |
| `/games/montage` | Montage Memory mode and solo challenge | Authenticated for play |
| `/games/chess/rankings` | Chess leaderboard | Public or sign-in aware |
| `/games/knights-tour/rankings` | Knight’s Tour rankings | Public or sign-in aware |
| `/games/montage/rankings` | Montage rankings | Public or sign-in aware |
| `/login`, `/register` | Firebase Google sign-in entry | Public |
| `/profile` | Player profile and records | Authenticated |
| `/play`, `/lobby` | Shared play/lobby flows | Authenticated |

Visual language: dark surfaces, purple highlights, large editorial headings, compact mono labels, responsive game cards and Framer Motion transitions. Game-specific guide content lives in `client/src/games/GameGuide.jsx`. Catalog entries intentionally represent only currently playable games; unreleased concepts are not shown as live cards.

## 7. Game modules

### Chess

Chess rules are checked with chess.js. The client renders the interactive board and move status; server game services validate/persist online game state and bot matches. Bot search uses minimax/alpha-beta with difficulty-dependent search depth and worker-backed computation. Multiplayer includes private rooms and quick matchmaking. Completed rated games update the chess result/rating data; the leaderboard reads server-side results rather than demo values.

### Knight’s Tour

The independent engine is in `client/src/games/knightsTourEngine.js`. It generates legal knight transitions, tracks the visited path, validates generated solutions, and uses search/degree ordering to find tours. The user selects a starting square for a fresh challenge and replay. Beginner is a 4×4 partial objective covering eight targets; Intermediate is a 5×5 complete tour; Advanced is a 6×6 complete tour. UI supports hints, undo, restart, pause/resume, timer, progress, final path, and result submission. Server persistence/leaderboards are game- and difficulty-specific.

### Blind Gomoku

The server engine is in `server/src/games/blindGomoku/engine.js`. Boards are 9×9, 13×13, or 15×15, with casual and timed controls. Players choose a visible stone color once per match. All stones share the visible color during play, but the server records their true owner privately. A line of five or more stones belonging to the same player wins; mixed ownership must not count as a win. At the result, ownership is revealed and the winning line is highlighted.

### Montage Memory

Montage uses the portrait assets under `client/src/assets` and a dedicated server socket module. The current solo duplicate challenge asks the user to call out a duplicate while a portrait is visible. Correct duplicate calls win; a false duplicate call loses; letting an actual duplicate pass also loses. Difficulty sets portrait visibility/sequence length. Rankings and results are game-specific.

## 8. REST API reference

All API paths are under `/api`. Protected routes require `Authorization: Bearer <Firebase ID token>`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health status (including database connection status) |
| `POST` | `/api/auth/session` | Verify token and establish/find internal player profile |
| `GET` | `/api/profile/me` | Get the authenticated profile |
| `PATCH` | `/api/profile/me` | Update allowed profile fields |
| `GET` | `/api/games` | List games exposed by the server registry |
| `GET` | `/api/games/leaderboard/:gameType` | Read a game leaderboard |
| `GET` | `/api/games/online` | Read online player/game availability data |
| `GET` | `/api/games/chess/room/:code` | Inspect/join an available Chess room |
| `GET` | `/api/games/history` | Get the authenticated user's game history |
| `POST` | `/api/games/knights-tour/result` | Save a Knight’s Tour result |
| `POST` | `/api/games/chess/bot` | Create a Chess bot game |
| `POST` | `/api/games/chess/bot/:id/move` | Submit a move to a Chess bot game |
| `POST` | `/api/games/chess/bot/:id/resign` | Resign a Chess bot game |
| `POST` | `/api/games/chess/bot/:id/undo` | Request undo in a Chess bot game |

Consult the corresponding router/controller for exact request and response shapes before integrating a new caller. The API applies a general request limit, stricter limits to session creation and Chess bot endpoints, and database availability checks.

## 9. Socket.IO and multiplayer

Socket.IO is attached to the Express HTTP server. The client connection supplies a Firebase ID token; the server verifies it before attaching the internal user to the socket. The server registers separate handlers for Chess, Blind Gomoku, and Montage under `server/src/sockets/` (game modules may group their engine/config with the socket handler under `server/src/games/`).

The broad event flow is:

1. Client connects with identity; server authenticates the socket.
2. Client requests a room or quick match for a particular game and its selected settings.
3. Server validates membership/settings, announces joining/opponent presence, then places both players in a synchronized three-second start countdown.
4. Game actions are validated by server rules. The server broadcasts the accepted state/event to the room.
5. A player explicitly leaving an active game confirms the action; the confirmed departure ends the match and awards the result to the remaining player. Waiting-room exit simply cleans up that player/room state.
6. Completion is persisted and ranking counters/results are updated by that game's completion path.

Event names and payload details are owned by each game socket module; search those modules and their client hook/service before changing a wire contract. Never trust a client-supplied winner, board ownership, or user identity. Blind Gomoku hides ownership until completion by design.

## 10. Fresh local setup

### Requirements

- Node.js 20 or later and npm.
- MongoDB local instance or a MongoDB Atlas database.
- Firebase project with Google Authentication enabled and a web application registered.

### Install and configure

From the repository root:

```sh
npm install
```

Create `server/.env`:

```dotenv
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
MONGODB_URI=mongodb://127.0.0.1:27017/gameverse
FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_SERVICE_ACCOUNT_BASE64=your-base64-encoded-service-account-json
```

Create `client/.env.local` using values from Firebase project settings:

```dotenv
VITE_FIREBASE_API_KEY=your-web-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-firebase-project-id
VITE_FIREBASE_APP_ID=your-web-app-id
VITE_API_URL=http://localhost:4000/api
VITE_SOCKET_URL=http://localhost:4000
```

The Firebase web config is public client configuration; restrict its API key to the app’s expected origins/APIs in Firebase/Google Cloud. The Admin service account is a private server credential: base64 encoding does not encrypt it, so do not commit it or expose it to the browser. Add the local host to Firebase Authentication’s authorized domains.

Run both workspaces:

```sh
npm run dev
```

Open `http://localhost:5173`. Verify `/api/health` at `http://localhost:4000/api/health`; `database` must report connected before relying on persistent features. Stop the development processes with Ctrl+C.

## 11. Environment variables

### Server

| Variable | Required | Meaning |
|---|---|---|
| `PORT` | No | HTTP port; defaults to 4000 locally; hosted platforms may inject it |
| `CLIENT_ORIGIN` | Yes in production | Allowed browser origin for CORS/socket connections |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `FIREBASE_PROJECT_ID` | Yes | Firebase project used by Admin token verification |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` | Yes in deployed environments | Base64-encoded service-account JSON used by Firebase Admin |
| `VERCEL` | Platform-provided | Prevents the standalone listener from starting in Vercel function context |

### Client

| Variable | Required | Meaning |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | Yes | Firebase web app API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Yes | Firebase auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Yes | Firebase project ID |
| `VITE_FIREBASE_APP_ID` | Yes | Firebase web app ID |
| `VITE_API_URL` | Depends on hosting | API base URL including `/api` |
| `VITE_SOCKET_URL` | Depends on hosting | Server origin for Socket.IO, without `/api` |

Vite embeds `VITE_*` values into the built browser bundle. Never put database credentials or Firebase Admin keys in a `VITE_*` variable.

## 12. Build, run and deployment

Root scripts:

```sh
npm run dev       # concurrent client + API development
npm run build     # production client bundle
npm test          # server Node test suite
npm start         # production API server
```

The root workspaces install dependencies from one lockfile. Keep OS-specific optional packages in that lockfile; remove `node_modules` before regenerating a corrupted lockfile, and regenerate it on a supported environment if npm omitted platform optional dependencies.

### Render

`render.yaml` describes one Node web service. Configure `MONGODB_URI`, Firebase Admin credentials, and the deployed client origin in Render’s environment settings. Ensure MongoDB Atlas Network Access allows the deployed service to connect. The service start command is `npm run start`; build installs dependencies. Configure the client build/hosting separately and set its API and socket URLs to the Render service origin. Use HTTPS origins in production.

### Vercel

`vercel.json` configures the client and server services and routes `/api/*` and `/socket.io/*` to the server, with other paths going to the client. Add runtime environment variables through Vercel project settings. Realtime support and provider execution limits depend on the Vercel runtime and plan; validate persistent Socket.IO behavior against the current deployment environment before choosing it for active multiplayer.

### Production multiplayer constraint

The Render manifest specifies a single backend instance. Several in-memory socket maps and matchmaking queues are process-local. Multiple server instances require shared Socket.IO pub/sub (such as a Redis adapter), distributed matchmaking/room state, and idempotent result persistence. Sticky sessions alone do not synchronize process-local game state. Use the single-instance arrangement until that shared-state layer exists.

## 13. Adding a game or feature

1. Define rules and a framework-independent engine with deterministic state transitions and validation.
2. Add a game-specific client screen and responsive styles under `client/src/games/`.
3. Add the game to the catalog and route table in `client/src/main.jsx`; add its guide in `GameGuide.jsx`.
4. For multiplayer, create a server authoritative socket handler. Authenticate participants, validate every action, check room membership, broadcast accepted state, and handle disconnect/confirmed leave semantics.
5. Add a persistence schema or a well-defined `gameData` shape. Save only server-validated results; make completion idempotent so reconnects/retries cannot award twice.
6. Add the leaderboard query and ranking rules for that game. Clearly define whether ranking is wins, score, rating, or a difficulty-specific aggregation.
7. Add configuration, route/event documentation, error behavior, and responsive accessibility states.
8. Verify a game manually through solo, room/matchmaking, reconnect/leave, result persistence and leaderboard flows as applicable. The root test script currently targets the server suite; it does not automatically cover every browser engine.

## 14. Troubleshooting

| Symptom | Checks |
|---|---|
| `/api/health` says database not connected | Validate `MONGODB_URI`, Atlas IP access list, credentials, and outbound network availability |
| Google sign-in fails | Enable Google provider, add authorized domain, verify client Firebase env values and Firebase project match |
| Protected API returns 401 | Ensure client token is current, bearer header is attached, and server Admin credentials target the same Firebase project |
| Socket.IO cannot connect | Check `VITE_SOCKET_URL`, CORS `CLIENT_ORIGIN`, HTTPS/WSS in production, and server socket auth token |
| Browser reaches client but API calls localhost in production | Set `VITE_API_URL` before building the client and redeploy; Vite values are build-time |
| Quick match never pairs users | Both clients must use the same deployed socket service and same game/settings; inspect server logs and process-local queue limitation |
| Result exists but leaderboard did not change | Inspect that game’s completion handler, game type/difficulty key, persistence errors, and duplicate-result/idempotency path |
| Vercel/Render process repeatedly restarts | Read service logs, check Mongo connectivity and secrets, and confirm the platform’s start/build commands |

## 15. Current boundaries

- The game catalog lists only the four playable modules; unfinished concepts are intentionally omitted.
- Authentication is Google via Firebase, not a local password account system.
- Chess has the most complete bot and rated multiplayer flow. Other games have their own persistence/ranking behavior and should not be assumed to share Chess Elo semantics.
- Some realtime matchmaking/room state is process-local, so horizontal scaling requires shared state as described above.
- `Game.gameData` is intentionally flexible; keep payloads versioned or explicitly documented as more game modules are added.
- Deployment credentials and database access policies are environment-specific and must be configured in the hosting provider, not committed in this repository.

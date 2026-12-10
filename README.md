# GameVerse

GameVerse is a browser-based strategy and memory game platform. The current playable catalog contains Chess, Knight’s Tour, Blind Gomoku, and Montage Memory. It uses a React/Vite client, an Express/Socket.IO server, Firebase Google Authentication, and MongoDB.

## Start locally

1. Install Node.js 20 or newer and npm.
2. From the repository root, run `npm install`.
3. Create `server/.env` and `client/.env.local` using the variable list in [the project guide](PROJECT_GUIDE.md#configuration).
4. Start MongoDB and configure Firebase Authentication with Google sign-in enabled.
5. Run `npm run dev`. The Vite client is at `http://localhost:5173` and the API is at `http://localhost:4000`.

## Useful commands

```sh
npm run dev       # start client and server
npm run build     # production client build
npm test          # server Node test suite
npm start         # start the production API server
```

## Documentation

See **[PROJECT_GUIDE.md](PROJECT_GUIDE.md)** for the from-scratch setup, architecture diagrams, ER diagram, API and Socket.IO contracts, game rules, UI map, deployment configuration, and extension notes.

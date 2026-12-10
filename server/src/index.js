import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { connectDatabase } from './config/database.js';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { verifyFirebaseIdToken } from './config/firebaseAdmin.js';
import { User } from './models/User.js';
import authRoutes from './routes/authRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import gameRoutes from './routes/gameRoutes.js';
import { attachChessSockets } from './sockets/chessSocket.js';
import { attachGomokuSockets } from './sockets/gomokuSocket.js';
import { attachMontageSockets } from './sockets/montageSocket.js';
import './games/chess/index.js';
import './games/blindGomoku/index.js';
import './games/montage/index.js';

const app = express();
const httpServer = createServer(app);
const port = Number(process.env.PORT || 4000);
const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
let databaseConnection;

async function ensureDatabase() {
  if (!process.env.MONGODB_URI || mongoose.connection.readyState === 1) return;
  if (!databaseConnection) {
    databaseConnection = connectDatabase().catch((error) => {
      databaseConnection = undefined;
      throw error;
    });
  }
  await databaseConnection;
}

app.use(helmet());
app.use(cors({ origin: clientOrigin, credentials: true }));
app.use(express.json({ limit: '32kb' }));
app.use(async (_req, _res, next) => {
  try { await ensureDatabase(); next(); }
  catch (error) { next(error); }
});
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/games', gameRoutes);

app.get('/api/health', (_req, res) => {
  const database = mongoose.connection.readyState === 1 ? 'connected' : mongoose.connection.readyState === 2 ? 'connecting' : 'disconnected';
  res.json({ status: 'ok', service: 'gameverse-api', database });
});

app.use((error, _req, res, _next) => {
  console.error('Request failed:', error.message);
  res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
});

export const io = new Server(httpServer, {
  cors: { origin: clientOrigin, credentials: true },
});

io.use(async (socket, next) => {
  try {
    await ensureDatabase();
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string') return next(new Error('Authentication required.'));
    const claims = await verifyFirebaseIdToken(token);
    const user = await User.findOne({ firebaseUid: claims.uid }).select('_id');
    if (!user) return next(new Error('Complete Google sign-in first.'));
    socket.userId = user.id;
    socket.firebaseUid = claims.uid;
    return next();
  } catch {
    return next(new Error('Invalid or expired session.'));
  }
});
attachChessSockets(io);
attachGomokuSockets(io);
attachMontageSockets(io);

async function start() {
  if (process.env.MONGODB_URI) {
    try {
      await connectDatabase();
    } catch (error) {
      console.error(`MongoDB connection failed: ${error.message}`);
      process.exitCode = 1;
      return;
    }
  } else {
    console.warn('MONGODB_URI is unset; starting in setup mode without database features.');
  }

  httpServer.listen(port, () => console.info(`GameVerse API listening on port ${port}`));
}

if (process.env.VERCEL !== '1') start();

export default httpServer;

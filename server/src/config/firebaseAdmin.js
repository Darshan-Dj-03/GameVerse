import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

function getFirebaseApp() {
  if (getApps().length) return getApps()[0];
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const encoded = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (!encoded) throw new Error('FIREBASE_SERVICE_ACCOUNT_BASE64 is not configured.');
  let serviceAccount;
  try { serviceAccount = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')); }
  catch { throw new Error('FIREBASE_SERVICE_ACCOUNT_BASE64 is invalid.'); }
  return initializeApp({ credential: cert(serviceAccount), ...(projectId ? { projectId } : {}) });
}

export async function verifyFirebaseIdToken(token, checkRevoked = false) {
  return getAuth(getFirebaseApp()).verifyIdToken(token, checkRevoked);
}

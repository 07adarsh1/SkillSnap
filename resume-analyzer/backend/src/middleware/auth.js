import admin from 'firebase-admin';

// All private routes derive the owner from Firebase, never from form fields.
export async function requireAuth(req, res, next) {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) return res.status(401).json({ detail: 'Sign in required.' });
  if (!admin.apps.length) {
    return res.status(503).json({ detail: 'Authentication temporarily unavailable.' });
  }
  try {
    const identity = await admin.auth().verifyIdToken(token);
    if (!identity?.uid) throw new Error('Missing identity');
    req.user = identity;
  } catch {
    return res.status(401).json({ detail: 'Invalid or expired sign-in. Sign in again.' });
  }
  res.set('Cache-Control', 'private, no-store');
  return next();
}

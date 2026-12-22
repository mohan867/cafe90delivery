import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { RevokedToken, User } from '../models.js';

export function getBearerToken(req) {
  if (req.headers.authorization?.startsWith('Bearer ')) return req.headers.authorization.slice(7);
  return req.cookies?.auth_token || null;
}

export function requireAuth(req, res, next) {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: { message: 'Authentication token is missing' }, message: 'Authentication token is missing' });

  jwt.verify(token, config.jwtSecret, async (error, payload) => {
    if (error) return res.status(401).json({ error: { message: 'Invalid or expired token' }, message: 'Invalid or expired token' });
    try {
      if (payload.jti && await RevokedToken.exists({ jti: payload.jti })) {
        return res.status(401).json({ error: { message: 'Token has been revoked' }, message: 'Token has been revoked' });
      }
      const user = await User.findById(payload.sub);
      if (!user || !user.isActive) return res.status(401).json({ error: { message: 'User account is inactive or unavailable' }, message: 'Unauthorized' });
      req.user = user;
      req.token = token;
      next();
    } catch {
      res.status(500).json({ error: { message: 'Authentication service failed' }, message: 'Authentication service failed' });
    }
  });
}

export function requireRole(...roles) {
  return (req, res, next) => roles.includes(req.user.role)
    ? next()
    : res.status(403).json({ error: { message: 'Insufficient permissions' }, message: 'Forbidden' });
}

import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { rateLimit } from 'express-rate-limit';
import { query } from './db.mjs';
import { digest, fail, token } from './domain.mjs';

const derive = promisify(scrypt);
const roles = new Set(['publisher', 'support']);
export const initStaff = () => query(`CREATE TABLE IF NOT EXISTS staff_sessions (
  id text PRIMARY KEY, role text NOT NULL, login text NOT NULL, expires_at timestamptz NOT NULL)`);

export function staffAuth(role) {
  if (!roles.has(role)) throw Error('Unknown staff role');
  const prefix = role.toUpperCase();
  const cookie = 'ot_' + role;
  /** @type {import('express').CookieOptions} */
  const options = {httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/' + role};
  function sessionKey(req) {
    const pair = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(cookie + '='));
    return digest(pair?.slice(cookie.length + 1) || '');
  }
  const limiter = rateLimit({windowMs: 900000, limit: 8, skipSuccessfulRequests: true,
    message: {error: 'Слишком много попыток. Попробуйте через 15 минут.'}});
  const login = [limiter, async (req, res) => {
    const account = process.env[prefix + '_LOGIN'];
    const [salt, hash] = (process.env[prefix + '_PASSWORD_HASH'] || '').split(':');
    if (!account || !salt || !/^[a-f0-9]{128}$/.test(hash || '')) fail(503, 'Вход сотрудника пока не настроен.');
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length > 256) fail(401, 'Проверьте логин и пароль.');
    const actual = await derive(password, salt, 64);
    if (!timingSafeEqual(actual, Buffer.from(hash, 'hex')) || req.body.login !== account) fail(401, 'Проверьте логин и пароль.');
    const secret = token();
    await query("DELETE FROM staff_sessions WHERE expires_at <= now() OR (id=$1 AND role=$2)", [sessionKey(req), role]);
    await query("INSERT INTO staff_sessions VALUES($1,$2,$3,now()+interval '8 hours')", [digest(secret), role, account]);
    res.cookie(cookie, secret, {...options, maxAge: 8 * 3600000}).json({ok: true});
  }];
  async function session(req, _res, next) {
    const login = process.env[prefix + '_LOGIN'];
    const result = await query('SELECT login FROM staff_sessions WHERE id=$1 AND role=$2 AND login=$3 AND expires_at>now()', [sessionKey(req), role, login || '']);
    if (!result.rows.length) fail(401, 'Войдите в кабинет.');
    req.staff = {role, login};
    next();
  }
  async function logout(req, res) {
    await query('DELETE FROM staff_sessions WHERE id=$1 AND role=$2', [sessionKey(req), role]);
    res.clearCookie(cookie, options).json({ok: true});
  }
  return {login, logout, session};
}

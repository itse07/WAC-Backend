import { createHmac, randomBytes } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import { Account, Beneficiary, Center, Donor, LoginAttempt, Session } from '../models';
import { env } from '../config/env';
import { transaction } from '../config/db';
import { ApiError, duplicateKey, requireThat } from '../errors/api-error';
import type { Actor } from '../types/domain';
import { audit } from './common';

const unknownHash = hash(randomBytes(32).toString('base64url'), 12);
const unauthorized = () => new ApiError(401, 'Please log in with a valid session.', 'INVALID_SESSION');
export const passwordHash = (password: string) => hash(password, 12);
const digest = (label: string, value: string) => createHmac('sha256', env.SESSION_SECRET).update(label + ':' + value).digest('hex');

export async function checkLoginLimit(ip: string) {
  const interval = 15 * 60_000;
  const bucket = Math.floor(Date.now() / interval);
  const id = digest('login', ip + ':' + bucket);
  const expiresAt = new Date((bucket + 1) * interval);
  const update = { $inc: { hits: 1 }, $setOnInsert: { expiresAt } };
  const record = await LoginAttempt.findOneAndUpdate({ _id: id }, update, { upsert: true, returnDocument: 'after' })
    .catch(error => {
      if (!duplicateKey(error)) throw error;
      return LoginAttempt.findOneAndUpdate({ _id: id }, { $inc: { hits: 1 } }, { returnDocument: 'after' });
    });
  return { allowed: !!record && record.hits <= 30, retryAfter: Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000)) };
}

async function linkedActive(account: Actor) {
  if (account.centerId) return Boolean(await Center.exists({ _id: account.centerId, isActive: true }));
  if (account.beneficiaryId) return Boolean(await Beneficiary.exists({ _id: account.beneficiaryId, isActive: true }));
  if (account.donorId) return Boolean(await Donor.exists({ _id: account.donorId, isActive: true }));
  return account.role === 'administrator';
}

export async function login(email: string, password: string) {
  const candidate = await Account.findOne({ email }).select('+passwordHash');
  const valid = await compare(password, candidate?.passwordHash ?? await unknownHash);
  requireThat(valid && candidate?.isActive && await linkedActive(candidate), 401,
    'The email or password is incorrect.', 'INVALID_CREDENTIALS');

  const now = new Date();
  const account = await Account.findOneAndUpdate({
    _id: candidate._id, isActive: true, sessionVersion: candidate.sessionVersion, passwordHash: candidate.passwordHash,
  }, { lastLoginAt: now }, { returnDocument: 'after' });
  requireThat(account, 401, 'The email or password is incorrect.', 'INVALID_CREDENTIALS');

  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + env.SESSION_DURATION_MS);
  await Session.create({
    accountId: account._id, tokenHash: digest('session', token), sessionVersion: account.sessionVersion, expiresAt,
  });
  return { token, expiresAt, account };
}

export async function authenticateToken(header: string | undefined) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(header ?? '')?.[1];
  if (!token) throw unauthorized();
  const session = await Session.findOne({ tokenHash: digest('session', token), revokedAt: null, expiresAt: { $gt: new Date() } });
  if (!session) throw unauthorized();

  const account = await Account.findOne({ _id: session.accountId, sessionVersion: session.sessionVersion, isActive: true });
  if (!account || !(await linkedActive(account))) throw unauthorized();
  return { account, sessionId: session._id };
}

export async function logout(actor: Actor, sessionId: import('mongoose').Types.ObjectId) {
  await Session.updateOne({ _id: sessionId, accountId: actor._id, revokedAt: null }, { revokedAt: new Date() });
  return null;
}

export async function logoutAll(actor: Actor) {
  await transaction(async session => {
    const updated = await Account.findOneAndUpdate({ _id: actor._id, sessionVersion: actor.sessionVersion, isActive: true },
      { $inc: { sessionVersion: 1 } }, { session });
    if (!updated) throw unauthorized();
    await Session.updateMany({ accountId: actor._id, sessionVersion: { $lte: actor.sessionVersion }, revokedAt: null },
      { revokedAt: new Date() }, { session });
  });
  return null;
}

export async function changePassword(actor: Actor, currentPassword: string, newPassword: string) {
  const account = await Account.findById(actor._id).select('+passwordHash');
  requireThat(account && await compare(currentPassword, account.passwordHash), 401,
    'The current password is incorrect.', 'INVALID_CREDENTIALS');
  const replacement = await passwordHash(newPassword);

  await transaction(async session => {
    const changed = await Account.findOneAndUpdate({
      _id: actor._id, isActive: true, sessionVersion: actor.sessionVersion, passwordHash: account.passwordHash,
    }, { passwordHash: replacement, $inc: { sessionVersion: 1 } }, { session });
    if (!changed) throw unauthorized();
    await Session.updateMany({ accountId: actor._id, revokedAt: null }, { revokedAt: new Date() }, { session });
    await audit(session, actor, 'changed_password', 'account', account);
  });
  return null;
}

import { type ClientSession, Types } from 'mongoose';
import type { DbSession } from './types.js';

export function asSession(session?: DbSession): ClientSession | undefined {
  return session as ClientSession | undefined;
}

export function isValidObjectId(id: string): boolean {
  return Types.ObjectId.isValid(id);
}

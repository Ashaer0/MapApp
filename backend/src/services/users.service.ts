import * as adminsRepository from '../repositories/admins.repository';
import { checkPassword, forgetUser, hashPassword } from './auth.service';
import type { Role } from '../types/users.types';
import { AppError } from '../utils/AppError';

export async function listUsers() {
  return adminsRepository.findAll();
}

export async function createUser(input: { username: string; password: string; role: Role; displayName: string | null }) {
  checkPassword(input.password);
  if (await adminsRepository.findByUsername(input.username)) throw AppError.conflict('This username is already taken');
  const id = await adminsRepository.insert(input.username, await hashPassword(input.password), input.role, input.displayName);
  return adminsRepository.findById(id);
}

// Role, name, on/off. An admin cannot lock themselves out, and the site always keeps one admin who can log in.
export async function updateUser(meId: number, id: number, input: { role: Role; displayName: string | null; disabled: boolean }) {
  const user = await adminsRepository.findById(id);
  if (!user) throw AppError.notFound('User not found');
  if (id === meId && (input.role !== user.role || input.disabled)) {
    throw AppError.badRequest('You cannot change your own role or switch off your own account');
  }
  const losesAdmin = user.role === 'admin' && !user.disabled && (input.role !== 'admin' || input.disabled);
  if (losesAdmin && (await adminsRepository.countActiveAdmins()) <= 1) {
    throw AppError.badRequest('This is the last admin: make another user admin first');
  }
  await adminsRepository.update(id, input);
  forgetUser(id);
  return adminsRepository.findById(id);
}

// A new password set by an admin (the user forgot theirs). Ends the user's sessions.
export async function resetPassword(id: number, password: string) {
  if (!(await adminsRepository.findById(id))) throw AppError.notFound('User not found');
  checkPassword(password);
  await adminsRepository.setPassword(id, await hashPassword(password));
  forgetUser(id);
}

// Logs the user out everywhere (a lost laptop…)
export async function endSessions(id: number) {
  if (!(await adminsRepository.findById(id))) throw AppError.notFound('User not found');
  await adminsRepository.endSessions(id);
  forgetUser(id);
}

// What they wrote stays (created_by becomes empty)
export async function deleteUser(meId: number, id: number) {
  const user = await adminsRepository.findById(id);
  if (!user) throw AppError.notFound('User not found');
  if (id === meId) throw AppError.badRequest('You cannot delete your own account');
  if (user.role === 'admin' && !user.disabled && (await adminsRepository.countActiveAdmins()) <= 1) {
    throw AppError.badRequest('This is the last admin: make another user admin first');
  }
  await adminsRepository.deleteById(id);
  forgetUser(id);
}

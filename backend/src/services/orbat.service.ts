import * as orbatRepository from '../repositories/orbat.repository';
import * as sidesRepository from '../repositories/sides.repository';
import type { OrbatUnitInput } from '../types/orbat.types';
import { AppError } from '../utils/AppError';

export async function getUnits(country?: string) {
  return orbatRepository.findAll(country);
}

export async function createUnit(input: OrbatUnitInput, adminId: number) {
  await check(input, null);
  const id = await orbatRepository.insert(input, adminId);
  return orbatRepository.findById(id);
}

export async function updateUnit(id: number, input: OrbatUnitInput) {
  const before = await orbatRepository.findById(id);
  if (!before) throw AppError.notFound('Unit not found');
  await check(input, id);
  await orbatRepository.update(id, input);
  if (before.side_id !== input.sideId) await orbatRepository.moveSubtreeToSide(id, input.sideId);
  return orbatRepository.findById(id);
}

export async function setPosition(id: number, lng: number | null, lat: number | null) {
  if (!(await orbatRepository.setPosition(id, lng, lat))) throw AppError.notFound('Unit not found');
  return orbatRepository.findById(id);
}

export async function deleteUnit(id: number) {
  if ((await orbatRepository.deleteById(id)) === 0) throw AppError.notFound('Unit not found');
}

// The side must exist; the parent must exist, be on the same side, and not be the unit itself or one of its sub-units
async function check(input: OrbatUnitInput, id: number | null) {
  if (!(await sidesRepository.findById(input.sideId))) throw AppError.badRequest('Choose a side');
  if (input.parentId === null) return;
  if (input.parentId === id) throw AppError.badRequest('A unit cannot belong to itself');
  const parent = await orbatRepository.findById(input.parentId);
  if (!parent) throw AppError.badRequest('The unit it belongs to does not exist anymore');
  if (parent.side_id !== input.sideId) throw AppError.badRequest('A unit can only belong to a unit of the same side');
  if (id !== null && (await orbatRepository.ancestorIds(input.parentId)).includes(id)) {
    throw AppError.badRequest('A unit cannot belong to one of its own sub-units');
  }
}

import * as articlesRepository from '../repositories/articles.repository';
import * as historyRepository from '../repositories/history.repository';
import type { HistoryInput } from '../types/history.types';
import { AppError } from '../utils/AppError';
import { cleanArticleHtml, imageIdsIn, isEmptyHtml } from '../utils/articleHtml';
import { checkCountry } from './countries.service';

// ---------- Visitors ----------

export async function getPublishedStories() {
  return historyRepository.findPublished();
}

// A draft is "not found" for visitors
export async function getPublishedStory(id: number) {
    const story = await historyRepository.findById(id, true);
  if (!story || story.status !== 'published') throw AppError.notFound('Story not found');
  return story;
}

// ---------- Admin ----------

export async function getAllStories() {
  return historyRepository.findAllForAdmin();
}

export async function getStory(id: number) {
  const story = await historyRepository.findById(id);
  if (!story) throw AppError.notFound('Story not found');
  return story;
}

export async function createStory(input: HistoryInput, adminId: number) {
  const clean = await checkStory(input);
  const id = await historyRepository.insert(clean, adminId);
  return historyRepository.findById(id);
}

export async function updateStory(id: number, input: HistoryInput) {
  const clean = await checkStory(input);
  if (!(await historyRepository.update(id, clean))) throw AppError.notFound('Story not found');
  return historyRepository.findById(id);
}

export async function deleteStory(id: number) {
  if ((await historyRepository.deleteById(id)) === 0) throw AppError.notFound('Story not found');
}

// Checks what the database can't check alone, with messages the admin understands.
// Times are "YYYY-MM-DDTHH:MM" text, so comparing them as text compares them as times.
async function checkStory(input: HistoryInput): Promise<HistoryInput> {
  const why = isEmptyHtml(cleanArticleHtml(input.why)) ? '' : cleanArticleHtml(input.why);
  await checkCountry(input.countryCode);

  if (input.endsAt <= input.startsAt) throw AppError.badRequest('The timeline must end after it starts');
  const inside = (t: string) => t >= input.startsAt && t <= input.endsAt;

  input.steps.forEach((s, i) => {
    if (!inside(s.happensAt)) throw AppError.badRequest(`Step ${i + 1} ("${s.title}") is outside the timeline (${input.startsAt} → ${input.endsAt})`);
  });
  input.movers.forEach((m, i) => {
    const name = m.label || `${m.kind} ${i + 1}`;
    if (m.arrivesAt <= m.departsAt) throw AppError.badRequest(`Mover "${name}" must arrive after it leaves`);
    if (!inside(m.departsAt) || !inside(m.arrivesAt)) throw AppError.badRequest(`Mover "${name}" moves outside the timeline (${input.startsAt} → ${input.endsAt})`);
  });

  // Pictures: the cover, the step pictures, and any picture inside "Why"
  const imageIds = [input.coverImageId, ...input.steps.map((s) => s.imageId), ...imageIdsIn(why)].filter((id): id is number => id !== null);
  for (const id of new Set(imageIds)) {
    if (!(await articlesRepository.imageExists(id))) throw AppError.badRequest('A picture does not exist anymore. Remove it and upload it again.');
  }

  // Weapons: every one must exist, and be listed once
  const weaponIds = [...input.weapons.map((w) => w.weaponId), ...input.movers.map((m) => m.weaponId)].filter((id): id is number => id !== null);
  const found = await historyRepository.existingWeaponIds([...new Set(weaponIds)]);
  if (weaponIds.some((id) => !found.has(id))) throw AppError.badRequest('A weapon in this story was deleted. Choose it again.');
  if (new Set(input.weapons.map((w) => w.weaponId)).size !== input.weapons.length) throw AppError.badRequest('A weapon is listed twice in "Weapons used"');

  return { ...input, why };
}
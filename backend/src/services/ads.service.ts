// ads: the rules. Every visitor gets the same list, so it is kept in memory and read again
// only after the admin changes something (like the layers cache).
import * as adsRepository from '../repositories/ads.repository';
import type { AdUnitInput, PublicAdUnit } from '../types/ads.types';
import { AppError } from '../utils/AppError';

let cache: Promise<PublicAdUnit[]> | null = null;

export function getPublicAds(): Promise<PublicAdUnit[]> {
  if (cache === null) {
    const reading = adsRepository.findEnabled();
    cache = reading;
    reading.catch(() => {
      if (cache === reading) cache = null; // a failed read is not kept
    });
  }
  return cache;
}

function changed() {
  cache = null;
}

export function getAllAds() {
  return adsRepository.findAll();
}

export async function createAd(input: AdUnitInput) {
  const id = await adsRepository.insert(input);
  changed();
  return adsRepository.findById(id);
}

export async function updateAd(id: number, input: AdUnitInput) {
  if ((await adsRepository.update(id, input)) === 0) throw AppError.notFound('Ad unit not found');
  changed();
  return adsRepository.findById(id);
}

export async function setAdEnabled(id: number, enabled: boolean) {
  if ((await adsRepository.setEnabled(id, enabled)) === 0) throw AppError.notFound('Ad unit not found');
  changed();
}

export async function deleteAd(id: number) {
  if ((await adsRepository.deleteById(id)) === 0) throw AppError.notFound('Ad unit not found');
  changed();
}

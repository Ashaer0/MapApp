import * as imagesRepository from '../repositories/images.repository';
import { AppError } from '../utils/AppError';
import { pictureType } from '../utils/kmzPictures';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB: every visitor downloads it, so keep pictures light

export async function getImage(id: number) {
  const image = await imagesRepository.findImage(id);
  if (!image) throw AppError.notFound('Picture not found');
  return image;
}

// A picture the admin uploads (for an article, a history story or an event card) → its id and its address
export async function uploadImage(data: Buffer): Promise<{ id: number; url: string }> {
  if (data.length > MAX_IMAGE_BYTES) throw AppError.badRequest('The picture is too big (max 2 MB). Make it smaller and try again.');
  // Checked from its bytes, not its name: only real PNG / JPEG / GIF / WEBP (no SVG: it can hold scripts)
  const contentType = pictureType(data);
  if (!contentType) throw AppError.badRequest('Only PNG, JPEG, GIF or WEBP pictures');

  const id = await imagesRepository.insertImage(contentType, data);
  // A good moment to tidy up: remove pictures nobody uses anymore (older than a day)
  await imagesRepository.deleteUnusedImages();
  return { id, url: `/api/images/${id}` };
}
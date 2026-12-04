import sharp from "sharp";
import { storageGet, storageGetIfExists, storagePut } from "./storage";

/** Longest edge of the public Members-page card. 3-column grid is ~373px, 2x is ~746px. */
export const CARD_SIZE = 800;

export function cardVariantKey(originalKey: string): string {
  return `photos/card/${originalKey}.webp`;
}

export async function createCardVariant(input: Buffer): Promise<Buffer> {
  return sharp(input)
    .rotate()
    .resize(CARD_SIZE, CARD_SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80, effort: 4 })
    .toBuffer();
}

/** Store a card-sized WebP beside the original. Failures are ignored so an upload still saves. */
export async function storeCardVariant(originalKey: string, original: Buffer): Promise<void> {
  try {
    const variant = await createCardVariant(original);
    await storagePut(cardVariantKey(originalKey), variant, "image/webp");
  } catch (error) {
    console.error(
      "[member-photo] could not store card variant",
      originalKey,
      error instanceof Error ? error.message.split("\n")[0] : error,
    );
  }
}

/** Prefer the stored card variant; build and keep it if it is missing. Falls back to the original. */
export async function loadCardPhoto(originalKey: string): Promise<{ body: Buffer; mime: string }> {
  const variantKey = cardVariantKey(originalKey);
  const stored = await storageGetIfExists(variantKey);
  if (stored) return { body: stored, mime: "image/webp" };
  const original = await storageGet(originalKey);
  try {
    const variant = await createCardVariant(original);
    await storagePut(variantKey, variant, "image/webp").catch(() => undefined);
    return { body: variant, mime: "image/webp" };
  } catch (error) {
    console.error(
      "[member-photo] could not build card variant",
      originalKey,
      error instanceof Error ? error.message.split("\n")[0] : error,
    );
    const mime = originalKey.endsWith(".png") ? "image/png" : originalKey.endsWith(".webp") ? "image/webp" : "image/jpeg";
    return { body: original, mime };
  }
}

export const PUBLIC_PHOTO_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=31536000, immutable",
  "Netlify-CDN-Cache-Control": "public, durable, max-age=31536000, stale-while-revalidate=86400",
  "CDN-Cache-Control": "public, durable, max-age=31536000, stale-while-revalidate=86400",
  // Replace the OpenNext default (RSC headers/cookies) so the Edge can cache a stable key.
  // v and s must be in the key so a new photo, or a card variant, is not served from an old entry.
  "Netlify-Vary": "query=v|s|submitted",
} as const;

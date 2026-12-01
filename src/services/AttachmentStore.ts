/**
 * Local persistence for attached images.
 *
 * Uses expo-file-system on native platforms and localStorage on web so that
 * attachment history survives reloads across all platforms.
 */

import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { AttachmentRecord } from '../types';

const WEB_STORAGE_KEY = 'photo_capture_attachments_v1';
const HEAVY_DATA_URI_THRESHOLD = 32_000;
const MAX_FALLBACK_RECORDS = 15;

const getStoreUri = (): string | null => {
  const dir =
    (FileSystem as unknown as { documentDirectory?: string; cacheDir?: string })
      .documentDirectory ??
    (FileSystem as unknown as { cacheDir?: string }).cacheDir;
  return dir ? `${dir}attachments.json` : null;
};

function isHeavyDataUri(value?: string): boolean {
  return (
    typeof value === 'string' &&
    value.startsWith('data:') &&
    value.length > HEAVY_DATA_URI_THRESHOLD
  );
}

function stripHeavyUrisFromRecord(record: AttachmentRecord): AttachmentRecord {
  return {
    ...record,
    uri: isHeavyDataUri(record.uri) ? '' : record.uri,
    thumbnailUri: isHeavyDataUri(record.thumbnailUri) ? '' : record.thumbnailUri,
    photos: Array.isArray(record.photos)
      ? record.photos.map((photo) => ({
          ...photo,
          uri: isHeavyDataUri(photo.uri) ? '' : photo.uri,
          thumbnailUri: isHeavyDataUri(photo.thumbnailUri) ? '' : photo.thumbnailUri,
        }))
      : record.photos,
  };
}

function writeWebStorageWithQuotaFallback(records: AttachmentRecord[]): void {
  if (typeof localStorage === 'undefined') return;

  // 1. Try saving full records with compact JSON (no pretty-print whitespace overhead)
  try {
    localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(records));
    return;
  } catch {
    // Fall through to quota-safe fallbacks
  }

  // 2. Strip heavy base64 data URIs from older records (keep newest record intact if possible)
  const newestFirst = records.map((rec, idx) =>
    idx === 0 ? rec : stripHeavyUrisFromRecord(rec)
  );
  try {
    localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(newestFirst));
    return;
  } catch {
    // Fall through
  }

  // 3. Strip heavy base64 data URIs from all records
  const allStripped = records.map(stripHeavyUrisFromRecord);
  try {
    localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(allStripped));
    return;
  } catch {
    // Fall through
  }

  // 4. Trim older history entries and retry
  let capped = allStripped.slice(0, MAX_FALLBACK_RECORDS);
  while (capped.length > 0) {
    try {
      localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(capped));
      return;
    } catch {
      capped = capped.slice(0, Math.floor(capped.length / 2));
    }
  }

  // Last resort: store just the latest stripped record
  if (allStripped.length > 0) {
    localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify([allStripped[0]]));
  }
}

export class AttachmentStore {
  static async load(): Promise<AttachmentRecord[]> {
    try {
      if (Platform.OS === 'web') {
        const raw =
          typeof localStorage !== 'undefined'
            ? localStorage.getItem(WEB_STORAGE_KEY)
            : null;
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as AttachmentRecord[]) : [];
      }

      const uri = getStoreUri();
      if (!uri) return [];
      const { exists } = await FileSystem.getInfoAsync(uri);
      if (!exists) return [];
      const contents = await FileSystem.readAsStringAsync(uri);
      const parsed = JSON.parse(contents);
      return Array.isArray(parsed) ? (parsed as AttachmentRecord[]) : [];
    } catch {
      return [];
    }
  }

  static async save(records: AttachmentRecord[]): Promise<void> {
    if (Platform.OS === 'web') {
      writeWebStorageWithQuotaFallback(records);
      return;
    }

    const serialized = JSON.stringify(records, null, 2);
    const uri = getStoreUri();
    if (!uri) return;
    await FileSystem.writeAsStringAsync(uri, serialized);
  }

  static async add(record: AttachmentRecord): Promise<AttachmentRecord[]> {
    const current = (await this.load()).filter((r) => r.id !== record.id);
    const updated = [record, ...current];
    await this.save(updated);
    return updated;
  }

  static async remove(id: string): Promise<AttachmentRecord[]> {
    const current = await this.load();
    const updated = current.filter((r) => r.id !== id);
    await this.save(updated);
    return updated;
  }

  static async clear(): Promise<void> {
    await this.save([]);
  }
}

export const attachmentStore = AttachmentStore;
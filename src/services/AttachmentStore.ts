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
const getStoreUri = (): string | null => {
  const dir = (FileSystem as unknown as { documentDirectory?: string; cacheDir?: string }).documentDirectory
    ?? (FileSystem as unknown as { cacheDir?: string }).cacheDir;
  return dir ? `${dir}attachments.json` : null;
};

export class AttachmentStore {
  static async load(): Promise<AttachmentRecord[]> {
    try {
      if (Platform.OS === 'web') {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(WEB_STORAGE_KEY) : null;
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
    const serialized = JSON.stringify(records, null, 2);
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(WEB_STORAGE_KEY, serialized);
      }
      return;
    }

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

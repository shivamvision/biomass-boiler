/**
 * Offline documentation: manuals the engineer explicitly saves to the device.
 *
 * Files live in <documents>/offline-documents/<id>.<ext>. An index in
 * AsyncStorage keeps each document's full metadata (including the text preview)
 * so a saved manual can be found, read and opened with no connection at all.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { startActivityAsync } from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { ApiError, api, documentFileUrl, refreshAccessToken, tokenStore } from '@/lib/api';
import type { DocumentDetail } from '@/types';

const INDEX_KEY = 'bb.offline.index.v1';
const FLAG_GRANT_READ_URI_PERMISSION = 1;

export interface SavedDocument {
  document: DocumentDetail;
  fileUri: string;
  savedAt: string;
}

type Index = Record<string, SavedDocument>;

let index: Index = {};
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  index = { ...index };
  listeners.forEach((listener) => listener());
}

async function persist() {
  await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(index));
}

function offlineDirectory() {
  const dir = new Directory(Paths.document, 'offline-documents');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function cacheDirectory() {
  const dir = new Directory(Paths.cache, 'opened-documents');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export async function loadOfflineIndex() {
  if (loaded) return;
  try {
    const raw = await AsyncStorage.getItem(INDEX_KEY);
    const parsed: Index = raw ? JSON.parse(raw) : {};
    // Drop entries whose file was removed by the OS or a reinstall.
    index = Object.fromEntries(
      Object.entries(parsed).filter(([, saved]) => new File(saved.fileUri).exists),
    );
  } catch {
    index = {};
  }
  loaded = true;
  emit();
}

async function download(documentId: string, destination: File): Promise<File> {
  const attempt = () =>
    File.downloadFileAsync(documentFileUrl(documentId), destination, {
      headers: tokenStore.access ? { Authorization: `Bearer ${tokenStore.access}` } : {},
      idempotent: true,
    });
  try {
    return await attempt();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/\b401\b/.test(message) && (await refreshAccessToken())) return attempt();
    if (/\b(404|410)\b/.test(message)) {
      throw new ApiError(404, 'This file is no longer available on the server.');
    }
    throw new ApiError(0, "Download failed. Check your connection and try again.");
  }
}

export async function saveForOffline(documentId: string): Promise<SavedDocument> {
  // Fetching the detail first also refreshes an expired access token before
  // the download, and captures the text preview for offline reading.
  const document = await api.getDocument(documentId);
  const file = await download(
    documentId,
    new File(offlineDirectory(), `${document.id}.${document.extension}`),
  );
  const saved: SavedDocument = {
    document,
    fileUri: file.uri,
    savedAt: new Date().toISOString(),
  };
  index[documentId] = saved;
  emit();
  await persist();
  return saved;
}

export async function removeOffline(documentId: string) {
  const saved = index[documentId];
  if (!saved) return;
  try {
    const file = new File(saved.fileUri);
    if (file.exists) file.delete();
  } catch {
    /* already gone */
  }
  delete index[documentId];
  emit();
  await persist();
}

export async function removeAllOffline() {
  await Promise.all(Object.keys(index).map((id) => removeOffline(id)));
}

export function getSaved(documentId: string): SavedDocument | undefined {
  return index[documentId];
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOfflineLibrary(): Index {
  return useSyncExternalStore(subscribe, () => index);
}

export function useSavedDocument(documentId: string | undefined) {
  const library = useOfflineLibrary();
  return documentId ? library[documentId] : undefined;
}

/**
 * Local file for a document: the saved copy when there is one, otherwise a
 * throwaway download into the cache directory.
 */
export async function localFileFor(document: { id: string; extension: string }): Promise<File> {
  const saved = index[document.id];
  if (saved) {
    const file = new File(saved.fileUri);
    if (file.exists) return file;
  }
  return download(document.id, new File(cacheDirectory(), `${document.id}.${document.extension}`));
}

/**
 * Hand a file to the OS. Android opens the default viewer for the MIME type;
 * iOS callers render PDFs in-app instead (see documents/viewer), so this is
 * the share-sheet fallback there.
 */
export async function openExternally(file: File, mimeType: string) {
  if (Platform.OS === 'android') {
    try {
      await startActivityAsync('android.intent.action.VIEW', {
        data: file.contentUri,
        type: mimeType,
        flags: FLAG_GRANT_READ_URI_PERMISSION,
      });
      return;
    } catch {
      /* no app handles this type: fall back to the share sheet */
    }
  }
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: 'Open with' });
    return;
  }
  throw new Error('No app on this device can open this file.');
}

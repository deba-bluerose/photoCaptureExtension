import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { RootStackParamList } from '../navigation/RootNavigator';
import { AttachmentPhoto, AttachmentRecord, StagedPhoto, nextId } from '../types';
import { ScreenHeader } from '../components/ScreenHeader';
import { CameraOutlineIcon, GalleryOutlineIcon } from '../components/Icons';
import { pegaAttachment } from '../services/PegaAttachmentService';
import { attachmentStore } from '../services/AttachmentStore';
import { showAlert } from '../utils/alerts';
import { createSubmissionWithPhotos } from '../api/pegaApi';

type SubmissionRoute = RouteProp<RootStackParamList, 'Submission'> & {
  params?: {
    draftKey?: string;
    newCaseSessionId?: string;
  };
};

type DraftState = {
  title: string;
  description: string;
  stagedPhotos: StagedPhoto[];
  savedAt?: string;
};

const DRAFTS_STORAGE_KEY = 'photo_capture_drafts_v1';

// Module-level caches so they survive component remounts across Editor navigation
const draftByCaseKey = new Map<string, DraftState>();
let lastActiveDraft: DraftState | null = null;

async function persistDraftToStorage(key: string, draft: DraftState): Promise<void> {
  try {
    const isEmpty =
      !draft.title.trim() &&
      !draft.description.trim() &&
      draft.stagedPhotos.length === 0;

    if (Platform.OS === 'web') {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
      const mapObj: Record<string, DraftState> = raw ? JSON.parse(raw) : {};
      if (isEmpty) {
        delete mapObj[key];
      } else {
        mapObj[key] = draft;
      }
      try {
        localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(mapObj));
      } catch {
        // Ignore localStorage quota overflow on large web data URLs; in-memory draft remains active
      }
      return;
    }

    const raw = await AsyncStorage.getItem(DRAFTS_STORAGE_KEY);
    const mapObj: Record<string, DraftState> = raw ? JSON.parse(raw) : {};
    if (isEmpty) {
      delete mapObj[key];
    } else {
      mapObj[key] = draft;
    }
    await AsyncStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(mapObj));
  } catch {
    // Ignore storage persistence errors
  }
}

async function loadDraftFromStorage(key: string): Promise<DraftState | null> {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
      if (!raw) return null;
      const mapObj: Record<string, DraftState> = JSON.parse(raw);
      return mapObj[key] ?? null;
    }

    const raw = await AsyncStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return null;
    const mapObj: Record<string, DraftState> = JSON.parse(raw);
    return mapObj[key] ?? null;
  } catch {
    return null;
  }
}

const showMessage = showAlert;

export default function SubmissionScreen() {
  const isWeb = Platform.OS === 'web';
  const [webCameraOpen, setWebCameraOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<SubmissionRoute>();
  const rawCaseId = route.params?.caseId ?? '';
  const caseId = rawCaseId === '1042' ? '' : rawCaseId;
  const explicitDraftKey = route.params?.draftKey;
  const newCaseSessionId = route.params?.newCaseSessionId;
  const draftKey = explicitDraftKey || newCaseSessionId || caseId || '__default__';

  const initialDraft = draftByCaseKey.get(draftKey) ?? lastActiveDraft ?? undefined;
  

  const [title, setTitle] = useState(initialDraft?.title ?? '');
  const [titleError, setTitleError] = useState(false);
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>(
    initialDraft?.stagedPhotos ?? []
  );
  const [description, setDescription] = useState(initialDraft?.description ?? '');
  const [attaching, setAttaching] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [deletingDraft, setDeletingDraft] = useState(false);
  const [isSavedDraft, setIsSavedDraft] = useState(Boolean(initialDraft?.savedAt));
  const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(
    initialDraft?.savedAt ? 'Draft saved' : null
  );

  const lastProcessedCaptureIdRef = useRef<string | undefined>(undefined);
  const lastAppliedEditRef = useRef<string | null>(null);
  const activeDraftKeyRef = useRef(draftKey);
  const titleRef = useRef(initialDraft?.title ?? '');
  const descriptionRef = useRef(initialDraft?.description ?? '');


  const stagedPhotosRef = useRef<StagedPhoto[]>(initialDraft?.stagedPhotos ?? []);
  stagedPhotosRef.current = stagedPhotos;

  const syncDraftEverywhere = (
    nextTitle: string,
    nextDesc: string,
    nextPhotos: StagedPhoto[]
  ) => {
    const existing = draftByCaseKey.get(draftKey) ?? lastActiveDraft;
    const snapshot: DraftState = {
      title: nextTitle,
      description: nextDesc,
      stagedPhotos: nextPhotos,
      savedAt: existing?.savedAt,
    };
    draftByCaseKey.set(draftKey, snapshot);
    lastActiveDraft = snapshot;
  };

  const updateTitle = (nextTitle: string) => {
    titleRef.current = nextTitle;
    setTitle(nextTitle);
    if (titleError && nextTitle.trim()) {
      setTitleError(false);
    }
    syncDraftEverywhere(nextTitle, descriptionRef.current, stagedPhotosRef.current);
  };

  const updateDescription = (nextDesc: string) => {
    descriptionRef.current = nextDesc;
    setDescription(nextDesc);
    syncDraftEverywhere(titleRef.current, nextDesc, stagedPhotosRef.current);
  };

  // Sync state when switching between a brand-new case session and a saved draft
  useEffect(() => {
    if (activeDraftKeyRef.current === draftKey) return;
    activeDraftKeyRef.current = draftKey;

    const existing = draftByCaseKey.get(draftKey);
    if (existing) {
      setTitle(existing.title ?? '');
      setDescription(existing.description ?? '');
      setStagedPhotos(existing.stagedPhotos ?? []);
      setTitleError(false);
      setIsSavedDraft(Boolean(existing.savedAt));
      setLastSavedLabel(existing.savedAt ? 'Draft saved' : null);
      return;
    }

    setTitle('');
    setDescription('');
    setStagedPhotos([]);
    setTitleError(false);
    setIsSavedDraft(false);
    setLastSavedLabel(null);
  }, [draftKey]);

  // Hydrate persisted draft if in-memory draft wasn't already populated
  useEffect(() => {
    let active = true;
    if (draftByCaseKey.has(draftKey)) return;

    (async () => {
      const saved = await loadDraftFromStorage(draftKey);
      if (!active || !saved) return;
      draftByCaseKey.set(draftKey, saved);
      setTitle((prev) => {
        const next = prev || saved.title || '';
        titleRef.current = next;
        return next;
      });
      setDescription((prev) => {
        const next = prev || saved.description || '';
        descriptionRef.current = next;
        return next;
      });
      setStagedPhotos((prev) => (prev.length > 0 ? prev : saved.stagedPhotos ?? []));
      if (saved.savedAt) {
        setIsSavedDraft(true);
        setLastSavedLabel('Draft saved');
      }
    })();

    return () => {
      active = false;
    };
  }, [draftKey]);

  // Keep refs updated on every render
  titleRef.current = title;
  descriptionRef.current = description;
  stagedPhotosRef.current = stagedPhotos;

  // Restore any non-empty draft whenever SubmissionScreen becomes focused again
  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      const snap = draftByCaseKey.get(draftKey) ?? lastActiveDraft;
      if (!snap) return;

      if (snap.title && !titleRef.current) {
        titleRef.current = snap.title;
        setTitle(snap.title);
      }
      if (snap.description && !descriptionRef.current) {
        descriptionRef.current = snap.description;
        setDescription(snap.description);
      }
      if (snap.stagedPhotos?.length && stagedPhotosRef.current.length === 0) {
        stagedPhotosRef.current = snap.stagedPhotos;
        setStagedPhotos(snap.stagedPhotos);
      }
    });

    return unsubscribe;
  }, [navigation, draftKey]);

 // Only push to draftByCaseKey / lastActiveDraft when we actually have data (never clobber non-empty cache with empty initial values)
  useEffect(() => {
    const existing = draftByCaseKey.get(draftKey) ?? lastActiveDraft;
    const hasCurrentData =
      Boolean(title.trim()) || Boolean(description.trim()) || stagedPhotos.length > 0;
    const hasExistingData =
      Boolean(existing?.title?.trim()) ||
      Boolean(existing?.description?.trim()) ||
      (existing?.stagedPhotos?.length ?? 0) > 0;

    if (!hasCurrentData && hasExistingData) {
      return;
    }

    const nextSnapshot: DraftState = {
      title,
      description,
      stagedPhotos,
      savedAt: existing?.savedAt,
    };
    draftByCaseKey.set(draftKey, nextSnapshot);
    lastActiveDraft = nextSnapshot;
  }, [draftKey, title, description, stagedPhotos]);

  // Handle photo returned from CameraScreen
  useEffect(() => {
    const addedUris = route.params?.addedUris;
    const captureId = route.params?.captureId;
    if (!addedUris?.length) return;

    if (captureId && lastProcessedCaptureIdRef.current === captureId) {
      return;
    }
    if (captureId) {
      lastProcessedCaptureIdRef.current = captureId;
    }

    setStagedPhotos((prev) => [
      ...prev,
      ...addedUris.map((uri) => ({
        id: nextId('photo'),
        originalUri: uri,
        edited: false,
      })),
    ]);
    navigation.setParams({ addedUris: undefined, captureId: undefined });
  }, [route.params?.addedUris, route.params?.captureId, navigation]);

  // Handle edited photo returned from EditorScreen
  useEffect(() => {
    const editedPhotoId = route.params?.editedPhotoId;
    const editedUri = route.params?.editedUri;
    const editedAnnotations = route.params?.editedAnnotations;
    if (!editedPhotoId || !editedUri) return;

    const editKey = `${editedPhotoId}:${editedUri.length}:${editedUri.slice(-24)}`;
    if (lastAppliedEditRef.current === editKey) return;
    lastAppliedEditRef.current = editKey;

    const cachedDraft = draftByCaseKey.get(draftKey) ?? lastActiveDraft;
    const restoredTitle =
      cachedDraft?.title || lastActiveDraft?.title || titleRef.current || title;
    const restoredDesc =
      cachedDraft?.description ||
      lastActiveDraft?.description ||
      descriptionRef.current ||
      description;

    titleRef.current = restoredTitle;
    descriptionRef.current = restoredDesc;
    if (restoredTitle !== title) setTitle(restoredTitle);
    if (restoredDesc !== description) setDescription(restoredDesc);

    setStagedPhotos((prev) => {
      const candidates = [
        prev,
        cachedDraft?.stagedPhotos ?? [],
        lastActiveDraft?.stagedPhotos ?? [],
        stagedPhotosRef.current,
      ];
      const baseList = candidates.reduce(
        (best, curr) => (curr.length > best.length ? curr : best),
        [] as StagedPhoto[]
      );

      const foundIndex = baseList.findIndex((item) => item.id === editedPhotoId);
      const nextPhotos = foundIndex >= 0 ? [
            ...baseList.slice(0, foundIndex),
            {
              ...baseList[foundIndex],
              editedUri,
              edited: true,
              annotations: editedAnnotations ?? baseList[foundIndex].annotations,
            },
            ...baseList.slice(foundIndex + 1),
          ]
        : [
            ...baseList,
            {
              id: editedPhotoId,
              originalUri: editedUri,
              editedUri,
              edited: true,
              annotations: editedAnnotations,
            },
          ];

      stagedPhotosRef.current = nextPhotos;
      syncDraftEverywhere(restoredTitle, restoredDesc, nextPhotos);
      return nextPhotos;
    });

    navigation.setParams({
      editedPhotoId: undefined,
      editedUri: undefined,
      editedAnnotations: undefined,
    });
  }, [
    draftKey,
    title,
    description,
    route.params?.editedPhotoId,
    route.params?.editedUri,
    route.params?.editedAnnotations,
    navigation,
  ]);

  const stopWebStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setWebCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      stopWebStream();
    };
  }, []);

  useEffect(() => {
    if (isWeb && webCameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [isWeb, webCameraOpen]);

  const appendPhotosToStage = (uris: string[]) => {
    if (!uris.length) return;
    setStagedPhotos((prev) => [
      ...prev,
      ...uris.map((uri) => ({
        id: nextId('photo'),
        originalUri: uri,
        edited: false,
      })),
    ]);
  };

  const handleTakeNewPhoto = async () => {
    if (isWeb) {
      try {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
          showMessage(
            'Camera unavailable',
            'Browser camera requires HTTPS (or localhost) and camera permission.'
          );
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        streamRef.current = stream;
        setWebCameraOpen(true);
      } catch (error) {
        showMessage('Camera access failed', error instanceof Error ? error.message : String(error));
      }
      return;
    }

    try {
      const permission = await ImagePicker.getCameraPermissionsAsync();
      let granted = permission.status === 'granted';
      if (!granted) {
        const requested = await ImagePicker.requestCameraPermissionsAsync();
        granted = requested.status === 'granted';
      }
      if (!granted) {
        showMessage('Permission required', 'Please grant camera permission to take a photo.');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.9,
        cameraType: ImagePicker.CameraType.back,
      });

      if (!result.canceled && result.assets?.length) {
        appendPhotosToStage(result.assets.map((asset) => asset.uri));
      }
    } catch (error) {
      showMessage('Capture failed', error instanceof Error ? error.message : String(error));
    }
  };

  const handleCaptureWebFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    stopWebStream();
    appendPhotosToStage([dataUrl]);
  };

  const handleUploadFromLibrary = async () => {
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.getMediaLibraryPermissionsAsync();
        if (permission.status !== 'granted') {
          const requested = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (requested.status !== 'granted') {
            showMessage(
              'Permission required',
              'Please grant photo library access to choose an image.'
            );
            return;
          }
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        allowsMultipleSelection: true,
        quality: 0.9,
      });

      if (!result.canceled && result.assets?.length) {
        const additions: StagedPhoto[] = result.assets.map((asset) => ({
          id: nextId('photo'),
          originalUri: asset.uri,
          edited: false,
        }));
        setStagedPhotos((prev) => [...prev, ...additions]);
      }
    } catch (error) {
      showMessage('Error', error instanceof Error ? error.message : String(error));
    }
  };

  const handleOpenEditor = (photo: StagedPhoto) => {
  // Snapshot current state synchronously right before leaving for Editor
  const existing = draftByCaseKey.get(draftKey);
  draftByCaseKey.set(draftKey, {
    title: titleRef.current,
    description: descriptionRef.current,
    stagedPhotos,
    savedAt: existing?.savedAt,
  });

  navigation.navigate('Editor', {
    imageUri: photo.originalUri || photo.editedUri || '',
    photoId: photo.id,
    caseId,
    draftKey,
    initialAnnotations: photo.annotations ?? [],
  });
};

  const handleRemoveStaged = (id: string) => {
    setStagedPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSaveDraft = async () => {
    const hasAnyContent =
      Boolean(title.trim()) ||
      Boolean(description.trim()) ||
      stagedPhotos.length > 0;

    if (!hasAnyContent) {
      showMessage(
        'Nothing to save',
        'Add a title, description, or photo before saving a draft.'
      );
      return;
    }

    setSavingDraft(true);
    try {
      const nowIso = new Date().toISOString();
      const draftPayload: DraftState = {
        title,
        description,
        stagedPhotos,
        savedAt: nowIso,
      };
      draftByCaseKey.set(draftKey, draftPayload);
      await persistDraftToStorage(draftKey, draftPayload);
      setTitleError(false);
      setIsSavedDraft(true);
      setLastSavedLabel('Draft saved');
      showMessage(
        'Draft Saved',
        'Your draft has been saved. You can return anytime to finish and submit.'
      );
    } finally {
      setSavingDraft(false);
    }
  };

  const handleDeleteDraft = async () => {
    setDeletingDraft(true);
    try {
      draftByCaseKey.delete(draftKey);
      await persistDraftToStorage(draftKey, {
        title: '',
        description: '',
        stagedPhotos: [],
      });
      setTitle('');
      setDescription('');
      setStagedPhotos([]);
      setTitleError(false);
      setIsSavedDraft(false);
      setLastSavedLabel(null);
      navigation.navigate('Home');
    } finally {
      setDeletingDraft(false);
    }
  };

  function createRandomSubmissionId(): string {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return `sub_${globalThis.crypto.randomUUID()}`;
    }
    const randomPart = Math.random().toString(36).slice(2, 10);
    return `sub_${Date.now()}_${randomPart}`;
  }

  const handleAttachToCase = async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError(true);
      showMessage('Title required', 'Please enter a title for this submission.');
      return;
    }

    if (stagedPhotos.length === 0) {
      showMessage('No photos selected', 'Capture or upload at least one photo before attaching.');
      return;
    }

    setAttaching(true);
    try {
      const trimmedDesc = description.trim();
      const safePrefix =
        (caseId || trimmedTitle).replace(/[^a-zA-Z0-9]/g, '_') || 'submission';

      // Collect file sizes (on native) and prepare photo payloads for Pega upload
      const preparedFiles: { uri: string; name: string; type: string; size: number; edited: boolean }[] = [];

      for (let i = 0; i < stagedPhotos.length; i++) {
        const photo = stagedPhotos[i];
        const finalUri = photo.editedUri ?? photo.originalUri;
        let size = 0;

        if (Platform.OS !== 'web') {
          try {
            const info = await FileSystem.getInfoAsync(finalUri);
            if (info.exists) {
              size = (info as { size?: number }).size ?? 0;
            }
          } catch {
            // ignore file size lookup errors
          }
        }

        preparedFiles.push({
          uri: finalUri,
          name: `inspection_${safePrefix}_${Date.now()}_${i + 1}.png`,
          type: 'image/png',
          size,
          edited: photo.edited,
        });
      }

      // 1. Upload photos, create "Photo app 2" case, link attachments, and submit Title & Description
      
      const coverUri = preparedFiles[0]?.uri || '';
      const isHttpUrl = /^https?:\/\//i.test(coverUri);

      const created = await createSubmissionWithPhotos({
        caseTypeID: 'MyOrg-TravelBo-Work-PhotoApp2',
        content: {
          Title: trimmedTitle,
          Description: trimmedDesc,
          ...(isHttpUrl ? { PhotoUrl: coverUri } : {}),
        },
        files: preparedFiles.map(({ uri, name, type }) => ({ uri, name, type })),
      });

      const resolvedCaseId = created.caseId || caseId;
      const totalSize = preparedFiles.reduce((sum, f) => sum + f.size, 0);
      const attachedPhotos: AttachmentPhoto[] = preparedFiles.map((file, idx) => ({
        id: created.uploadedFiles[idx]?.id ?? nextId('img'),
        uri: file.uri,
        thumbnailUri: file.uri,
        name: file.name,
        edited: file.edited,
        size: file.size,
      }));

      // 2. Save local record using the real Pega caseId
      const cover = attachedPhotos[0];
      const record: AttachmentRecord = {
        id: resolvedCaseId,
        uri: cover.uri,
        thumbnailUri: cover.thumbnailUri,
        photos: attachedPhotos,
        name: cover.name,
        title: trimmedTitle,
        description: trimmedDesc,
        edited: attachedPhotos.some((p) => p.edited),
        size: totalSize,
        contentType: 'image/png',
        createdAt: new Date().toISOString(),
        caseId: resolvedCaseId,
      };

      await attachmentStore.add(record);

      // 3. Clear draft & reset form state
      draftByCaseKey.delete(draftKey);
      await persistDraftToStorage(draftKey, {
        title: '',
        description: '',
        stagedPhotos: [],
      });

      setTitle('');
      setTitleError(false);
      setStagedPhotos([]);
      setDescription('');
      setIsSavedDraft(false);
      setLastSavedLabel(null);
      setAttaching(false);

      navigation.navigate('History', { caseId: resolvedCaseId });
    } catch (error) {
      setAttaching(false);
      showMessage('Attach failed', error instanceof Error ? error.message : String(error));
    }
  };

  const slotCount = Math.max(3, stagedPhotos.length);
  const slots = Array.from({ length: slotCount }, (_, idx) => stagedPhotos[idx] ?? null);
  const headerTitle = 'Submit Case';
  const isBusy = attaching || savingDraft || deletingDraft;

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={headerTitle}
        onBack={() => navigation.navigate('Home')}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        {lastSavedLabel ? (
          <View style={styles.draftBanner}>
            <Text style={styles.draftBannerText}>{lastSavedLabel}</Text>
          </View>
        ) : null}

        <Text style={styles.stepTitle}>
          Submission Title <Text style={styles.requiredStar}>*</Text>
        </Text>
        <TextInput
          style={[styles.titleInput, titleError && styles.inputError]}
          placeholder="Enter a title for this submission (required)..."
          placeholderTextColor="#9CA3AF"
          value={title}
          onChangeText={updateTitle}
        />
        {titleError && (
          <Text style={styles.errorText}>Submission title is required.</Text>
        )}

        <Text style={[styles.stepTitle, styles.stepSpacing]}>1. Capture or Choose</Text>
        <View style={styles.actionRow}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.actionCard}
            onPress={handleTakeNewPhoto}
          >
            <CameraOutlineIcon size={32} color="#1F2937" />
            <Text style={styles.actionLabel}>Take New{'\n'}Photo</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.actionCard}
            onPress={handleUploadFromLibrary}
          >
            <GalleryOutlineIcon size={32} color="#1F2937" />
            <Text style={styles.actionLabel}>Upload from{'\n'}Library</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.stepTitle, styles.stepSpacing]}>2. Add Description</Text>
        <TextInput
          style={styles.descriptionInput}
          placeholder="Describe what you're attaching..."
          placeholderTextColor="#9CA3AF"
          value={description}
          onChangeText={updateDescription}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
        />

        <Text style={[styles.stepTitle, styles.stepSpacing]}>3. Review & Submit</Text>
        <Text style={styles.helperText}>
          Tap a thumbnail to annotate or review before attaching.
        </Text>

        <View style={styles.thumbGrid}>
          {slots.map((photo, index) => {
            if (!photo) {
              return <View key={`empty_${index}`} style={styles.emptySlot} />;
            }
            return (
              <TouchableOpacity
                key={photo.id}
                activeOpacity={0.85}
                style={styles.thumbSlot}
                onPress={() => handleOpenEditor(photo)}
              >
                <Image
                  key={photo.id}
                  source={{ uri: photo.editedUri || photo.originalUri }}
                  style={styles.thumbImage}
                  onError={(e) => {
                    console.warn(
                      'Thumb onError:',
                      photo.id,
                      e.nativeEvent?.error,
                      (photo.editedUri || '').slice(0, 40)
                    );
                    if (photo.editedUri) {
                      setStagedPhotos((prev) =>
                        prev.map((p) =>
                          p.id === photo.id ? { ...p, editedUri: undefined, edited: false } : p
                        )
                      );
                    }
                  }}
                />

                {photo.edited && (
                  <View style={styles.editedBadge}>
                    <Text style={styles.editedBadgeText}>Edited</Text>
                  </View>
                )}
                <TouchableOpacity
                  style={styles.removeBadge}
                  onPress={() => handleRemoveStaged(photo.id)}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Text style={styles.removeBadgeText}>×</Text>
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.footerSafeArea}>
        <View style={styles.footer}>
          {isSavedDraft && (
            <TouchableOpacity
              activeOpacity={0.85}
              style={[styles.deleteDraftButton, isBusy && styles.attachButtonDisabled]}
              onPress={handleDeleteDraft}
              disabled={isBusy}
            >
              {deletingDraft ? (
                <ActivityIndicator color="#DC2626" />
              ) : (
                <Text style={styles.deleteDraftButtonText}>Delete</Text>
              )}
            </TouchableOpacity>
          )}

          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.draftButton, isBusy && styles.attachButtonDisabled]}
            onPress={handleSaveDraft}
            disabled={isBusy}
          >
            {savingDraft ? (
              <ActivityIndicator color="#1F2937" />
            ) : (
              <Text style={styles.draftButtonText}>Save as Draft</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.9}
            style={[
              styles.attachButton,
              styles.attachButtonFlex,
              isBusy && styles.attachButtonDisabled,
            ]}
            onPress={handleAttachToCase}
            disabled={isBusy}
          >
            {attaching ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.attachButtonText}>Submit Case</Text>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {isWeb && (
        <Modal
          visible={webCameraOpen}
          animationType="fade"
          transparent={false}
          onRequestClose={stopWebStream}
        >
          <View style={styles.webCameraModal}>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: '100%',
                maxHeight: '75vh',
                objectFit: 'contain',
                backgroundColor: '#000000',
              }}
            />
            <canvas ref={canvasRef} style={{ display: 'none' }} />

            <View style={styles.webCameraActions}>
              <TouchableOpacity style={styles.captureBtn} onPress={handleCaptureWebFrame}>
                <Text style={styles.captureBtnText}>Capture Photo</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelCameraBtn} onPress={stopWebStream}>
                <Text style={styles.cancelCameraText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    ...(Platform.OS === 'web'
      ? ({ height: '100vh', maxHeight: '100vh', overflow: 'hidden' } as any)
      : null),
  },
  scroll: {
    flex: 1,
    minHeight: 0,
    ...(Platform.OS === 'web'
      ? ({ overflowY: 'auto', WebkitOverflowScrolling: 'touch' } as any)
      : null),
  },
  content: {
    padding: 18,
    paddingBottom: 40,
    flexGrow: 1,
  },
  draftBanner: {
    alignSelf: 'flex-start',
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 12,
  },
  draftBannerText: {
    color: '#1D4ED8',
    fontSize: 12,
    fontWeight: '600',
  },
  stepTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 10,
  },
  requiredStar: {
    color: '#DC2626',
  },
  titleInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: '#111827',
    backgroundColor: '#FFFFFF',
  },
  inputError: {
    borderColor: '#DC2626',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 12.5,
    marginTop: 6,
    fontWeight: '500',
  },
  stepSpacing: {
    marginTop: 22,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  actionCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingVertical: 22,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  actionLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#111827',
    textAlign: 'center',
    lineHeight: 18,
  },
  descriptionInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: '#111827',
    minHeight: 86,
    backgroundColor: '#FFFFFF',
  },
  helperText: {
    fontSize: 12.5,
    color: '#6B7280',
    marginTop: -6,
    marginBottom: 12,
  },
  thumbGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  emptySlot: {
    width: '31%',
    height: 104,
    borderRadius: 8,
    backgroundColor: '#E2E5EA',
  },
  thumbSlot: {
    width: '31%',
    height: 104,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#E5E7EB',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  editedBadge: {
    position: 'absolute',
    top: 5,
    left: 5,
    backgroundColor: 'rgba(17, 24, 39, 0.78)',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  editedBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  removeBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBadgeText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 16,
  },
  footerSafeArea: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  footer: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  deleteDraftButton: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    paddingVertical: 15,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteDraftButtonText: {
    color: '#DC2626',
    fontSize: 14,
    fontWeight: '700',
  },
  draftButton: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    paddingVertical: 15,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftButtonText: {
    color: '#1F2937',
    fontSize: 14,
    fontWeight: '700',
  },
  attachButton: {
    backgroundColor: '#0E9476',
    borderRadius: 10,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachButtonFlex: {
    flex: 1,
  },
  attachButtonDisabled: {
    opacity: 0.7,
  },
  attachButtonText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
  },
  webCameraModal: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  webCameraActions: {
    marginTop: 18,
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
    gap: 12,
  },
  captureBtn: {
    backgroundColor: '#1D6FF2',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 24,
    width: '100%',
    alignItems: 'center',
  },
  captureBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  cancelCameraBtn: {
    paddingVertical: 8,
  },
  cancelCameraText: {
    color: '#D1D5DB',
    fontSize: 14,
    fontWeight: '600',
  },
});

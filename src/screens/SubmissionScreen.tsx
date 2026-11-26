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

import { RootStackParamList } from '../navigation/RootNavigator';
import { AttachmentPhoto, AttachmentRecord, StagedPhoto, nextId } from '../types';
import { ScreenHeader } from '../components/ScreenHeader';
import { CameraOutlineIcon, GalleryOutlineIcon } from '../components/Icons';
import { pegaAttachment } from '../services/PegaAttachmentService';
import { attachmentStore } from '../services/AttachmentStore';
import { showAlert } from '../utils/alerts';

type SubmissionRoute = RouteProp<RootStackParamList, 'Submission'>;

const showMessage = showAlert;

export default function SubmissionScreen() {
  const isWeb = Platform.OS === 'web';
  const [webCameraOpen, setWebCameraOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<SubmissionRoute>();
  console.log('SubmissionScreen route.params:', route.params);
  const caseId = route.params?.caseId ?? '';
  const address = route.params?.address ?? '';

  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState(false);
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [description, setDescription] = useState('');
  const [attaching, setAttaching] = useState(false);

  const lastProcessedCaptureIdRef = React.useRef<string | undefined>(undefined);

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

    setStagedPhotos((prev) =>
      prev.map((item) =>
        item.id === editedPhotoId
          ? {
              ...item,
              editedUri,
              edited: true,
              annotations: editedAnnotations ?? item.annotations,
            }
          : item
      )
    );
    navigation.setParams({
      editedPhotoId: undefined,
      editedUri: undefined,
      editedAnnotations: undefined,
    });
  }, [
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
    navigation.navigate('Editor', {
      imageUri: photo.originalUri,
      photoId: photo.id,
      caseId,
      address,
      initialAnnotations: photo.annotations,
    });
  };

  const handleRemoveStaged = (id: string) => {
    setStagedPhotos((prev) => prev.filter((p) => p.id !== id));
  };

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
      const existingRecords = await attachmentStore.load();
      const existingRecordIndex = caseId
        ? existingRecords.findIndex((r) => r.caseId === caseId)
        : -1;

      const attachedPhotos: AttachmentPhoto[] = [];
      let totalSize = 0;
      const safePrefix = (caseId || trimmedTitle).replace(/[^a-zA-Z0-9]/g, '_') || 'submission';

      for (const photo of stagedPhotos) {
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

        const fileName = `inspection_${safePrefix}_${Date.now()}_${attachedPhotos.length + 1}.png`;
        const result = await pegaAttachment.attachFile({
          uri: finalUri,
          name: fileName,
          contentType: 'image/png',
          caseId,
        });

        if (!result.success) {
          setAttaching(false);
          showMessage('Attach failed', result.error ?? 'Unknown error');
          return;
        }

        totalSize += size;
        attachedPhotos.push({
          id: result.attachmentId ?? nextId('img'),
          uri: finalUri,
          thumbnailUri: finalUri,
          name: fileName,
          edited: photo.edited,
          size,
        });
      }

      const trimmedDesc = description.trim();
      const cover = attachedPhotos[0];

      let record: AttachmentRecord;
      if (existingRecordIndex >= 0) {
        const existingRecord = existingRecords[existingRecordIndex];
        record = {
          id: existingRecord.id,
          uri: cover.uri,
          thumbnailUri: cover.thumbnailUri,
          photos: [...(existingRecord.photos ?? []), ...attachedPhotos],
          name: cover.name,
          title: trimmedTitle,
          photoType: 'Exterior',
          description: trimmedDesc,
          edited: attachedPhotos.some((p) => p.edited) || existingRecord.edited,
          size: totalSize + (existingRecord.size ?? 0),
          contentType: 'image/png',
          createdAt: new Date().toISOString(),
          caseId,
        };
        const updatedRecords = [
          record,
          ...existingRecords.filter((_, i) => i !== existingRecordIndex),
        ];
        await attachmentStore.save(updatedRecords);
      } else {
        record = {
          id: nextId('sub'),
          uri: cover.uri,
          thumbnailUri: cover.thumbnailUri,
          photos: attachedPhotos,
          name: cover.name,
          title: trimmedTitle,
          photoType: 'Exterior',
          description: trimmedDesc,
          edited: attachedPhotos.some((p) => p.edited),
          size: totalSize,
          contentType: 'image/png',
          createdAt: new Date().toISOString(),
          caseId,
        };
        await attachmentStore.add(record);
      }

      setTitle('');
      setTitleError(false);
      setStagedPhotos([]);
      setDescription('');
      setAttaching(false);

      navigation.navigate('History', { caseId });
    } catch (error) {
      setAttaching(false);
      showMessage('Attach failed', error instanceof Error ? error.message : String(error));
    }
  };

  const slotCount = Math.max(3, stagedPhotos.length);
  const slots = Array.from({ length: slotCount }, (_, idx) => stagedPhotos[idx] ?? null);
  const headerTitle = caseId ? `Submit Case - ${caseId}` : 'Submit Case';

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={headerTitle}
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        <Text style={styles.stepTitle}>
          Submission Title <Text style={styles.requiredStar}>*</Text>
        </Text>
        <TextInput
          style={[styles.titleInput, titleError && styles.inputError]}
          placeholder="Enter a title for this submission (required)..."
          placeholderTextColor="#9CA3AF"
          value={title}
          onChangeText={(text) => {
            setTitle(text);
            if (titleError && text.trim()) {
              setTitleError(false);
            }
          }}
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
          onChangeText={setDescription}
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
                  source={{ uri: photo.editedUri ?? photo.originalUri }}
                  style={styles.thumbImage}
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
          <TouchableOpacity
            activeOpacity={0.9}
            style={[styles.attachButton, attaching && styles.attachButtonDisabled]}
            onPress={handleAttachToCase}
            disabled={attaching}
          >
            {attaching ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.attachButtonText}>Attach to Case</Text>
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
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  attachButton: {
    backgroundColor: '#0E9476',
    borderRadius: 10,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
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
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<SubmissionRoute>();

  const caseId = route.params?.caseId ?? 'Claim #1042';
  const address = route.params?.address ?? '123 Main St';

  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [description, setDescription] = useState('');
  const [attaching, setAttaching] = useState(false);

  // Handle photo returned from CameraScreen
  useEffect(() => {
    const addedUris = route.params?.addedUris;
    if (!addedUris?.length) return;
    setStagedPhotos((prev) => [
      ...prev,
      ...addedUris.map((uri) => ({
        id: nextId('photo'),
        originalUri: uri,
        edited: false,
      })),
    ]);
    navigation.setParams({ addedUris: undefined });
  }, [route.params?.addedUris, navigation]);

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

  const handleTakeNewPhoto = () => {
    navigation.navigate('Camera', { caseId, address });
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
    if (stagedPhotos.length === 0) {
      showMessage('No photos selected', 'Capture or upload at least one photo before attaching.');
      return;
    }

    setAttaching(true);
    try {
      const existingRecords = await attachmentStore.load();
      // Check if a record with the same caseId already exists
      const existingRecordIndex = existingRecords.findIndex(
        (r) => r.caseId === caseId
      );

      const attachedPhotos: AttachmentPhoto[] = [];
      let totalSize = 0;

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

        const fileName = `inspection_${caseId.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}_${attachedPhotos.length + 1}.png`;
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
      const title =
        attachedPhotos.length > 1
          ? `Exterior Photos (${attachedPhotos.length}) #${existingRecords.length + 1}`
          : `Exterior Photo ${existingRecords.length + 1}`;

      let record: AttachmentRecord;
      if (existingRecordIndex >= 0) {
        // Update existing record with new photos merged in
        const existingRecord = existingRecords[existingRecordIndex];
        record = {
          id: existingRecord.id,
          uri: cover.uri,
          thumbnailUri: cover.thumbnailUri,
          photos: [...(existingRecord.photos ?? []), ...attachedPhotos],
          name: cover.name,
          title,
          photoType: 'Exterior',
          description: trimmedDesc || 'Passenger side damage',
          edited: attachedPhotos.some((p) => p.edited) || existingRecord.edited,
          size: totalSize + (existingRecord.size ?? 0),
          contentType: 'image/png',
          createdAt: new Date().toISOString(),
          caseId,
        };
        // Replace the existing record in the array
        const updatedRecords = [record, ...existingRecords.filter((_, i) => i !== existingRecordIndex)];
        await attachmentStore.save(updatedRecords);
      } else {
        // Create new record
        record = {
          id: nextId('sub'),
          uri: cover.uri,
          thumbnailUri: cover.thumbnailUri,
          photos: attachedPhotos,
          name: cover.name,
          title,
          photoType: 'Exterior',
          description: trimmedDesc || 'Passenger side damage',
          edited: attachedPhotos.some((p) => p.edited),
          size: totalSize,
          contentType: 'image/png',
          createdAt: new Date().toISOString(),
          caseId,
        };
        await attachmentStore.add(record);
      }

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

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={`Submit Photographs - ${caseId}`}
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.stepTitle}>1. Capture or Choose</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: 18,
    paddingBottom: 28,
  },
  stepTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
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
});

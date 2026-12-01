import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { getIndividualSubmission } from '../api/pegaApi';
import { RootStackParamList } from '../navigation/RootNavigator';
import { ScreenHeader } from '../components/ScreenHeader';
import { attachmentStore } from '../services/AttachmentStore';
import { formatHistoryDateTime } from '../utils/formatters';

type PhotoDetailsRoute = RouteProp<RootStackParamList, 'PhotoDetails'>;

export default function PhotoDetailsScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<PhotoDetailsRoute>();
  const { record } = route.params;
  const [liveRecord, setLiveRecord] = useState(record);

  const photos = useMemo(
    () =>
      record.photos?.length
        ? record.photos
        : [
            {
              id: record.id,
              uri: record.uri,
              thumbnailUri: record.thumbnailUri,
              name: record.name,
              edited: Boolean(record.edited),
              size: record.size,
            },
          ],
    [record]
  );

  const pagerRef = useRef<ScrollView | null>(null);
  const stripRef = useRef<ScrollView | null>(null);
  const isProgrammaticScrollRef = useRef(false);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [pagerWidth, setPagerWidth] = useState(0);
  const [failedPhotoIds, setFailedPhotoIds] = useState<Record<string, boolean>>({});
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const headerTitle =
    record.title?.trim() || record.name?.trim() || 'Photo Details';

  useEffect(() => {
    setSelectedIndex(0);
    setFailedPhotoIds({});
    pagerRef.current?.scrollTo({ x: 0, animated: false });
  }, [record.id]);

  useEffect(() => {
    setLiveRecord(record);
  }, [record]);

  useEffect(() => {
    const targetId = record.caseId || record.id;
    const looksLikePegaCase =
      Boolean(targetId) &&
      (targetId.includes('MYORG-') || targetId.includes(' ') || !targetId.startsWith('sub_'));

    if (!looksLikePegaCase) return;

    let active = true;
    (async () => {
      try {
        const { caseDetails, attachments: pegaAtts } = await getIndividualSubmission(targetId);
        if (!active) return;

        const caseInfo =
          caseDetails?.data?.caseInfo ?? caseDetails?.caseInfo ?? caseDetails ?? {};
        const content = caseInfo?.content ?? {};

        const mergedPhotos =
          Array.isArray(pegaAtts) && pegaAtts.length > 0
            ? pegaAtts.map((att, idx) => {
                const existingPhoto = record.photos?.[idx];
                return {
                  id: String(att?.ID ?? att?.id ?? existingPhoto?.id ?? `${targetId}_${idx}`),
                  uri: att?.uri || existingPhoto?.uri || record.uri || '',
                  thumbnailUri:
                    att?.thumbnailUri ||
                    att?.uri ||
                    existingPhoto?.thumbnailUri ||
                    existingPhoto?.uri ||
                    record.thumbnailUri ||
                    '',
                  name: att?.name ?? att?.fileName ?? existingPhoto?.name ?? `photo_${idx + 1}.jpg`,
                  edited: existingPhoto?.edited ?? false,
                  size: Number(att?.size ?? existingPhoto?.size ?? 0),
                };
              })
            : record.photos;

        setLiveRecord((prev) => ({
          ...prev,
          caseId: targetId,
          title: content?.Title || content?.pyLabel || prev.title,
          description:
            content?.Description !== undefined
              ? content.Description
              : content?.pyDescription ?? prev.description,
          createdAt: caseInfo?.createTime || content?.pxCreateDateTime || prev.createdAt,
          photos: mergedPhotos,
          uri: mergedPhotos?.[0]?.uri || prev.uri,
          thumbnailUri: mergedPhotos?.[0]?.thumbnailUri || prev.thumbnailUri,
        }));
      } catch {
        // Keep route record if offline or fetch fails
      }
    })();

    return () => {
      active = false;
    };
  }, [record]);

  const scrollThumbStripToIndex = useCallback((index: number) => {
    const thumbStride = 66; // 56px thumbnail + 10px gap
    stripRef.current?.scrollTo({
      x: Math.max(0, index * thumbStride - thumbStride),
      animated: true,
    });
  }, []);

  const syncIndexFromOffset = useCallback(
    (offsetX: number, shouldScrollStrip = false) => {
      if (pagerWidth <= 0 || photos.length <= 1) return;
      const rawIdx = Math.round(offsetX / pagerWidth);
      const clamped = Math.max(0, Math.min(photos.length - 1, rawIdx));
      setSelectedIndex((prev) => (prev === clamped ? prev : clamped));
      if (shouldScrollStrip) {
        scrollThumbStripToIndex(clamped);
      }
    },
    [pagerWidth, photos.length, scrollThumbStripToIndex]
  );

  const goToIndex = useCallback(
    (nextIndex: number, animated = true) => {
      const clamped = Math.max(0, Math.min(photos.length - 1, nextIndex));
      setSelectedIndex(clamped);
      scrollThumbStripToIndex(clamped);
      if (pagerWidth > 0) {
        isProgrammaticScrollRef.current = true;
        pagerRef.current?.scrollTo({ x: clamped * pagerWidth, animated });
        setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 250);
      }
    },
    [photos.length, pagerWidth, scrollThumbStripToIndex]
  );

  const handlePagerLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const width = e.nativeEvent.layout.width;
      if (width > 0 && width !== pagerWidth) {
        setPagerWidth(width);
        pagerRef.current?.scrollTo({ x: selectedIndex * width, animated: false });
      }
    },
    [pagerWidth, selectedIndex]
  );

  const handlePagerScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (isProgrammaticScrollRef.current) return;
      syncIndexFromOffset(e.nativeEvent.contentOffset.x, false);
    },
    [syncIndexFromOffset]
  );

  const handlePagerScrollSettled = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      isProgrammaticScrollRef.current = false;
      syncIndexFromOffset(e.nativeEvent.contentOffset.x, true);
    },
    [syncIndexFromOffset]
  );

  const handleConfirmDelete = async () => {
    setDeleting(true);
    await attachmentStore.remove(record.id);
    setDeleting(false);
    setConfirmVisible(false);
    navigation.goBack();
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <ScreenHeader
        title={headerTitle}
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.photoContainer} onLayout={handlePagerLayout}>
          {pagerWidth > 0 && (
            <ScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              scrollEventThrottle={16}
              onScroll={handlePagerScroll}
              onScrollEndDrag={handlePagerScrollSettled}
              onMomentumScrollEnd={handlePagerScrollSettled}
              style={{ width: pagerWidth, height: 290 }}
            >
              {photos.map((photo, idx) => {
                const resolvedUri =
                  photo.uri ||
                  photo.thumbnailUri ||
                  (idx === 0 ? record.uri || record.thumbnailUri || '' : '');
                const hasError = Boolean(failedPhotoIds[photo.id]);

                return (
                  <View
                    key={photo.id}
                    style={{ width: pagerWidth, height: 290 }}
                  >
                    {resolvedUri && !hasError ? (
                      <Image
                        source={{ uri: resolvedUri }}
                        style={styles.photo}
                        resizeMode="contain"
                        onError={() =>
                          setFailedPhotoIds((prev) => ({
                            ...prev,
                            [photo.id]: true,
                          }))
                        }
                      />
                    ) : (
                      <View style={styles.placeholderBox}>
                        <Text style={styles.placeholderText}>
                          {resolvedUri
                            ? 'Unable to load image'
                            : 'Image preview unavailable'}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          )}

          {photos.length > 1 && (
            <View style={styles.photoCountPill} pointerEvents="none">
              <Text style={styles.photoCountText}>
                {selectedIndex + 1} / {photos.length}
              </Text>
            </View>
          )}
        </View>

        {photos.length > 1 && (
          <ScrollView
            ref={stripRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.stripContent}
            style={styles.strip}
          >
            {photos.map((p, idx) => {
              const thumbUri = p.thumbnailUri || p.uri || '';
              const isActive = idx === selectedIndex;
              return (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => goToIndex(idx, true)}
                  style={styles.stripItem}
                  activeOpacity={0.85}
                >
                  <View
                    style={[
                      styles.stripThumbWrap,
                      isActive && styles.stripThumbWrapActive,
                    ]}
                  >
                    {thumbUri ? (
                      <Image source={{ uri: thumbUri }} style={styles.stripThumb} />
                    ) : (
                      <View style={styles.stripFallback}>
                        <Text style={styles.stripFallbackText}>{idx + 1}</Text>
                      </View>
                    )}
                  </View>
                  <View
                    style={[
                      styles.activeIndicator,
                      isActive && styles.activeIndicatorVisible,
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        <View style={styles.detailsSection}>
          <Text style={styles.sectionHeading}>Details</Text>

          {record.title ? (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Title</Text>
              <Text style={styles.fieldValue}>{record.title}</Text>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Description</Text>
            <Text style={styles.fieldValue}>
              {record.description || 'No description provided'}
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Date Taken</Text>
            <Text style={styles.fieldValue}>
              {formatHistoryDateTime(record.createdAt)}
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Case Id</Text>
            <Text style={styles.fieldValue}>
              {record.displayId || ""}
            </Text>
          </View>
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.footerSafeArea}>
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => setConfirmVisible(true)}
          >
            <Text style={styles.deleteBtnText}>Delete</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <Modal
        visible={confirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete Submission?</Text>
            <Text style={styles.modalBody}>
              Remove "{record.title || record.name}" from submission history? This cannot be undone.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancel}
                onPress={() => setConfirmVisible(false)}
                disabled={deleting}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalDelete}
                onPress={handleConfirmDelete}
                disabled={deleting}
              >
                <Text style={styles.modalDeleteText}>
                  {deleting ? 'Deleting…' : 'Delete'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  },
  scrollContent: {
    paddingBottom: 20,
  },
  photoContainer: {
    width: '100%',
    height: 290,
    backgroundColor: '#1F2937',
    position: 'relative',
    overflow: 'hidden',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  placeholderBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  placeholderText: {
    color: '#D1D5DB',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  photoCountPill: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(17, 24, 39, 0.75)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  photoCountText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  strip: {
    backgroundColor: '#F9FAFB',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  stripContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
    alignItems: 'center',
  },
  stripItem: {
    alignItems: 'center',
    gap: 5,
  },
  stripThumbWrap: {
    width: 56,
    height: 56,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: '#E5E7EB',
    opacity: 0.72,
  },
  stripThumbWrapActive: {
    borderColor: '#1D6FF2',
    opacity: 1,
    transform: [{ scale: 1.04 }],
  },
  stripThumb: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  activeIndicator: {
    width: 18,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'transparent',
  },
  activeIndicatorVisible: {
    backgroundColor: '#1D6FF2',
  },
  stripFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D1D5DB',
  },
  stripFallbackText: {
    color: '#111827',
    fontSize: 13,
    fontWeight: '700',
  },
  detailsSection: {
    paddingHorizontal: 20,
    paddingTop: 22,
    backgroundColor: '#FFFFFF',
  },
  sectionHeading: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 16,
  },
  field: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 2,
  },
  fieldValue: {
    fontSize: 14.5,
    color: '#374151',
    lineHeight: 20,
  },
  footerSafeArea: {
    backgroundColor: '#FFFFFF',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10,
  },
  deleteBtn: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  deleteBtnText: {
    color: '#DC2626',
    fontSize: 15,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 20,
    gap: 10,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  modalBody: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  modalCancel: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
  },
  modalCancelText: {
    color: '#374151',
    fontWeight: '600',
    fontSize: 14,
  },
  modalDelete: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#DC2626',
  },
  modalDeleteText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});

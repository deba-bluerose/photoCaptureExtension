import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import {
  getIndividualSubmission,
  getSubmissionHistoryCases,
} from '../api/pegaApi';
import { RootStackParamList } from '../navigation/RootNavigator';
import { AttachmentRecord } from '../types';
import { attachmentStore } from '../services/AttachmentStore';
import { BottomTabBar, TabKey } from '../components/BottomTabBar';
import { SearchIcon } from '../components/Icons';
import { formatHistoryDateTime } from '../utils/formatters';

type HistoryRoute = RouteProp<RootStackParamList, 'History'>;

const PAGE_SIZE = 10;

export default function HistoryScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<HistoryRoute>();
  const listRef = useRef<FlatList<AttachmentRecord>>(null);

  const caseId = route.params?.caseId ?? '';

  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const mapPegaCaseToRecord = (
    targetCaseId: string,
    caseDetails: any,
    pegaAttachments: any[]
  ): AttachmentRecord => {
    const caseInfo = caseDetails?.data?.caseInfo ?? caseDetails?.caseInfo ?? caseDetails ?? {};
    const content = caseInfo?.content ?? {};
    const businessId = caseInfo?.businessID ?? content?.pyID ?? targetCaseId;

    const photos = pegaAttachments.map((att, idx) => {
      const attId = String(att?.ID ?? att?.id ?? `${targetCaseId}_att_${idx}`);
      const attName = att?.name ?? att?.fileName ?? `photo_${idx + 1}.jpg`;
      return {
        id: attId,
        uri: att?.uri ?? '',
        thumbnailUri: att?.thumbnailUri ?? att?.uri ?? '',
        name: attName,
        edited: false,
        size: Number(att?.size ?? 0),
      };
    });

    const coverUri = photos[0]?.uri || photos[0]?.thumbnailUri || '';

    return {
      id: targetCaseId,
      uri: coverUri,
      thumbnailUri: coverUri,
      photos,
      name: photos[0]?.name || businessId || targetCaseId,
      title: content?.Title || content?.pyLabel || caseInfo?.name || businessId || targetCaseId,
      description: content?.Description || content?.pyDescription || '',
      edited: false,
      size: photos.reduce((sum, p) => sum + (p.size || 0), 0),
      contentType: 'image/png',
      createdAt:
        caseInfo?.createTime ||
        content?.pxCreateDateTime ||
        new Date().toISOString(),
      caseId: targetCaseId,
    };
  };

  const normalizeText = (val: unknown): string | undefined => {
    if (val === null || val === undefined) return undefined;
    const str = String(val).trim();
    return str.length > 0 ? str : undefined;
  };

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const localRecords = await attachmentStore.load();
      const caseIdSet = new Set<string>();
      const historyRowMap = new Map<string, any>();

      // 1. Collect known case IDs from local storage and route param
      for (const r of localRecords) {
        const id = String(r?.caseId ?? r?.id ?? '').trim();
        if (id && !id.startsWith('sub_')) {
          caseIdSet.add(id);
        }
      }
      if (caseId && !caseId.startsWith('sub_')) {
        caseIdSet.add(caseId);
      }

      // 2. Fetch PhotoApp2 cases via D_HistoryList data view
      try {
        const historyCases = await getSubmissionHistoryCases(50, 1);
        if (Array.isArray(historyCases)) {
          for (const item of historyCases) {
            const id = String(
              item?.pzInsKey ?? item?.caseId ?? item?.ID ?? item?.id ?? ''
            ).trim();
            if (id && !id.startsWith('sub_')) {
              caseIdSet.add(id);
              historyRowMap.set(id, item);
            }
          }
        }
      } catch {
        // Fall back gracefully to locally stored case IDs if the data view call fails
      }

      const caseIds = Array.from(caseIdSet);

      // 3. Hydrate each case via individual case/attachment endpoints and merge with local data
      const hydratedPegaRecords = await Promise.all(
        caseIds.map(async (id) => {
          const localMatch = localRecords.find((r) => r.caseId === id || r.id === id);
          const historyRow = historyRowMap.get(id);
          const historyPhotoUrl = normalizeText(historyRow?.PhotoUrl);
          const localFallbackUri =
            normalizeText(localMatch?.thumbnailUri) ??
            normalizeText(localMatch?.uri) ??
            normalizeText(localMatch?.photos?.[0]?.thumbnailUri) ??
            normalizeText(localMatch?.photos?.[0]?.uri) ??
            '';
          const resolvedFallbackUri = historyPhotoUrl ?? localFallbackUri;

          const listFallbackRecord: AttachmentRecord | null = historyRow
            ? ({
                ...(localMatch ?? {}),
                id,
                caseId: id,
                displayId: normalizeText(historyRow?.pyID) ?? localMatch?.displayId ?? id,
                status: normalizeText(historyRow?.pyStatusWork) ?? localMatch?.status ?? 'New',
                createdAt:
                  normalizeText(historyRow?.pxCreateDateTime) ??
                  localMatch?.createdAt ??
                  new Date().toISOString(),
                title: normalizeText(historyRow?.Title) ?? localMatch?.title ?? '',
                description:
                  normalizeText(historyRow?.Description) ?? localMatch?.description ?? '',
                uri: resolvedFallbackUri,
                thumbnailUri: resolvedFallbackUri,
                photos:
                  localMatch?.photos && localMatch.photos.length > 0
                    ? localMatch.photos
                    : resolvedFallbackUri
                      ? [
                          {
                            id: `${id}_cover`,
                            uri: resolvedFallbackUri,
                            thumbnailUri: resolvedFallbackUri,
                            name: `${normalizeText(historyRow?.pyID) ?? id}.png`,
                            edited: false,
                            size: 0,
                          },
                        ]
                      : [],
              } as AttachmentRecord)
            : localMatch ?? null;

          try {
            const { caseDetails, attachments: pegaAtts } = await getIndividualSubmission(id);
            const mapped = mapPegaCaseToRecord(id, caseDetails, pegaAtts);
            
            const mergedTitle =
              // normalizeText(mapped?.title) ??
              normalizeText(historyRow?.Title) ??
              normalizeText(localMatch?.title) ??
              '';
            const mergedDescription =
              normalizeText(mapped?.description) ??
              normalizeText(historyRow?.Description) ??
              normalizeText(localMatch?.description) ??
              '';

            const mergedUri =
              normalizeText(mapped?.uri) ??
              historyPhotoUrl ??
              normalizeText(localMatch?.uri) ??
              '';
            const mergedThumb =
              normalizeText(mapped?.thumbnailUri) ??
              historyPhotoUrl ??
              normalizeText(localMatch?.thumbnailUri) ??
              mergedUri;

            const mergedPhotos =
              Array.isArray(mapped?.photos) && mapped.photos.length > 0
                ? mapped.photos
                : localMatch?.photos && localMatch.photos.length > 0
                  ? localMatch.photos
                  : mergedThumb
                    ? [
                        {
                          id: `${id}_cover`,
                          uri: mergedUri || mergedThumb,
                          thumbnailUri: mergedThumb,
                          name: `${normalizeText(historyRow?.pyID) ?? id}.png`,
                          edited: false,
                          size: 0,
                        },
                      ]
                    : [];

            return {
              ...(localMatch ?? {}),
              ...(listFallbackRecord ?? {}),
              ...mapped,
              caseId: id,
              title: mergedTitle,
              description: mergedDescription,
              uri: mergedUri,
              thumbnailUri: mergedThumb,
              photos: mergedPhotos,
            };
          } catch {
            return listFallbackRecord;
          }
        })
      );

      const validHydrated = hydratedPegaRecords.filter(
        (rec): rec is AttachmentRecord => rec !== null
      );
      const hydratedIds = new Set(validHydrated.map((r) => r.caseId || r.id));
      const remainingLocal = localRecords.filter(
        (r) => !hydratedIds.has(r.caseId || r.id)
      );

      setAttachments([...validHydrated, ...remainingLocal]);
    } catch {
      const fallback = await attachmentStore.load();
      setAttachments(fallback);
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useFocusEffect(
    useCallback(() => {
      loadRecords();
    }, [loadRecords])
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return attachments;
    return attachments.filter((item) => {
      const title = (item.title || item.name || '').toLowerCase();
      const desc = (item.description || '').toLowerCase();
      const dateStr = formatHistoryDateTime(item.createdAt).toLowerCase();
      return (
        title.includes(q) ||
        desc.includes(q) ||
        dateStr.includes(q)
      );
    });
  }, [attachments, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  // Reset to page 1 when search query changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  // Clamp page if total pages shrinks (e.g., after filtering or refresh)
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(startIndex, startIndex + PAGE_SIZE);
  }, [filtered, currentPage]);

  const goToPage = useCallback((nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setCurrentPage(clamped);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [totalPages]);

  const handleTabSelect = (tab: TabKey) => {
    if (tab === 'home') {
      navigation.navigate('Home');
    } else if (tab === 'profile') {
      navigation.navigate('Profile');
    }
  };

  const renderItem = useCallback(
    ({ item }: { item: AttachmentRecord }) => {
      const photoCount = item.photos?.length ?? 1;
      const dateLabel = formatHistoryDateTime(item.createdAt);
      const subtitle =
        photoCount > 1 ? `${dateLabel} · ${photoCount} photos` : dateLabel;
      return (
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.card}
          onPress={() => navigation.navigate('PhotoDetails', { record: item })}
        >
          <View style={styles.thumbWrapper}>
            <Image
              source={{ uri: item.thumbnailUri || item.uri }} //item.thumbnailUri || item.uri
              style={styles.thumb}
            />
            {photoCount > 1 && (
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>+{photoCount - 1}</Text>
              </View>
            )}
          </View>

          <View style={styles.info}>
            <Text style={styles.title} numberOfLines={1}>
              {item.title || item.name} {item.displayId ? `(${item.displayId})` : ''}
            </Text>
            <Text style={styles.date} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        </TouchableOpacity>
      );
    },
    [navigation]
  );

  const startItem = filtered.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(currentPage * PAGE_SIZE, filtered.length);

  return (
    <View style={styles.page}>
      <StatusBar barStyle="light-content" />

      <SafeAreaView edges={['top']} style={styles.headerSafeArea}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Submission History</Text>
        </View>
      </SafeAreaView>

      <View style={styles.searchContainer}>
        <View style={styles.searchBox}>
          <SearchIcon size={17} color="#9CA3AF" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search"
            placeholderTextColor="#9CA3AF"
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
        </View>
      </View>

      <View style={styles.scroll}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#1D63DC" />
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>
              {attachments.length === 0
                ? 'No submitted photos yet'
                : 'No matching submissions'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {attachments.length === 0
                ? 'Capture or upload inspection photos and attach them to see them here.'
                : 'Try searching by photo title, description, or date.'}
            </Text>
            {attachments.length === 0 && (
              <TouchableOpacity
                style={styles.emptyCta}
                onPress={() => navigation.navigate('Submission', { caseId })}
              >
                <Text style={styles.emptyCtaText}>Submit Photographs</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <FlatList
            ref={listRef}
            style={{ flex: 1 }}
            data={paginatedData}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={true}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            scrollEnabled={true}
          />
        )}
      </View>

      {!loading && filtered.length > 0 && (
        <View style={styles.paginationBar}>
          <TouchableOpacity
            style={[styles.pageBtn, currentPage <= 1 && styles.pageBtnDisabled]}
            disabled={currentPage <= 1}
            onPress={() => goToPage(currentPage - 1)}
          >
            <Text
              style={[
                styles.pageBtnText,
                currentPage <= 1 && styles.pageBtnTextDisabled,
              ]}
            >
              Previous
            </Text>
          </TouchableOpacity>

          <View style={styles.pageMeta}>
            <Text style={styles.pageLabel}>
              Page {currentPage} of {totalPages}
            </Text>
            <Text style={styles.pageRange}>
              {startItem}–{endItem} of {filtered.length}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.pageBtn,
              currentPage >= totalPages && styles.pageBtnDisabled,
            ]}
            disabled={currentPage >= totalPages}
            onPress={() => goToPage(currentPage + 1)}
          >
            <Text
              style={[
                styles.pageBtnText,
                currentPage >= totalPages && styles.pageBtnTextDisabled,
              ]}
            >
              Next
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <BottomTabBar activeTab="history" onSelectTab={handleTabSelect} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    ...(Platform.OS === 'web'
      ? ({ height: '100vh', maxHeight: '100vh', overflow: 'hidden' } as any)
      : null),
  },
  headerSafeArea: {
    backgroundColor: '#1A264E',
  },
  header: {
    backgroundColor: '#1A264E',
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  searchContainer: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 40,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    color: '#111827',
    paddingVertical: 0,
  },
  scroll: {
    flex: 1,
    minHeight: 0,
    ...(Platform.OS === 'web'
      ? ({ overflowY: 'auto', WebkitOverflowScrolling: 'touch' } as any)
      : null),
  },
  listContent: {
    padding: 14,
    paddingBottom: 16,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  thumbWrapper: {
    width: 64,
    height: 64,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#E5E7EB',
    position: 'relative',
  },
  thumb: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  countBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(17, 24, 39, 0.78)',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  countBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  info: {
    flex: 1,
    marginLeft: 13,
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  date: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 4,
  },
  paginationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  pageBtn: {
    backgroundColor: '#1A264E',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  pageBtnDisabled: {
    backgroundColor: '#E5E7EB',
  },
  pageBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  pageBtnTextDisabled: {
    color: '#9CA3AF',
  },
  pageMeta: {
    alignItems: 'center',
  },
  pageLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
  },
  pageRange: {
    fontSize: 11.5,
    color: '#6B7280',
    marginTop: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13.5,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  emptyCta: {
    backgroundColor: '#0E9476',
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  emptyCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});

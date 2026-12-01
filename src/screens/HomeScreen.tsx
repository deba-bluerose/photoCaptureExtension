import React, { useCallback, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { RootStackParamList } from '../navigation/RootNavigator';
import { BottomTabBar, TabKey } from '../components/BottomTabBar';
import { CameraFilledIcon } from '../components/Icons';
import { attachmentStore } from '../services/AttachmentStore';
import { AttachmentRecord, CaseItem, StagedPhoto } from '../types';

const CARD_WIDTH = 176;
const CARD_GAP = 12;
const SCROLL_STEP = (CARD_WIDTH + CARD_GAP) * 2;
const MAX_RECENT_CASES = 3;
const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const DRAFTS_STORAGE_KEY = 'photo_capture_drafts_v1';
const SCROLL_THRESHOLD = 4;

interface SavedDraftEntry {
  title?: string;
  description?: string;
  stagedPhotos?: StagedPhoto[];
  savedAt?: string;
}

interface RecentCaseCardItem extends CaseItem {
  submissionId: string;
  record: AttachmentRecord;
  previewUri?: string;
}

interface DraftCaseCardItem {
  id: string;
  draftKey: string;
  caseId?: string;
  title: string;
  description: string;
  previewUri?: string;
  photoCount: number;
}

function createNewSessionId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `case_${globalThis.crypto.randomUUID()}`;
  }
  return `case_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function loadSavedDrafts(): Promise<DraftCaseCardItem[]> {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
      }
    } else {
      raw = await AsyncStorage.getItem(DRAFTS_STORAGE_KEY);
    }

    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, SavedDraftEntry>;
    if (!parsed || typeof parsed !== 'object') return [];

    const items: DraftCaseCardItem[] = [];
    for (const [draftKey, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object') continue;
      const photos = Array.isArray(entry.stagedPhotos) ? entry.stagedPhotos : [];
      const trimmedTitle = entry.title?.trim() || '';
      const trimmedDesc = entry.description?.trim() || '';

      if (!trimmedTitle && !trimmedDesc && photos.length === 0) {
        continue;
      }

      const firstPhoto = photos[0];
      const previewUri =
        firstPhoto?.editedUri || firstPhoto?.originalUri || '';

      const cleanCaseId =
        draftKey &&
        !draftKey.startsWith('case_') &&
        draftKey !== '__default__' &&
        draftKey !== '1042'
          ? draftKey
          : undefined;

      items.push({
        id: `draft_${draftKey}`,
        draftKey,
        caseId: cleanCaseId,
        title: trimmedTitle || cleanCaseId || 'Untitled Draft',
        description:
          trimmedDesc ||
          (photos.length > 0
            ? `${photos.length} photo${photos.length === 1 ? '' : 's'} staged`
            : 'Saved draft'),
        previewUri,
        photoCount: photos.length,
      });
    }

    return items;
  } catch {
    return [];
  }
}

function isWithinLastMonth(createdAt?: string, nowMs = Date.now()): boolean {
  if (!createdAt) return true;
  const parsedMs = Date.parse(createdAt);
  if (Number.isNaN(parsedMs)) return true;
  return parsedMs >= nowMs - ONE_MONTH_MS && parsedMs <= nowMs + 24 * 60 * 60 * 1000;
}

function recordsToRecentCases(records: AttachmentRecord[]): RecentCaseCardItem[] {
  const nowMs = Date.now();

  const recentRecords = records
    .filter((record) => isWithinLastMonth(record.createdAt, nowMs))
    .sort((a, b) => {
      const timeA = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
      const timeB = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
      return timeB - timeA;
    })
    .slice(0, MAX_RECENT_CASES);

  return recentRecords.map((record, idx) => {
    const rawCaseId = record.caseId?.trim();
    const validCaseId = rawCaseId && rawCaseId !== '1042' ? rawCaseId : '';
    const displayTitle =
      record.title?.trim() ||
      validCaseId ||
      record.name?.trim() ||
      `Case ${idx + 1}`;

    const previewUri =
      record.photos?.[0]?.thumbnailUri ||
      record.photos?.[0]?.uri ||
      record.thumbnailUri ||
      record.uri ||
      '';

    const stableId = record.id || `${displayTitle}_${idx}`;

    return {
      id: stableId,
      submissionId: stableId,
      record,
      caseNumber: displayTitle,
      address:
        record.description?.trim() ||
        validCaseId ||
        'Case Attachment',
      status: 'Submitted',
      previewUri,
    };
  });
}

export default function HomeScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const [recentCases, setRecentCases] = useState<RecentCaseCardItem[]>([]);
  const [draftCases, setDraftCases] = useState<DraftCaseCardItem[]>([]);
  const [ctaKey, setCtaKey] = useState(0);

  const rowScrollRef = useRef<ScrollView | null>(null);
  const scrollXRef = useRef(0);
  const contentWidthRef = useRef(0);
  const containerWidthRef = useRef(0);

  const draftRowScrollRef = useRef<ScrollView | null>(null);
  const draftScrollXRef = useRef(0);
  const draftContentWidthRef = useRef(0);
  const draftContainerWidthRef = useRef(0);

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [canDraftScrollLeft, setCanDraftScrollLeft] = useState(false);
  const [canDraftScrollRight, setCanDraftScrollRight] = useState(false);

  const updateScrollArrows = useCallback(() => {
    if (containerWidthRef.current <= 0 || contentWidthRef.current <= 0) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const maxScroll = Math.max(0, contentWidthRef.current - containerWidthRef.current);
    if (maxScroll <= SCROLL_THRESHOLD) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const x = Math.max(0, Math.min(maxScroll, scrollXRef.current));
    setCanScrollLeft(x > SCROLL_THRESHOLD);
    setCanScrollRight(maxScroll - x > SCROLL_THRESHOLD);
  }, []);

  const updateDraftScrollArrows = useCallback(() => {
    if (draftContainerWidthRef.current <= 0 || draftContentWidthRef.current <= 0) {
      setCanDraftScrollLeft(false);
      setCanDraftScrollRight(false);
      return;
    }
    const maxScroll = Math.max(
      0,
      draftContentWidthRef.current - draftContainerWidthRef.current
    );
    if (maxScroll <= SCROLL_THRESHOLD) {
      setCanDraftScrollLeft(false);
      setCanDraftScrollRight(false);
      return;
    }
    const x = Math.max(0, Math.min(maxScroll, draftScrollXRef.current));
    setCanDraftScrollLeft(x > SCROLL_THRESHOLD);
    setCanDraftScrollRight(maxScroll - x > SCROLL_THRESHOLD);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setCtaKey((k) => k + 1);
      (async () => {
        const [records, drafts] = await Promise.all([
          attachmentStore.load(),
          loadSavedDrafts(),
        ]);
        if (!active) return;

        scrollXRef.current = 0;
        draftScrollXRef.current = 0;
        rowScrollRef.current?.scrollTo({ x: 0, animated: false });
        draftRowScrollRef.current?.scrollTo({ x: 0, animated: false });

        setRecentCases(recordsToRecentCases(records));
        setDraftCases(drafts);
        requestAnimationFrame(() => {
          updateScrollArrows();
          updateDraftScrollArrows();
        });
      })();
      return () => {
        active = false;
      };
    }, [updateScrollArrows, updateDraftScrollArrows])
  );

  const handleRowLayout = (e: LayoutChangeEvent) => {
    containerWidthRef.current = e.nativeEvent.layout.width;
    updateScrollArrows();
  };

  const handleRowContentSizeChange = (width: number) => {
    contentWidthRef.current = width;
    updateScrollArrows();
  };

  const handleRowScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollXRef.current = e.nativeEvent.contentOffset.x;
    updateScrollArrows();
  };

  const scrollBy = (delta: number) => {
    const maxScroll = Math.max(0, contentWidthRef.current - containerWidthRef.current);
    if (maxScroll <= SCROLL_THRESHOLD) return;
    const nextX = Math.max(0, Math.min(maxScroll, scrollXRef.current + delta));
    rowScrollRef.current?.scrollTo({ x: nextX, animated: true });
  };

  const handleDraftRowLayout = (e: LayoutChangeEvent) => {
    draftContainerWidthRef.current = e.nativeEvent.layout.width;
    updateDraftScrollArrows();
  };

  const handleDraftRowContentSizeChange = (width: number) => {
    draftContentWidthRef.current = width;
    updateDraftScrollArrows();
  };

  const handleDraftRowScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    draftScrollXRef.current = e.nativeEvent.contentOffset.x;
    updateDraftScrollArrows();
  };

  const scrollDraftsBy = (delta: number) => {
    const maxScroll = Math.max(
      0,
      draftContentWidthRef.current - draftContainerWidthRef.current
    );
    if (maxScroll <= SCROLL_THRESHOLD) return;
    const nextX = Math.max(0, Math.min(maxScroll, draftScrollXRef.current + delta));
    draftRowScrollRef.current?.scrollTo({ x: nextX, animated: true });
  };

  const primaryCaseNumber =
    recentCases[0]?.record?.caseId && recentCases[0]?.record?.caseId !== '1042'
      ? recentCases[0].record.caseId
      : undefined;

  const handleStartNewInspection = () => {
    navigation.navigate('Submission', {
      caseId: undefined,
      address: undefined,
      newCaseSessionId: createNewSessionId(),
    } as any);
  };

  const handleSelectCase = (item: RecentCaseCardItem) => {
    const routeNames = navigation.getState?.()?.routeNames ?? [];
    if (routeNames.includes('PhotoDetails')) {
      navigation.navigate('PhotoDetails' as keyof RootStackParamList, {
        record: item.record,
      } as any);
      return;
    }
    navigation.navigate('History', {
      caseId: item.record.caseId,
      showBottomTabs: true,
    });
  };

  const handleSelectDraft = (draft: DraftCaseCardItem) => {
    navigation.navigate('Submission', {
      caseId: draft.caseId,
      draftKey: draft.draftKey,
      address: draft.description,
    } as any);
  };

  const handleTabChange = (tab: TabKey) => {
    if (tab === 'history') {
      navigation.navigate('History', {
        caseId: primaryCaseNumber,
        showBottomTabs: true,
      });
    } else if (tab === 'profile') {
      navigation.navigate('Profile');
    }
  };

  const hasRecentScrollableCases = recentCases.length > 0;
  const hasDraftScrollableCases = draftCases.length > 0;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <SafeAreaView edges={['top']} style={styles.headerSafeArea}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Photo Capture Extension</Text>
        </View>
      </SafeAreaView>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          activeOpacity={0.9}
          style={styles.ctaCard}
          onPress={handleStartNewInspection}
        >
          <Svg
            key={`cta_svg_${ctaKey}`}
            style={StyleSheet.absoluteFill}
            width="100%"
            height="100%"
          >
            <Defs>
              <LinearGradient id={`ctaGrad_${ctaKey}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#23B7D5" />
                <Stop offset="50%" stopColor="#2388CF" />
                <Stop offset="100%" stopColor="#2750C6" />
              </LinearGradient>
            </Defs>
            <Rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              rx="14"
              fill={`url(#ctaGrad_${ctaKey})`}
            />
          </Svg>
          <View style={styles.ctaContent}>
            <CameraFilledIcon size={36} color="#FFFFFF" />
            <Text style={styles.ctaText}>Start New Case</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recent Cases</Text>

          {recentCases.length === 0 ? (
            <View style={styles.emptyCasesCard}>
              <Text style={styles.emptyCasesText}>
                No recent cases in the last month yet. Start a new case to create one.
              </Text>
            </View>
          ) : (
            <View style={styles.carouselWrapper} onLayout={handleRowLayout}>
              <ScrollView
                ref={rowScrollRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.casesRow}
                onContentSizeChange={handleRowContentSizeChange}
                onScroll={handleRowScroll}
                scrollEventThrottle={16}
              >
                {recentCases.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    activeOpacity={0.85}
                    style={styles.caseCard}
                    onPress={() => handleSelectCase(item)}
                  >
                    {item.previewUri ? (
                      <Image
                        source={{ uri: item.previewUri }}
                        style={styles.caseThumbnail}
                      />
                    ) : (
                      <View style={styles.caseThumbnailPlaceholder} />
                    )}

                    <View style={styles.caseBody}>
                      <View>
                        <Text style={styles.caseTitle} numberOfLines={1}>
                          {item.caseNumber}
                        </Text>
                        {/* <Text
                          style={styles.caseDescription}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {item.address}
                        </Text> */}
                      </View>
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{item.status}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}

                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.showMoreCard}
                  onPress={() => handleTabChange('history')}
                >
                  <Text style={styles.showMoreTitle}>Show More</Text>
                  <Text style={styles.showMoreSubtitle}>View all in History ›</Text>
                </TouchableOpacity>
              </ScrollView>

              {hasRecentScrollableCases && canScrollLeft && (
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={[styles.arrowBtn, styles.arrowLeft]}
                  onPress={() => scrollBy(-SCROLL_STEP)}
                  accessibilityLabel="Scroll recent cases left"
                >
                  <Text style={styles.arrowText}>‹</Text>
                </TouchableOpacity>
              )}

              {hasRecentScrollableCases && canScrollRight && (
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={[styles.arrowBtn, styles.arrowRight]}
                  onPress={() => scrollBy(SCROLL_STEP)}
                  accessibilityLabel="Scroll recent cases right"
                >
                  <Text style={styles.arrowText}>›</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Draft Cases</Text>

          {draftCases.length === 0 ? (
            <View style={styles.emptyCasesCard}>
              <Text style={styles.emptyCasesText}>
                No saved drafts yet. Tap "Save as Draft" on the submission screen to save work for later.
              </Text>
            </View>
          ) : (
            <View style={styles.carouselWrapper} onLayout={handleDraftRowLayout}>
              <ScrollView
                ref={draftRowScrollRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.casesRow}
                onContentSizeChange={handleDraftRowContentSizeChange}
                onScroll={handleDraftRowScroll}
                scrollEventThrottle={16}
              >
                {draftCases.map((draft) => (
                  <TouchableOpacity
                    key={draft.id}
                    activeOpacity={0.85}
                    style={styles.caseCard}
                    onPress={() => handleSelectDraft(draft)}
                  >
                    {draft.previewUri ? (
                      <Image
                        source={{ uri: draft.previewUri }}
                        style={styles.caseThumbnail}
                      />
                    ) : (
                      <View style={styles.caseThumbnailPlaceholder} />
                    )}

                    <View style={styles.caseBody}>
                      <View>
                        <Text style={styles.caseTitle} numberOfLines={1}>
                          {draft.title}
                        </Text>
                        <Text
                          style={styles.caseDescription}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {draft.description}
                        </Text>
                      </View>
                      <View style={styles.draftBadge}>
                        <Text style={styles.draftBadgeText}>Draft</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {hasDraftScrollableCases && canDraftScrollLeft && (
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={[styles.arrowBtn, styles.arrowLeft]}
                  onPress={() => scrollDraftsBy(-SCROLL_STEP)}
                  accessibilityLabel="Scroll draft cases left"
                >
                  <Text style={styles.arrowText}>‹</Text>
                </TouchableOpacity>
              )}

              {hasDraftScrollableCases && canDraftScrollRight && (
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={[styles.arrowBtn, styles.arrowRight]}
                  onPress={() => scrollDraftsBy(SCROLL_STEP)}
                  accessibilityLabel="Scroll draft cases right"
                >
                  <Text style={styles.arrowText}>›</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      <BottomTabBar activeTab="home" onSelectTab={handleTabChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8FAFC',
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
  scroll: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingTop: 18,
    paddingBottom: 28,
  },
  ctaCard: {
    height: 124,
    borderRadius: 14,
    backgroundColor: '#2388CF',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#1D4ED8',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 5,
  },
  ctaContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  section: {
    marginTop: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  emptyCasesCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  emptyCasesText: {
    fontSize: 13.5,
    color: '#6B7280',
  },
  carouselWrapper: {
    position: 'relative',
  },
  casesRow: {
    paddingRight: 8,
    gap: CARD_GAP,
  },
  caseCard: {
    width: CARD_WIDTH,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  caseThumbnail: {
    width: '100%',
    height: 92,
    backgroundColor: '#E5E7EB',
    resizeMode: 'cover',
  },
  caseThumbnailPlaceholder: {
    width: '100%',
    height: 92,
    backgroundColor: '#E5E7EB',
  },
  caseBody: {
    padding: 12,
    justifyContent: 'space-between',
    gap: 10,
  },
  caseTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#111827',
    lineHeight: 20,
  },
  caseDescription: {
    fontSize: 13,
    fontWeight: '500',
    color: '#4B5563',
    lineHeight: 18,
    marginTop: 2,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#E6F7EE',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  badgeText: {
    color: '#1E8E5A',
    fontSize: 12,
    fontWeight: '600',
  },
  draftBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  draftBadgeText: {
    color: '#B45309',
    fontSize: 12,
    fontWeight: '600',
  },
  showMoreCard: {
    width: 136,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#93C5FD',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 20,
    gap: 6,
  },
  showMoreTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#1D6FF2',
    textAlign: 'center',
  },
  showMoreSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
    textAlign: 'center',
  },
  arrowBtn: {
    position: 'absolute',
    top: '50%',
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 3,
  },
  arrowLeft: {
    left: 4,
  },
  arrowRight: {
    right: 4,
  },
  arrowText: {
    fontSize: 22,
    lineHeight: 24,
    fontWeight: '700',
    color: '#111827',
  },
});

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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { RootStackParamList } from '../navigation/RootNavigator';
import { BottomTabBar, TabKey } from '../components/BottomTabBar';
import { CameraFilledIcon } from '../components/Icons';
import { attachmentStore } from '../services/AttachmentStore';
import { AttachmentRecord, CaseItem } from '../types';

const CARD_WIDTH = 176;
const CARD_GAP = 12;
const SCROLL_STEP = (CARD_WIDTH + CARD_GAP) * 2;

interface RecentCaseCardItem extends CaseItem {
  submissionId: string;
  record: AttachmentRecord;
  previewUri?: string;
}

function recordsToRecentCases(records: AttachmentRecord[]): RecentCaseCardItem[] {
  const seen = new Set<string>();
  const cases: RecentCaseCardItem[] = [];

  for (const record of records) {
    const caseNumber = record.caseId?.trim();
    if (!caseNumber || seen.has(caseNumber)) continue;
    seen.add(caseNumber);

    const previewUri =
      record.photos?.[0]?.thumbnailUri ||
      record.photos?.[0]?.uri ||
      record.thumbnailUri ||
      record.uri;

    const stableId = record.id || caseNumber;

    cases.push({
      id: stableId,
      submissionId: stableId,
      record,
      caseNumber,
      address: record.description?.trim() || record.photoType || 'Case Attachment',
      status: 'In Progress',
      previewUri,
    });
  }

  return cases;
}

export default function HomeScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const [recentCases, setRecentCases] = useState<RecentCaseCardItem[]>([]);
  const [ctaKey, setCtaKey] = useState(0);

  const rowScrollRef = useRef<ScrollView | null>(null);
  const scrollXRef = useRef(0);
  const contentWidthRef = useRef(0);
  const containerWidthRef = useRef(0);

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollArrows = useCallback(() => {
    const maxScroll = Math.max(0, contentWidthRef.current - containerWidthRef.current);
    const x = scrollXRef.current;
    setCanScrollLeft(x > 4);
    setCanScrollRight(maxScroll - x > 4);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setCtaKey((k) => k + 1);
      (async () => {
        const records = await attachmentStore.load();
        if (!active) return;
        setRecentCases(recordsToRecentCases(records));
        requestAnimationFrame(updateScrollArrows);
      })();
      return () => {
        active = false;
      };
    }, [updateScrollArrows])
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
    const nextX = Math.max(0, Math.min(maxScroll, scrollXRef.current + delta));
    rowScrollRef.current?.scrollTo({ x: nextX, animated: true });
  };

  const primaryCaseNumber = recentCases[0]?.caseNumber;
  const primaryAddress = recentCases[0]?.address;

  const handleStartNewInspection = () => {
    navigation.navigate('Submission', {
      caseId: primaryCaseNumber,
      address: primaryAddress,
    });
  };

  const handleSelectCase = (item: RecentCaseCardItem) => {
    const targetId = item.submissionId || item.id;
    const routeNames = navigation.getState?.()?.routeNames ?? [];

    const detailRouteName = routeNames.includes('SubmissionDetail')
      ? 'SubmissionDetail'
      : routeNames.includes('HistoryDetail')
        ? 'HistoryDetail'
        : 'SubmissionDetail';

    navigation.navigate(detailRouteName as keyof RootStackParamList, {
      submissionId: targetId,
      recordId: targetId,
      record: item.record,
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
                No recent cases in history yet. Start a new case to create one.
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
                        <Text
                          style={styles.caseDescription}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {item.address}
                        </Text>
                      </View>
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{item.status}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {canScrollLeft && (
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={[styles.arrowBtn, styles.arrowLeft]}
                  onPress={() => scrollBy(-SCROLL_STEP)}
                  accessibilityLabel="Scroll recent cases left"
                >
                  <Text style={styles.arrowText}>‹</Text>
                </TouchableOpacity>
              )}

              {canScrollRight && (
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
      </ScrollView>

      <BottomTabBar activeTab="home" onSelectTab={handleTabChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8FAFC',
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
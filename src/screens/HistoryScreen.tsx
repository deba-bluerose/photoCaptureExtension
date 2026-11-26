import React, { useCallback, useMemo, useState } from 'react';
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
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';

import { RootStackParamList } from '../navigation/RootNavigator';
import { AttachmentRecord } from '../types';
import { attachmentStore } from '../services/AttachmentStore';
import { ScreenHeader } from '../components/ScreenHeader';
import { BottomTabBar, TabKey } from '../components/BottomTabBar';
import { SearchIcon } from '../components/Icons';
import { formatHistoryDateTime } from '../utils/formatters';

type HistoryRoute = RouteProp<RootStackParamList, 'History'>;

export default function HistoryScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<HistoryRoute>();

  const caseId = route.params?.caseId ?? 'Claim #1042';
  const showBottomTabs = route.params?.showBottomTabs ?? false;

  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const loadRecords = useCallback(() => {
    setLoading(true);
    attachmentStore.load().then((records) => {
      setAttachments(records);
      setLoading(false);
    });
  }, []);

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
      const type = (item.photoType || '').toLowerCase();
      const dateStr = formatHistoryDateTime(item.createdAt).toLowerCase();
      return (
        title.includes(q) ||
        desc.includes(q) ||
        type.includes(q) ||
        dateStr.includes(q)
      );
    });
  }, [attachments, searchQuery]);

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
              source={{ uri: item.thumbnailUri || item.uri }}
              style={styles.thumb}
            />
            {item.edited && (
              <View style={styles.editedBadge}>
                <Text style={styles.editedBadgeText}>Edited</Text>
              </View>
            )}
            {photoCount > 1 && (
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>+{photoCount - 1}</Text>
              </View>
            )}
          </View>

          <View style={styles.info}>
            <Text style={styles.title} numberOfLines={1}>
              {item.title || item.name}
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

  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <ScreenHeader
        title={`Submission History - ${caseId}`}
        onBack={() => navigation.goBack()}
      />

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
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      {showBottomTabs && (
        <BottomTabBar activeTab="history" onSelectTab={handleTabSelect} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#F3F4F6',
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
  listContent: {
    padding: 14,
    paddingBottom: 24,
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
  editedBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: 'rgba(17, 24, 39, 0.72)',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  editedBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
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

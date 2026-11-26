import React, { useState } from 'react';
import {
  Image,
  Modal,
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

import { RootStackParamList } from '../navigation/RootNavigator';
import { ScreenHeader } from '../components/ScreenHeader';
import { attachmentStore } from '../services/AttachmentStore';
import { formatDateOnly } from '../utils/formatters';

type PhotoDetailsRoute = RouteProp<RootStackParamList, 'PhotoDetails'>;

export default function PhotoDetailsScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<PhotoDetailsRoute>();
  const { record } = route.params;

  const photos = record.photos?.length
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
      ];

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const activePhoto = photos[selectedIndex] ?? photos[0];
  const caseLabel = record.caseId || 'Claim #1042';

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
        title={`Photo Details - ${caseLabel}`}
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.photoContainer}>
          <Image
            source={{ uri: activePhoto.uri }}
            style={styles.photo}
            resizeMode="cover"
          />
          {photos.length > 1 && (
            <View style={styles.photoCountPill}>
              <Text style={styles.photoCountText}>
                {selectedIndex + 1} / {photos.length}
              </Text>
            </View>
          )}
        </View>

        {photos.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.stripContent}
            style={styles.strip}
          >
            {photos.map((p, idx) => (
              <TouchableOpacity
                key={p.id}
                onPress={() => setSelectedIndex(idx)}
                style={[
                  styles.stripThumbWrap,
                  idx === selectedIndex && styles.stripThumbWrapActive,
                ]}
              >
                <Image source={{ uri: p.thumbnailUri || p.uri }} style={styles.stripThumb} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        <View style={styles.detailsSection}>
          <Text style={styles.sectionHeading}>Details</Text>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Photo Type</Text>
            <Text style={styles.fieldValue}>
              {record.photoType || 'Exterior'}
              {photos.length > 1 ? ` (${photos.length} Photos)` : ''}
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Date Taken</Text>
            <Text style={styles.fieldValue}>
              {formatDateOnly(record.createdAt)}
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Description</Text>
            <Text style={styles.fieldValue}>
              {record.description || 'No description provided'}
            </Text>
          </View>
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.footerSafeArea}>
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.editDisabledBtn}
            disabled
            activeOpacity={1}
          >
            <Text style={styles.editDisabledText}>Edit</Text>
          </TouchableOpacity>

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
    backgroundColor: '#111827',
    position: 'relative',
  },
  photo: {
    width: '100%',
    height: '100%',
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
    paddingVertical: 10,
    gap: 10,
  },
  stripThumbWrap: {
    width: 56,
    height: 56,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  stripThumbWrapActive: {
    borderColor: '#1D6FF2',
  },
  stripThumb: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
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
  editDisabledBtn: {
    backgroundColor: '#E5E7EB',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editDisabledText: {
    color: '#9CA3AF',
    fontSize: 15,
    fontWeight: '600',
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

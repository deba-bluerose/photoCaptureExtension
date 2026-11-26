import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import * as FileSystem from 'expo-file-system';

import { RootStackParamList } from '../navigation/RootNavigator';
import { AttachmentRecord, nextId } from '../types';
import { pegaAttachment } from '../services/PegaAttachmentService';
import { attachmentStore } from '../services/AttachmentStore';
import { ScreenHeader } from '../components/ScreenHeader';
import { showAlert } from '../utils/alerts';

type PreviewRoute = RouteProp<RootStackParamList, 'Preview'>;

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function PreviewScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<PreviewRoute>();
  const { editedUri, caseId = 'Claim #1042', description: initialDesc = '' } = route.params;

  const [sending, setSending] = useState(false);
  const [description, setDescription] = useState(initialDesc);

  const handleAttach = useCallback(async () => {
    setSending(true);
    try {
      let size = 0;
      if (Platform.OS !== 'web') {
        try {
          const info = await FileSystem.getInfoAsync(editedUri);
          if (info.exists) {
            size = (info as { size?: number }).size ?? 0;
          }
        } catch {
          // ignore
        }
      }

      const name = `photo_${Date.now()}.png`;
      const result = await pegaAttachment.attachFile({
        uri: editedUri,
        name,
        contentType: 'image/png',
        caseId,
      });

      setSending(false);

      if (!result.success) {
        showAlert('Attach failed', result.error ?? 'Unknown error');
        return;
      }

      const record: AttachmentRecord = {
        id: result.attachmentId ?? nextId('att'),
        uri: editedUri,
        thumbnailUri: editedUri,
        name,
        title: 'Exterior Photo 1',
        photoType: 'Exterior',
        description: description.trim() || 'Passenger side damage',
        edited: true,
        size,
        contentType: 'image/png',
        createdAt: new Date().toISOString(),
        caseId,
      };

      await attachmentStore.add(record);
      navigation.navigate('History', { caseId });
    } catch (error) {
      setSending(false);
      const msg = error instanceof Error ? error.message : String(error);
      showAlert('Attach failed', msg);
    }
  }, [editedUri, caseId, description, navigation]);

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={`Preview - ${caseId}`}
        onBack={() => navigation.goBack()}
      />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Image
            source={{ uri: editedUri }}
            style={styles.image}
            resizeMode="contain"
          />
          <Text style={styles.meta}>Edited photograph — ready to attach</Text>
        </View>

        <View style={styles.descriptionBox}>
          <Text style={styles.descriptionLabel}>Description</Text>
          <TextInput
            style={styles.descriptionInput}
            placeholder="Describe what you're attaching..."
            placeholderTextColor="#9CA3AF"
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={3}
          />
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.secondary}
            onPress={() => navigation.goBack()}
            disabled={sending}
          >
            <Text style={styles.secondaryText}>Back to Editor</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.primary}
            onPress={handleAttach}
            disabled={sending}
          >
            {sending ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryText}>Attach to Case</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  scroll: { flex: 1 },
  content: { alignItems: 'center', padding: 16, gap: 14 },
  card: { width: '100%', alignItems: 'center', gap: 10 },
  image: {
    width: SCREEN_WIDTH - 32,
    height: (SCREEN_WIDTH - 32) * 0.75,
    backgroundColor: '#111827',
    borderRadius: 12,
  },
  meta: { fontSize: 13, color: '#6B7280' },
  descriptionBox: { width: '100%' },
  descriptionLabel: { fontSize: 14, fontWeight: '700', color: '#111827', marginBottom: 6 },
  descriptionInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: '#111827',
    minHeight: 72,
    textAlignVertical: 'top',
  },
  actions: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 8 },
  primary: {
    flex: 1,
    backgroundColor: '#0E9476',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  secondary: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryText: { color: '#374151', fontWeight: '600', fontSize: 15 },
});

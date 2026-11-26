import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';

import { RootStackParamList } from '../navigation/RootNavigator';
import { ScreenHeader } from '../components/ScreenHeader';
import { BottomTabBar, TabKey } from '../components/BottomTabBar';
import { pegaAttachment } from '../services/PegaAttachmentService';
import { showAlert } from '../utils/alerts';

export default function ProfileScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const initialCfg = pegaAttachment.getConfig();

  const [baseUrl, setBaseUrl] = useState(initialCfg.baseUrl);
  const [endpoint, setEndpoint] = useState(initialCfg.attachmentEndpoint);
  const [caseId, setCaseId] = useState(initialCfg.caseId);
  const [authToken, setAuthToken] = useState(initialCfg.authToken);

  const handleSave = () => {
    pegaAttachment.configure({
      baseUrl: baseUrl.trim(),
      attachmentEndpoint: endpoint.trim() || '/attachments',
      caseId: caseId.trim(),
      authToken: authToken.trim(),
    });
    const msg = baseUrl.trim()
      ? 'Pega endpoint configuration saved.'
      : 'Saved in simulation mode (no base URL set).';
    showAlert('Settings Saved', msg);
  };

  const handleTabSelect = (tab: TabKey) => {
    if (tab === 'home') {
      navigation.navigate('Home');
    } else if (tab === 'history') {
      navigation.navigate('History', {
        caseId: 'Claim #1042',
        showBottomTabs: true,
      });
    }
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Profile & Pega Settings"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>PI</Text>
          </View>
          <View>
            <Text style={styles.name}>Field Inspector</Text>
            <Text style={styles.role}>Property Claims Division</Text>
          </View>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Pega Attachment Configuration</Text>

          <Text style={styles.label}>Base URL (leave empty for simulation)</Text>
          <TextInput
            style={styles.input}
            placeholder="https://pega.example.com"
            placeholderTextColor="#9CA3AF"
            value={baseUrl}
            onChangeText={setBaseUrl}
            autoCapitalize="none"
          />

          <Text style={styles.label}>Attachment Endpoint</Text>
          <TextInput
            style={styles.input}
            placeholder="/attachments"
            placeholderTextColor="#9CA3AF"
            value={endpoint}
            onChangeText={setEndpoint}
            autoCapitalize="none"
          />

          <Text style={styles.label}>Default Case ID</Text>
          <TextInput
            style={styles.input}
            placeholder="Claim #1042"
            placeholderTextColor="#9CA3AF"
            value={caseId}
            onChangeText={setCaseId}
          />

          <Text style={styles.label}>Bearer Auth Token</Text>
          <TextInput
            style={styles.input}
            placeholder="Optional token"
            placeholderTextColor="#9CA3AF"
            value={authToken}
            onChangeText={setAuthToken}
            secureTextEntry
            autoCapitalize="none"
          />

          <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
            <Text style={styles.saveBtnText}>Save Settings</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <BottomTabBar activeTab="profile" onSelectTab={handleTabSelect} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1A264E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  role: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#374151',
    marginTop: 10,
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    color: '#111827',
    backgroundColor: '#FFFFFF',
  },
  saveBtn: {
    backgroundColor: '#1D63DC',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 18,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});

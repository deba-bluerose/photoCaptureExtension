import React, { useEffect, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';

import { RootStackParamList } from '../navigation/RootNavigator';
import { BottomTabBar, TabKey } from '../components/BottomTabBar';
import { clearTokens, getAccessToken } from '../api/pegaClient';
import { showAlert } from '../utils/alerts';
import { getUserProfile } from '../api/pegaApi';


function extractUserLabel(token: string | null): { name: string; email: string; initials: string } {
  if (token) {
    try {
      const parts = token.split('.');
      if (parts.length >= 2) {
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
        const jsonStr =
          typeof atob === 'function'
            ? decodeURIComponent(
                atob(padded)
                  .split('')
                  .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
                  .join('')
              )
            : null;
        if (jsonStr) {
          const payload = JSON.parse(jsonStr);
          const sub: string = payload?.sub || payload?.email || payload?.preferred_username || '';
          const displayName: string =
            payload?.name ||
            (sub ? sub.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()) : 'Field Inspector');
          const initials = displayName
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() ?? '')
            .join('') || 'FI';

          return {
            name: displayName,
            email: sub || 'Signed-in Operator',
            initials,
          };
        }
      }
    } catch {
      // Ignore malformed/non-JWT token
    }
  }

  return {
    name: 'Field Inspector',
    email: 'Property Claims Division',
    initials: 'FI',
  };
}

export default function ProfileScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const [userInfo, setUserInfo] = useState({
    name: 'Field Inspector',
    email: 'Property Claims Division',
    initials: 'FI',
  });

 useEffect(() => {
    let active = true;
    (async () => {
      try {
        const profile = await getUserProfile('json');
        if (!active || !profile) return;

        const rawId: string = profile.email || profile.sub || profile.preferred_username || '';
        const displayName: string =
          profile.name ||
          profile.UserName ||
          (rawId
            ? rawId
                .split('@')[0]
                .replace(/[._-]+/g, ' ')
                .replace(/\b\w/g, (l) => l.toUpperCase())
            : 'Field Inspector');

        const initials =
          displayName
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() ?? '')
            .join('') || 'FI';

        setUserInfo({
          name: displayName,
          email: rawId || 'Signed-in Operator',
          initials,
        });
      } catch {
        // Keep default display info
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleSignOut = async () => {
    try {
      await clearTokens();
    } catch {
      // Continue sign-out even if token clearing had no stored session
    }

    showAlert('Signed Out', 'Your session has been cleared.');
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      })
    );
  };

  const handleTabSelect = (tab: TabKey) => {
    if (tab === 'home') {
      navigation.navigate('Home');
    } else if (tab === 'history') {
      navigation.navigate('History', {});
    }
  };

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.headerSafeArea}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Profile</Text>
        </View>
      </SafeAreaView>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{userInfo.initials}</Text>
          </View>
          <View style={styles.profileTextGroup}>
            <Text style={styles.name}>{userInfo.name}</Text>
            <Text style={styles.role}>{userInfo.email}</Text>
          </View>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Account & Session</Text>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Environment</Text>
            <Text style={styles.rowValue}>Production / DX v2</Text>
          </View>
          <View style={[styles.row, styles.rowLast]}>
            <Text style={styles.rowLabel}>Authentication</Text>
            <Text style={styles.rowValue}>OAuth 2.0 PKCE</Text>
          </View>

          <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut}>
            <Text style={styles.signOutBtnText}>Sign Out</Text>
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
  profileTextGroup: {
    flex: 1,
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
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  rowLabel: {
    fontSize: 13.5,
    color: '#6B7280',
    fontWeight: '500',
  },
  rowValue: {
    fontSize: 13.5,
    color: '#111827',
    fontWeight: '600',
  },
  signOutBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  signOutBtnText: {
    color: '#DC2626',
    fontSize: 15,
    fontWeight: '700',
  },
});
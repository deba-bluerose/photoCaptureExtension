import React from 'react';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { RootStackParamList } from '../navigation/RootNavigator';
import { BottomTabBar, TabKey } from '../components/BottomTabBar';
import { CameraFilledIcon } from '../components/Icons';
import { DEFAULT_CASES } from '../utils/formatters';

export default function HomeScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();

  const handleStartNewInspection = () => {
    const defaultCase = DEFAULT_CASES[0];
    navigation.navigate('Submission', {
      caseId: defaultCase.caseNumber,
      address: defaultCase.address,
    });
  };

  const handleSelectCase = (caseNumber: string, address: string) => {
    navigation.navigate('Submission', {
      caseId: caseNumber,
      address,
    });
  };

  const handleTabChange = (tab: TabKey) => {
    if (tab === 'history') {
      navigation.navigate('History', {
        caseId: DEFAULT_CASES[0].caseNumber,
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
          <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
            <Defs>
              <LinearGradient id="ctaGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#23B7D5" />
                <Stop offset="50%" stopColor="#2388CF" />
                <Stop offset="100%" stopColor="#2750C6" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" rx="14" fill="url(#ctaGrad)" />
          </Svg>
          <View style={styles.ctaContent}>
            <CameraFilledIcon size={36} color="#FFFFFF" />
            <Text style={styles.ctaText}>Start New Inspection</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recent Cases</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.casesRow}
          >
            {DEFAULT_CASES.map((item) => (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.85}
                style={styles.caseCard}
                onPress={() => handleSelectCase(item.caseNumber, item.address)}
              >
                <View>
                  <Text style={styles.caseTitle}>{item.caseNumber} -</Text>
                  <Text style={styles.caseAddress} numberOfLines={1}>
                    {item.address}
                  </Text>
                </View>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{item.status}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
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
  casesRow: {
    paddingRight: 8,
    gap: 12,
  },
  caseCard: {
    width: 164,
    minHeight: 118,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  caseTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#111827',
    lineHeight: 20,
  },
  caseAddress: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#111827',
    lineHeight: 20,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#E6F7EE',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginTop: 12,
  },
  badgeText: {
    color: '#1E8E5A',
    fontSize: 12,
    fontWeight: '600',
  },
});

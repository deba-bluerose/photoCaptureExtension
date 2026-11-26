import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HistoryTabIcon, HomeTabIcon, ProfileTabIcon } from './Icons';

export type TabKey = 'home' | 'history' | 'profile';

interface BottomTabBarProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
}

export function BottomTabBar({ activeTab, onSelectTab }: BottomTabBarProps) {
  return (
    <SafeAreaView edges={['bottom']} style={styles.safeArea}>
      <View style={styles.bar}>
        <TouchableOpacity style={styles.tab} onPress={() => onSelectTab('home')}>
          <HomeTabIcon
            size={22}
            color={activeTab === 'home' ? '#1D63DC' : '#6B7280'}
            filled={activeTab === 'home'}
          />
          <Text style={[styles.label, activeTab === 'home' && styles.labelActive]}>
            Home
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.tab} onPress={() => onSelectTab('history')}>
          <HistoryTabIcon
            size={22}
            color={activeTab === 'history' ? '#1D63DC' : '#6B7280'}
          />
          <Text style={[styles.label, activeTab === 'history' && styles.labelActive]}>
            History
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.tab} onPress={() => onSelectTab('profile')}>
          <ProfileTabIcon
            size={22}
            color={activeTab === 'profile' ? '#1D63DC' : '#6B7280'}
            filled={activeTab === 'profile'}
          />
          <Text style={[styles.label, activeTab === 'profile' && styles.labelActive]}>
            Profile
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  bar: {
    height: 60,
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 3,
  },
  label: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#6B7280',
  },
  labelActive: {
    color: '#1D63DC',
    fontWeight: '600',
  },
});

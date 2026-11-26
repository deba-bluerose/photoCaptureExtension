import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';

import { RootStackParamList } from './src/navigation/RootNavigator';
import HomeScreen from './src/screens/HomeScreen';
import SubmissionScreen from './src/screens/SubmissionScreen';
import CameraScreen from './src/screens/CameraScreen';
import EditorScreen from './src/screens/EditorScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import PhotoDetailsScreen from './src/screens/PhotoDetailsScreen';
import PreviewScreen from './src/screens/PreviewScreen';
import ProfileScreen from './src/screens/ProfileScreen';

const Stack = createStackNavigator<RootStackParamList>();

export default function App() {
  const [skiaLoaded, setSkiaLoaded] = useState(Platform.OS !== 'web');

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    import('react-native-skia/lib/module/web')
      .then(({ LoadSkiaWeb }) =>
        LoadSkiaWeb({
          locateFile: (file: string) =>
            `https://cdn.jsdelivr.net/npm/canvaskit-wasm@0.41.1/bin/full/${file}`,
        })
      )
      .then(() => {
        setSkiaLoaded(true);
      })
      .catch(() => {
        setSkiaLoaded(true);
      });
  }, []);

  if (!skiaLoaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <SafeAreaProvider>
          <NavigationContainer>
            <Stack.Navigator
              initialRouteName="Home"
              screenOptions={{
                headerShown: false,
              }}
            >
              <Stack.Screen name="Home" component={HomeScreen} />
              <Stack.Screen name="Submission" component={SubmissionScreen} />
              <Stack.Screen name="Camera" component={CameraScreen} />
              <Stack.Screen name="Editor" component={EditorScreen} />
              <Stack.Screen name="History" component={HistoryScreen} />
              <Stack.Screen name="Thumbnails" component={HistoryScreen} />
              <Stack.Screen name="PhotoDetails" component={PhotoDetailsScreen} />
              <Stack.Screen name="Preview" component={PreviewScreen} />
              <Stack.Screen name="Profile" component={ProfileScreen} />
            </Stack.Navigator>
          </NavigationContainer>
        </SafeAreaProvider>
      </View>
    </GestureHandlerRootView>
  );
}

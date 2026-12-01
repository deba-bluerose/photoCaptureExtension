import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  CommonActions,
  NavigationContainer,
  useNavigation,
} from '@react-navigation/native';
import { createStackNavigator, StackNavigationProp } from '@react-navigation/stack';

import { RootStackParamList } from './src/navigation/RootNavigator';
import { getAccessToken } from './src/api/pegaClient';
import HomeScreen from './src/screens/HomeScreen';
import SubmissionScreen from './src/screens/SubmissionScreen';
import CameraScreen from './src/screens/CameraScreen';
import EditorScreen from './src/screens/EditorScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import PhotoDetailsScreen from './src/screens/PhotoDetailsScreen';
import PreviewScreen from './src/screens/PreviewScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import LoginScreen from './src/screens/LoginScreen';

const Stack = createStackNavigator<RootStackParamList>();

const linking = {
  prefixes: [
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.location.origin
      : 'http://localhost:8081',
    'myapp://',
  ],
  config: {
    screens: {
      Login: 'login',
      Home: '',
      Submission: 'submission',
      Camera: 'camera',
      Editor: 'editor',
      History: 'history',
      Thumbnails: 'thumbnails',
      PhotoDetails: 'photo-details',
      Preview: 'preview',
      Profile: 'profile',
    },
  },
};

function withAuth<P extends object>(ScreenComponent: React.ComponentType<P>) {
  const GuardedComponent: React.FC<P> = (props) => {
    const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
    const [allowed, setAllowed] = useState<boolean | null>(null);

    useEffect(() => {
      let active = true;
      (async () => {
        try {
          const token = await getAccessToken();
          if (!active) return;
          if (token && token.trim().length > 0) {
            setAllowed(true);
          } else {
            setAllowed(false);
            navigation.dispatch(
              CommonActions.reset({
                index: 0,
                routes: [{ name: 'Login' }],
              })
            );
          }
        } catch {
          if (!active) return;
          setAllowed(false);
          navigation.dispatch(
            CommonActions.reset({
              index: 0,
              routes: [{ name: 'Login' }],
            })
          );
        }
      })();
      return () => {
        active = false;
      };
    }, [navigation]);

    if (allowed === false) {
      return null;
    }

    // Render immediately while checking if token already exists or is being verified,
    // so navigation from Login -> Home never stalls behind a spinner.
    return <ScreenComponent {...props} />;
  };

  GuardedComponent.displayName = `Guarded(${ScreenComponent.displayName || ScreenComponent.name || 'Screen'})`;
  return GuardedComponent;
}

// Created ONCE at module scope (never inside App)
const GuardedHomeScreen = withAuth(HomeScreen);
const GuardedSubmissionScreen = withAuth(SubmissionScreen);
const GuardedCameraScreen = withAuth(CameraScreen);
const GuardedEditorScreen = withAuth(EditorScreen);
const GuardedHistoryScreen = withAuth(HistoryScreen);
const GuardedPhotoDetailsScreen = withAuth(PhotoDetailsScreen);
const GuardedPreviewScreen = withAuth(PreviewScreen);
const GuardedProfileScreen = withAuth(ProfileScreen);

export default function App() {
  const [skiaLoaded, setSkiaLoaded] = useState(Platform.OS !== 'web');
  const [authResolved, setAuthResolved] = useState(false);
  const [initialRoute, setInitialRoute] = useState<'Login' | 'Home'>('Login');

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

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getAccessToken();
        if (!active) return;
        setInitialRoute(token && token.trim().length > 0 ? 'Home' : 'Login');
      } catch {
        if (!active) return;
        setInitialRoute('Login');
      } finally {
        if (active) setAuthResolved(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!skiaLoaded || !authResolved) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <SafeAreaProvider>
          <NavigationContainer linking={linking}>
            <Stack.Navigator
              initialRouteName={initialRoute}
              screenOptions={{
                headerShown: false,
              }}
            >
              {/* Only Login is public */}
              <Stack.Screen name="Login" component={LoginScreen} />

              {/* All other routes require authentication */}
              <Stack.Screen name="Home" component={GuardedHomeScreen} />
              <Stack.Screen name="Submission" component={GuardedSubmissionScreen} />
              <Stack.Screen name="Camera" component={GuardedCameraScreen} />
              <Stack.Screen name="Editor" component={GuardedEditorScreen} />
              <Stack.Screen name="History" component={GuardedHistoryScreen} />
              <Stack.Screen name="Thumbnails" component={GuardedHistoryScreen} />
              <Stack.Screen name="PhotoDetails" component={GuardedPhotoDetailsScreen} />
              <Stack.Screen name="Preview" component={GuardedPreviewScreen} />
              <Stack.Screen name="Profile" component={GuardedProfileScreen} />
            </Stack.Navigator>
          </NavigationContainer>
        </SafeAreaProvider>
      </View>
    </GestureHandlerRootView>
  );
}
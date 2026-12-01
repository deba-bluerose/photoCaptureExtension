import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Platform,
  Image,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp, StackScreenProps } from '@react-navigation/stack';
import * as WebBrowser from 'expo-web-browser';
import * as AuthSession from 'expo-auth-session';

import { RootStackParamList } from '../navigation/RootNavigator';
import { saveTokens, pegaFetch } from '../api/pegaClient';

const imageLogo = require('../assets/logo.jpg');

WebBrowser.maybeCompleteAuthSession();

const CLIENT_ID = '94550367931974507080';
const TOKEN_ENDPOINT = 'https://s4fxh1db.pegace.net/prweb/PRRestService/oauth2/v1/token';

const discovery: AuthSession.DiscoveryDocument = {
  authorizationEndpoint: 'https://s4fxh1db.pegace.net/prweb/PRRestService/oauth2/v1/authorize',
  tokenEndpoint: TOKEN_ENDPOINT,
  revocationEndpoint: 'https://s4fxh1db.pegace.net/prweb/PRRestService/oauth2/v1/revoke',
};

interface PegaTokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
}

export type LoginScreenProps = StackScreenProps<RootStackParamList, 'Login'>;

async function exchangeAuthCodeForTokens(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<PegaTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: CLIENT_ID,
    code: params.code,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
  }).toString();

  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body,
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const errMsg =
      parsed?.error_description ||
      parsed?.error ||
      text ||
      `Token request failed with status ${res.status}`;
    throw new Error(errMsg);
  }

  if (!parsed?.access_token) {
    throw new Error('Token endpoint returned 200 OK without an access_token.');
  }

  return parsed as PegaTokenResponse;
}

export default function LoginScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const [isExchanging, setIsExchanging] = useState(false);
  const handledCodeRef = useRef<string | null>(null);
  const navigatedRef = useRef(false);

  const codeVerifierRef = useRef<string | undefined>(undefined);

  const redirectUri = AuthSession.makeRedirectUri({
    scheme: 'myapp',
    path: 'oauth/callback',
  });

  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: CLIENT_ID,
      usePKCE: true,
      redirectUri,
      responseType: AuthSession.ResponseType.Code,
    },
    discovery
  );

  if (request?.codeVerifier) {
    codeVerifierRef.current = request.codeVerifier;
  }


  const finishAuthAndGoHome = useCallback(
    async (tokenPayload: PegaTokenResponse) => {
      if (navigatedRef.current) return;
      navigatedRef.current = true;

      try {
        await saveTokens(tokenPayload.access_token, tokenPayload.refresh_token);
      } catch (storageErr) {
        console.warn('Token storage warning on web:', storageErr);
      }

      pegaFetch('/api/application/v2/casetypes').catch(() => {});

      setIsExchanging(false);
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState(null, '', '/');
      }
      setTimeout(() => {
        try {
          navigation.reset({
            index: 0,
            routes: [{ name: 'Home' }],
          });
        } catch {
          navigation.navigate('Home');
        }
      }, 0);
    },
    [navigation]
  );

  const handleAuthCode = useCallback(
    async (code: string, codeVerifier: string) => {
      if (handledCodeRef.current === code || navigatedRef.current) return;
      handledCodeRef.current = code;

      try {
        setIsExchanging(true);
        const tokenPayload = await exchangeAuthCodeForTokens({
          code,
          codeVerifier,
          redirectUri,
        });

        await finishAuthAndGoHome(tokenPayload);
      } catch (err: any) {
        handledCodeRef.current = null;
        setIsExchanging(false);
        Alert.alert(
          'Token Exchange Error',
          err?.message || 'Failed to exchange authorization code for tokens.'
        );
      }
    },
    [redirectUri, finishAuthAndGoHome]
  );

  useEffect(() => {
    if (!response) return;

    if (response.type === 'error') {
      Alert.alert(
        'Authentication Failed',
        response.error?.message ||
          response.params?.error_description ||
          'Unable to sign in with Pega.'
      );
      return;
    }

    if (response.type === 'success' && response.params?.code && request?.codeVerifier) {
      handleAuthCode(response.params.code, request.codeVerifier);
    }
  }, [response, request, handleAuthCode]);

  const handleLogin = async () => {
    if (!request) {
      Alert.alert('Please wait', 'Auth client is still initializing.');
      return;
    }

    const result = await promptAsync();
    if (result.type === 'success' && result.params?.code && request.codeVerifier) {
      await handleAuthCode(result.params.code, request.codeVerifier);
    }
  };

  const isBusy = isExchanging || !request;

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.headerSafeArea}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Sign In</Text>
        </View>
      </SafeAreaView>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.logoContainer}>
          <View style={styles.logoBox}>
            <Image
              source={imageLogo}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Photo Capture Extension</Text>
          <Text style={styles.cardSubtitle}>
            Sign in with your Pega account to continue.
          </Text>

          <TouchableOpacity
            style={[styles.loginBtn, isBusy && styles.loginBtnDisabled]}
            onPress={handleLogin}
            disabled={isBusy}
          >
            {isExchanging ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.loginBtnText}>Sign In with Pega</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    ...(Platform.OS === 'web'
      ? { height: '100vh', maxHeight: '100vh', overflow: 'hidden' }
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
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 24,
  },
  logoContainer: {
    alignItems: 'center',
  },
  logoBox: {
    width: 120,
    height: 120,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImage: {
    width: 84,
    height: 84,
    borderRadius: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    gap: 14,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111827',
    textAlign: 'center',
  },
  cardSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
  },
  loginBtn: {
    backgroundColor: '#1D63DC',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  loginBtnDisabled: {
    opacity: 0.6,
  },
  loginBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
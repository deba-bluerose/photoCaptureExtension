import React, { useEffect, useRef, useState } from 'react';
import {
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { showAlert } from '../utils/alerts';
import * as ImagePicker from 'expo-image-picker';
import {
  RouteProp,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';

import { RootStackParamList } from '../navigation/RootNavigator';

type CameraRoute = RouteProp<RootStackParamList, 'Camera'>;

export default function CameraScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<CameraRoute>();
  const caseId = route.params?.caseId;
  const address = route.params?.address;

  const isWeb = Platform.OS === 'web';
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(null);
  const [webCameraOpen, setWebCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopWebStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setWebCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      stopWebStream();
    };
  }, []);

  useEffect(() => {
    if (isWeb) {
      const supported =
        typeof navigator !== 'undefined' &&
        !!navigator.mediaDevices?.getUserMedia;
      setHasCameraPermission(supported);
      return;
    }

    (async () => {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      const granted = status === 'granted';
      setHasCameraPermission(granted);
      if (granted) {
        launchNativeCamera();
      }
    })();
  }, [isWeb]);

  useEffect(() => {
    if (isWeb && webCameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [isWeb, webCameraOpen]);

  const returnPhotoToSubmission = (uris: string[]) => {
    if (uris.length === 0) return;
    stopWebStream();

    navigation.navigate({
      name: 'Submission',
      params: {
        caseId,
        address,
        addedUris: uris,
        captureId: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      },
      merge: true,
    });
  };

  const startWebStream = async (mode: 'environment' | 'user') => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: mode } },
      audio: false,
    });
    streamRef.current = stream;
    setFacingMode(mode);
    setHasCameraPermission(true);
    setWebCameraOpen(true);

    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
    }
  };

  const openWebCamera = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        showAlert(
          'Camera unavailable',
          'Browser camera requires HTTPS (or localhost) and camera permission.'
        );
        return;
      }

      await startWebStream(facingMode);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showAlert('Camera access failed', msg);
    }
  };

  const handleFlipWebCamera = async () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    try {
      await startWebStream(nextMode);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showAlert('Switch camera failed', msg);
    }
  };

  const captureWebFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    returnPhotoToSubmission([dataUrl]);
  };

  const launchNativeCamera = async () => {
    try {
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.9,
        cameraType: ImagePicker.CameraType.back,
      });

      if (!result.canceled && result.assets?.length) {
        const uris = result.assets.map((asset) => asset.uri);
        returnPhotoToSubmission(uris);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      showAlert('Capture failed', msg);
    }
  };

  const handleCameraPress = () => {
    if (isWeb) {
      openWebCamera();
    } else {
      launchNativeCamera();
    }
  };

  const pickFallbackPhoto = async () => {
    try {
      if (!isWeb) {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          showAlert('Permission required', 'Please allow photo library access.');
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
      });

      if (!result.canceled && result.assets?.[0]?.uri) {
        returnPhotoToSubmission([result.assets[0].uri]);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      showAlert('Library error', msg);
    }
  };

  if (hasCameraPermission === null) {
    return <View style={styles.container} />;
  }

  // Full-Viewport Phone-Style Web Camera View
  if (isWeb && webCameraOpen) {
    return (
      <View
        style={[
          styles.webCameraFullscreen,
          {
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            zIndex: 9999,
          } as any,
        ]}
      >

        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            backgroundColor: '#000000',
            transform: facingMode === 'user' ? 'scaleX(-1)' : 'none',
          }}
        />
        <canvas ref={canvasRef} style={{ display: 'none' }} />

        {/* Top Bar */}
        <View style={styles.cameraTopBar}>
          <TouchableOpacity
            style={styles.topActionBtn}
            onPress={() => {
              stopWebStream();
              navigation.goBack();
            }}
          >
            <Text style={styles.topActionText}>✕ Close</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.topActionBtn} onPress={handleFlipWebCamera}>
            <Text style={styles.topActionText}>⟳ Flip</Text>
          </TouchableOpacity>
        </View>

        {/* Bottom Camera Controls (Gallery | Shutter | Flip) */}
        <View style={styles.cameraBottomBar}>
          <TouchableOpacity style={styles.sideCircleBtn} onPress={pickFallbackPhoto}>
            <Text style={styles.sideCircleLabel}>Gallery</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.8}
            style={styles.shutterOuter}
            onPress={captureWebFrame}
            accessibilityLabel="Capture Photo"
          >
            <View style={styles.shutterInner} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.sideCircleBtn} onPress={handleFlipWebCamera}>
            <Text style={styles.sideCircleLabel}>
              {facingMode === 'environment' ? 'Front' : 'Back'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!hasCameraPermission) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>Camera Access Required</Text>
        <Text style={styles.permissionText}>
          {isWeb
            ? 'Allow camera access in your browser (HTTPS or localhost is required), or choose an existing photo.'
            : 'Grant camera permission to take an inspection photograph, or pick an existing image.'}
        </Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleCameraPress}>
          <Text style={styles.primaryBtnText}>
            {isWeb ? 'Enable Web Camera' : 'Grant Camera Permission'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryBtn} onPress={pickFallbackPhoto}>
          <Text style={styles.secondaryBtnText}>Choose from Device</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.cancelLink} onPress={() => navigation.goBack()}>
          <Text style={styles.cancelLinkText}>Cancel</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.actionWrapper}>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleCameraPress}>
          <Text style={styles.primaryBtnText}>Open Camera</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryBtn} onPress={pickFallbackPhoto}>
          <Text style={styles.secondaryBtnText}>Choose from Device Library</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.cancelLink} onPress={() => navigation.goBack()}>
          <Text style={styles.cancelLinkText}>Back to Submission</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111827',
    justifyContent: 'center',
    alignItems: 'center',
  },
  webCameraFullscreen: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'space-between',
  },
  cameraTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    zIndex: 2,
  },
  topActionBtn: {
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  topActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  cameraBottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 28,
    paddingTop: 20,
    paddingBottom: 36,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    zIndex: 2,
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFFFFF',
  },
  sideCircleBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideCircleLabel: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  actionWrapper: {
    width: '100%',
    alignItems: 'center',
    padding: 24,
    gap: 14,
  },
  permissionContainer: {
    flex: 1,
    backgroundColor: '#111827',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 14,
  },
  permissionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  permissionText: {
    color: '#D1D5DB',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 6,
  },
  primaryBtn: {
    backgroundColor: '#1D6FF2',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 24,
    width: '100%',
    maxWidth: 280,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  secondaryBtn: {
    backgroundColor: '#374151',
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 24,
    width: '100%',
    maxWidth: 280,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  cancelLink: {
    paddingVertical: 10,
  },
  cancelLinkText: {
    color: '#9CA3AF',
    fontSize: 14,
    fontWeight: '600',
  },
});
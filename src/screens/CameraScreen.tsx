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
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(
    isWeb ? null : null
  );
  const [webCameraOpen, setWebCameraOpen] = useState(false);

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
      // Check browser mediaDevices availability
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

  // Attach MediaStream once the <video> element mounts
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

  const openWebCamera = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        showAlert(
          'Camera unavailable',
          'Browser camera requires HTTPS (or localhost) and camera permission.'
        );
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setHasCameraPermission(true);
      setWebCameraOpen(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showAlert('Camera access failed', msg);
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

  // Live Web Camera View
  if (isWeb && webCameraOpen) {
    return (
      <View style={styles.webCameraContainer}>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{
            width: '100%',
            maxHeight: '75vh',
            objectFit: 'contain',
            backgroundColor: '#000',
          }}
        />
        <canvas ref={canvasRef} style={{ display: 'none' }} />

        <View style={styles.webControls}>
          <TouchableOpacity style={styles.primaryBtn} onPress={captureWebFrame}>
            <Text style={styles.primaryBtnText}>Capture Photo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelLink} onPress={stopWebStream}>
            <Text style={styles.cancelLinkText}>Cancel Camera</Text>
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
  webCameraContainer: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  webControls: {
    marginTop: 16,
    width: '100%',
    alignItems: 'center',
    gap: 10,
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
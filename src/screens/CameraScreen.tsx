import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Alert,
} from 'react-native';
import { showAlert } from '../utils/alerts';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRoute } from '@react-navigation/native';

import { RootStackParamList } from '../navigation/RootNavigator';

type CameraRoute = RouteProp<RootStackParamList, 'Camera'>;

export default function CameraScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<CameraRoute>();
  const caseId = route.params?.caseId;
  const address = route.params?.address;

  const [hasCameraPermission, setHasCameraPermission] = useState(false);

  useEffect(() => {
    (async () => {
      const { status } = await ImagePicker.getCameraPermissionsAsync();
      setHasCameraPermission(status === 'granted');
    })();
  }, []);

  const requestCameraPermission = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    setHasCameraPermission(status === 'granted');
  };

  const returnPhotoToSubmission = async (uris: string[]) => {
    if (uris.length === 0) return;

    navigation.navigate({
      name: 'Submission',
      params: {
        caseId,
        address,
        addedUris: uris,
      },
      merge: true,
    });
  };

  const capturePhotos = async () => {
    if (!hasCameraPermission) {
      showAlert('Permission required', 'Please grant camera permission first.');
      return;
    }

    try {
      const result = await ImagePicker.launchCameraAsync({
        quality: 0.9,
        camera: 'back',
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

  const pickFallbackPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.9,
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      returnPhotoToSubmission([result.assets[0].uri]);
    }
  };

  if (!hasCameraPermission) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>Camera Access Required</Text>
        <Text style={styles.permissionText}>
          Grant camera permission to take an inspection photograph, or pick an existing image.
        </Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={requestCameraPermission}>
          <Text style={styles.primaryBtnText}>Grant Camera Permission</Text>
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
    <View style={styles.container}>
      <TouchableOpacity style={styles.cameraContainer} onPress={capturePhotos}>
        <Text style={styles.cameraText}>Take Photos from Camera</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.fallbackBtn} onPress={pickFallbackPhoto}>
        <Text style={styles.fallbackText}>Choose from Device Library</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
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
    paddingVertical: 13,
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
    paddingVertical: 13,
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
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  topPill: {
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  topPillText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
  },
  bottomOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  sideBtn: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 9,
    minWidth: 74,
    alignItems: 'center',
  },
  sideBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  cameraContainer: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '600',
  },
  fallbackBtn: {
    backgroundColor: '#374151',
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 24,
    width: '100%',
    maxWidth: 280,
    alignItems: 'center',
    marginTop: 20,
  },
  fallbackText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
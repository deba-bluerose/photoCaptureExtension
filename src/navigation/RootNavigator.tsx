/**
 * Navigation stack type definition.
 *
 * Screens:
 *  - Home: Property Inspection dashboard with Start New Inspection & Recent Cases
 *  - Submission: Capture / Upload, Add Description, Review & Submit thumbnails
 *  - Camera: Take a picture with expo-camera
 *  - Editor: Dark-mode annotation screen (Blur Box, Arrow, Highlighter, Text, Color Picker)
 *  - History: Searchable submission history list for a case or all cases
 *  - PhotoDetails: Individual history submission screen (View Only)
 *  - Preview: Legacy/direct preview screen
 *  - Profile: Inspector profile & Pega attachment configuration
 */

import { StackScreenProps } from '@react-navigation/stack';
import { Annotation, AttachmentRecord } from '../types';

export type RootStackParamList = {
  Home: undefined;
  Submission:
    | {
        caseId?: string;
        address?: string;
        addedUris?: string[];
        editedPhotoId?: string;
        editedUri?: string;
        editedAnnotations?: Annotation[];
        captureId?: string;
      }
    | undefined;
  Camera: { caseId?: string; address?: string } | undefined;
  Editor: {
    imageUri: string;
    photoId?: string;
    caseId?: string;
    address?: string;
    initialAnnotations?: Annotation[];
  };
  History: { caseId?: string; showBottomTabs?: boolean } | undefined;
  Thumbnails: { caseId?: string; showBottomTabs?: boolean } | undefined;
  PhotoDetails: { record: AttachmentRecord };
  Preview: { editedUri: string; caseId?: string; description?: string };
  Profile: undefined;
};

export type HomeScreenProps = StackScreenProps<RootStackParamList, 'Home'>;
export type SubmissionScreenProps = StackScreenProps<RootStackParamList, 'Submission'>;
export type CameraScreenProps = StackScreenProps<RootStackParamList, 'Camera'>;
export type EditorScreenProps = StackScreenProps<RootStackParamList, 'Editor'>;
export type HistoryScreenProps = StackScreenProps<RootStackParamList, 'History'>;
export type PhotoDetailsScreenProps = StackScreenProps<RootStackParamList, 'PhotoDetails'>;
export type PreviewScreenProps = StackScreenProps<RootStackParamList, 'Preview'>;
export type ProfileScreenProps = StackScreenProps<RootStackParamList, 'Profile'>;

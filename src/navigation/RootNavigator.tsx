import { StackScreenProps } from '@react-navigation/stack';
import { Annotation, AttachmentRecord } from '../types';

export type RootStackParamList = {
  Home: undefined;
  Submission:
    | {
        caseId?: string;
        draftKey?: string;
        newCaseSessionId?: string;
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
  Login: undefined;
};

export type HomeScreenProps = StackScreenProps<RootStackParamList, 'Home'>;
export type SubmissionScreenProps = StackScreenProps<RootStackParamList, 'Submission'>;
export type CameraScreenProps = StackScreenProps<RootStackParamList, 'Camera'>;
export type EditorScreenProps = StackScreenProps<RootStackParamList, 'Editor'>;
export type HistoryScreenProps = StackScreenProps<RootStackParamList, 'History'>;
export type PhotoDetailsScreenProps = StackScreenProps<RootStackParamList, 'PhotoDetails'>;
export type PreviewScreenProps = StackScreenProps<RootStackParamList, 'Preview'>;
export type LoginScreenProps = StackScreenProps<RootStackParamList, 'Login'>;
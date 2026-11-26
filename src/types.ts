/**
 * Core domain types for the photo capture / annotation extension.
 */

export type AnnotationKind = 'blur' | 'arrow' | 'highlighter' | 'text';

export interface BlurAnnotation {
  id: string;
  kind: 'blur';
  /** Left edge of the blur rectangle, in original image pixels. */
  x: number;
  /** Top edge of the blur rectangle, in original image pixels. */
  y: number;
  /** Width of the blur rectangle, in original image pixels. */
  w: number;
  /** Height of the blur rectangle, in original image pixels. */
  h: number;
  /** Blur strength (Gaussian sigma). */
  sigma: number;
  /** Optional tint color (hex) of the blur mask. */
  color: string;
  /** Opacity of the blur overlay (0-1). */
  alpha: number;
}

export interface ArrowAnnotation {
  id: string;
  kind: 'arrow';
  /** Arrow tail, in original image pixels. */
  x1: number;
  y1: number;
  /** Arrow head, in original image pixels. */
  x2: number;
  y2: number;
  /** Stroke color (hex). */
  color: string;
  /** Stroke width in image pixels. */
  width: number;
}

export interface HighlighterAnnotation {
  id: string;
  kind: 'highlighter';
  /** Freehand stroke points in original image pixels. */
  points: Array<{ x: number; y: number }>;
  /** Highlight stroke color (hex). */
  color: string;
  /** Stroke width in image pixels. */
  width: number;
  /** Opacity (0-1). */
  alpha: number;
}

export interface TextAnnotation {
  id: string;
  kind: 'text';
  /** Text content. */
  text: string;
  /** X position in original image pixels. */
  x: number;
  /** Y position in original image pixels. */
  y: number;
  /** Font size in original image pixels. */
  fontSize: number;
  /** Font color (hex). */
  color: string;
  /** Text opacity (0-1). */
  alpha: number;
}

export type Annotation =
  | BlurAnnotation
  | ArrowAnnotation
  | HighlighterAnnotation
  | TextAnnotation;

export interface AttachmentPhoto {
  id: string;
  uri: string;
  thumbnailUri: string;
  name: string;
  edited: boolean;
  size: number;
}

export interface AttachmentRecord {
  id: string;
  /** File URI of the primary/cover photograph. */
  uri: string;
  /** File URI used for the thumbnail preview. */
  thumbnailUri: string;
  /** All photographs included in this submission. */
  photos?: AttachmentPhoto[];
  name: string;
  title?: string;
  photoType?: string;
  description?: string;
  edited?: boolean;
  size: number;
  contentType: string;
  createdAt: string; // ISO-8601
  caseId?: string;
}

export interface CaseItem {
  id: string;
  caseNumber: string;
  address: string;
  status: 'In Progress' | 'Completed';
}

export interface StagedPhoto {
  id: string;
  originalUri: string;
  editedUri?: string;
  edited: boolean;
  annotations?: Annotation[];
}

export interface ImageSize {
  width: number;
  height: number;
}

export interface EditorChange {
  annotations: Annotation[];
}

let idCounter = 0;

export function nextId(prefix = 'ann'): string {
  idCounter += 1;
  return `${prefix}_${Date.now()}_${idCounter}_${Math.random().toString(36).slice(2, 6)}`;
}

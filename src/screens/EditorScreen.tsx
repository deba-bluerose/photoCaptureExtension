import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  GestureResponderEvent,
  Image as RNImage,
  LayoutChangeEvent,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { captureRef } from 'react-native-view-shot';
import Svg, {
  Circle as SvgCircle,
  Ellipse as SvgEllipse,
  Line as SvgLine,
  Path as SvgPath,
  Polygon as SvgPolygon,
  Polyline as SvgPolyline,
  Rect as SvgRect,
} from 'react-native-svg';
import {
  Blur,
  Canvas,
  Circle,
  Group,
  Image as SkiaImage,
  PaintStyle,
  Path,
  Rect,
  Skia,
  SkImage,
  StrokeCap,
  StrokeJoin,
  TileMode,
  loadImage,
} from 'react-native-skia';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';

import { RootStackParamList } from '../navigation/RootNavigator';
import {
  Annotation as BaseAnnotation,
  ArrowAnnotation,
  BlurAnnotation,
  HighlighterAnnotation,
  ImageSize,
  TextAnnotation,
  nextId,
} from '../types';
import { APP_CONFIG } from '../config';
import { showAlert } from '../utils/alerts';
import {
  ArrowToolIcon,
  BlurBoxToolIcon,
  ColorPickerToolIcon,
  HighlighterToolIcon,
  TextToolIcon,
  UndoIcon,
  RedoIcon,
} from '../components/Icons';

type EditorRoute = RouteProp<RootStackParamList, 'Editor'>;
type ToolMode =
  | 'select'
  | 'blur'
  | 'arrow'
  | 'highlighter'
  | 'text'
  | 'crop'
  | 'rect'
  | 'circle'
  | 'speech';
type Corner = 'tl' | 'tr' | 'bl' | 'br';

export type RectShapeAnnotation = {
  id: string;
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  strokeWidth: number;
  filled: boolean;
};

export type CircleShapeAnnotation = {
  id: string;
  kind: 'circle';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  strokeWidth: number;
  filled: boolean;
};

export type SpeechBubbleAnnotation = {
  id: string;
  kind: 'speech';
  x: number;
  y: number;
  w: number;
  h: number;
  tailX: number;
  tailY: number;
  text: string;
  fontSize: number;
  color: string;
  filled: boolean;
};

type ExtendedAnnotation =
  | BaseAnnotation
  | RectShapeAnnotation
  | CircleShapeAnnotation
  | SpeechBubbleAnnotation;

type CropRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

const MIN_BLUR_SIZE = APP_CONFIG.editor.minBlurSize;
const MIN_SHAPE_SIZE = 24;
const MAX_UNDO_STEPS = APP_CONFIG.editor.maxUndoSteps;
const CAROUSEL_STEP_PX = 180;

const COLOR_SWATCHES = [
  '#EF4444', // Red
  '#FACC15', // Yellow
  '#3B82F6', // Blue
  '#22C55E', // Green
  '#F97316', // Orange
  '#FFFFFF', // White
  '#111827', // Black
];

function EditActionIcon({ color = '#111827', size = 20 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <SvgPath
        d="M12 20h9M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function DeleteActionIcon({ color = '#111827', size = 20 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <SvgPath
        d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14M10 11v6M14 11v6"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}


type Grab = {
  id: string;
  kind: 'move' | 'resize' | 'endpoint' | 'tail';
  corner?: Corner;
  end?: 'start' | 'end';
  origin: { x: number; y: number };
  meta: Record<string, number>;
};

type Display = {
  scale: number;
  ox: number;
  oy: number;
  dw: number;
  dh: number;
};

const toView = (d: Display, ix: number, iy: number) => ({
  x: d.ox + ix * d.scale,
  y: d.oy + iy * d.scale,
});

const toImage = (d: Display, lx: number, ly: number) => ({
  x: (lx - d.ox) / d.scale,
  y: (ly - d.oy) / d.scale,
});

const distToSegment = (
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};

const computeArrowGeometry = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headLen = 22,
  headW = 16
) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const px = -uy;
  const py = ux;
  const len = Math.min(headLen, dist * 0.45);
  const width = Math.min(headW, len * 0.85);

  const shaftEnd = { x: x2 - ux * (len * 0.75), y: y2 - uy * (len * 0.75) };
  const left = {
    x: x2 - ux * len - px * (width / 2),
    y: y2 - uy * len - py * (width / 2),
  };
  const right = {
    x: x2 - ux * len + px * (width / 2),
    y: y2 - uy * len + py * (width / 2),
  };

  return { shaftEnd, left, right };
};

const buildArrowPaths = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headLen = 22,
  headW = 16
) => {
  const { shaftEnd, left, right } = computeArrowGeometry(
    x1,
    y1,
    x2,
    y2,
    headLen,
    headW
  );
  const shaftBuilder = Skia.PathBuilder.Make();
  const headBuilder = Skia.PathBuilder.Make();

  shaftBuilder.moveTo(x1, y1);
  shaftBuilder.lineTo(shaftEnd.x, shaftEnd.y);

  headBuilder.moveTo(x2, y2);
  headBuilder.lineTo(left.x, left.y);
  headBuilder.lineTo(right.x, right.y);
  headBuilder.close();

  return { shaft: shaftBuilder.build(), head: headBuilder.build() };
};

const buildStrokePath = (points: Array<{ x: number; y: number }>) => {
  const builder = Skia.PathBuilder.Make();
  if (points.length === 0) return builder.build();
  builder.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    builder.lineTo(points[i].x, points[i].y);
  }
  return builder.build();
};

const buildSpeechBubbleSvgPath = (
  x: number,
  y: number,
  w: number,
  h: number,
  tailX: number,
  tailY: number,
  r = 12
) => {
  const radius = Math.min(r, w / 4, h / 4);
  const cy = y + h / 2;
  const tailHalf = Math.min(14, w * 0.12, h * 0.12);
  const baseMidX = Math.max(
    x + radius + tailHalf,
    Math.min(x + w - radius - tailHalf, tailX)
  );
  const baseY = tailY >= cy ? y + h : y;

  if (tailY >= cy) {
    return [
      `M ${x + radius} ${y}`,
      `L ${x + w - radius} ${y}`,
      `Q ${x + w} ${y} ${x + w} ${y + radius}`,
      `L ${x + w} ${y + h - radius}`,
      `Q ${x + w} ${y + h} ${x + w - radius} ${y + h}`,
      `L ${Math.min(x + w - radius, baseMidX + tailHalf)} ${baseY}`,
      `L ${tailX} ${tailY}`,
      `L ${Math.max(x + radius, baseMidX - tailHalf)} ${baseY}`,
      `L ${x + radius} ${y + h}`,
      `Q ${x} ${y + h} ${x} ${y + h - radius}`,
      `L ${x} ${y + radius}`,
      `Q ${x} ${y} ${x + radius} ${y}`,
      'Z',
    ].join(' ');
  }

  return [
    `M ${x + radius} ${y}`,
    `L ${Math.max(x + radius, baseMidX - tailHalf)} ${baseY}`,
    `L ${tailX} ${tailY}`,
    `L ${Math.min(x + w - radius, baseMidX + tailHalf)} ${baseY}`,
    `L ${x + w - radius} ${y}`,
    `Q ${x + w} ${y} ${x + w} ${y + radius}`,
    `L ${x + w} ${y + h - radius}`,
    `Q ${x + w} ${y + h} ${x + w - radius} ${y + h}`,
    `L ${x + radius} ${y + h}`,
    `Q ${x} ${y + h} ${x} ${y + h - radius}`,
    `L ${x} ${y + radius}`,
    `Q ${x} ${y} ${x + radius} ${y}`,
    'Z',
  ].join(' ');
};

const isSkiaAvailable = (): boolean => {
  try {
    return Boolean(
      Skia &&
        typeof Skia.Surface?.MakeRaster === 'function' &&
        typeof Skia.Image?.MakeFromEncoded === 'function'
    );
  } catch {
    return false;
  }
};

type WebGlobals = {
  Image?: new () => {
    crossOrigin?: string;
    onload: (() => void) | null;
    onerror: (() => void) | null;
    src: string;
    naturalWidth: number;
    naturalHeight: number;
  };
  document?: {
    createElement: (tag: string) => {
      width: number;
      height: number;
      getContext: (type: string) => {
        filter: string;
        globalAlpha: number;
        strokeStyle: string;
        fillStyle: string;
        lineWidth: number;
        lineCap: string;
        lineJoin: string;
        font: string;
        textBaseline: string;
        textAlign: string;
        shadowColor: string;
        shadowBlur: number;
        save: () => void;
        restore: () => void;
        beginPath: () => void;
        rect: (x: number, y: number, w: number, h: number) => void;
        ellipse: (
          cx: number,
          cy: number,
          rx: number,
          ry: number,
          rot: number,
          start: number,
          end: number
        ) => void;
        clip: () => void;
        moveTo: (x: number, y: number) => void;
        lineTo: (x: number, y: number) => void;
        closePath: () => void;
        stroke: () => void;
        fill: () => void;
        fillRect: (x: number, y: number, w: number, h: number) => void;
        drawImage: (
          img: unknown,
          sx: number,
          sy: number,
          sw: number,
          sh: number,
          dx?: number,
          dy?: number,
          dw?: number,
          dh?: number
        ) => void;
        fillText: (text: string, x: number, y: number) => void;
      } | null;
      toDataURL: (type: string) => string;
    };
  };
};

async function convertWebUriToPngBase64(uri: string): Promise<{
  base64: string;
  width: number;
  height: number;
} | null> {
  const g = globalThis as unknown as WebGlobals;
  if (!g.Image || !g.document) return null;
  const ImageCtor = g.Image;
  const doc = g.document;

  return new Promise((resolve) => {
    const img = new ImageCtor();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const width = img.naturalWidth || 1000;
      const height = img.naturalHeight || 750;
      try {
        const canvas = doc.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/png');
        resolve({
          base64: dataUrl.replace(/^data:image\/png;base64,/, ''),
          width,
          height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = uri;
  });
}

async function getFallbackImageSize(uri: string): Promise<ImageSize | null> {
  if (Platform.OS === 'web') {
    const g = globalThis as unknown as WebGlobals;
    if (g.Image) {
      const ImageCtor = g.Image;
      const webSize = await new Promise<ImageSize | null>((resolve) => {
        const img = new ImageCtor();
        img.onload = () => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            resolve({ width: img.naturalWidth, height: img.naturalHeight });
          } else {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = uri;
      });
      if (webSize) return webSize;
    }
  }

  return new Promise((resolve) => {
    RNImage.getSize(
      uri,
      (width, height) => {
        if (width > 0 && height > 0) {
          resolve({ width, height });
        } else {
          resolve(null);
        }
      },
      () => resolve(null)
    );
  });
}

export default function EditorScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<EditorRoute>();
  const { imageUri: initialUri, photoId, caseId, initialAnnotations } = route.params;

  const shotRef = useRef<React.ElementRef<typeof View> | null>(null);
  const responderRef = useRef<React.ElementRef<typeof View> | null>(null);
  const carouselRef = useRef<ScrollView | null>(null);
  const carouselScrollX = useRef<number>(0);

  const [currentUri, setCurrentUri] = useState<string>(initialUri);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [skiaImage, setSkiaImage] = useState<SkImage | null>(null);
  const [imageSize, setImageSize] = useState<ImageSize | null>(null);
  const [imageLoading, setImageLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [annotations, setAnnotations] = useState<ExtendedAnnotation[]>(() => {
    const incoming = (initialAnnotations as ExtendedAnnotation[]) ?? [];
    const seen = new Set<string>();
    return incoming.filter((item) => {
      if (!item?.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  });

  const [undoStack, setUndoStack] = useState<ExtendedAnnotation[][]>([]);
  const [redoStack, setRedoStack] = useState<ExtendedAnnotation[][]>([]);

  const [toolsExpanded, setToolsExpanded] = useState<boolean>(false);
  const [mode, setMode] = useState<ToolMode>('blur');
  const [activeColor, setActiveColor] = useState<string>('#EF4444');
  const [shapeFilled, setShapeFilled] = useState<boolean>(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [blurSigma] = useState<number>(APP_CONFIG.editor.defaultBlurSigma);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExtendedAnnotation | null>(null);
  const [grab, setGrab] = useState<Grab | null>(null);
  const [processing, setProcessing] = useState(false);

  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [cropGrab, setCropGrab] = useState<{
    kind: 'move' | 'resize';
    corner?: Corner;
    origin: { x: number; y: number };
    meta: CropRect;
  } | null>(null);

  const [textModalVisible, setTextModalVisible] = useState(false);
  const [textModalKind, setTextModalKind] = useState<'text' | 'speech'>('text');
  const [textInputValue, setTextInputValue] = useState('');
  const [pendingTextPoint, setPendingTextPoint] = useState<{ x: number; y: number } | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const startImage = useRef({ x: 0, y: 0 });
  const dragChanged = useRef(false);

  useEffect(() => {
    setCurrentUri(initialUri);
    const incoming = (initialAnnotations as ExtendedAnnotation[]) ?? [];
    const seen = new Set<string>();
    const deduped = incoming.filter((item) => {
      if (!item?.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    setAnnotations(deduped);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedId(null);
    setDraft(null);
    setGrab(null);
  }, [initialUri, initialAnnotations]);

  const onCanvasLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setCanvasSize((prev) =>
      prev.width === width && prev.height === height ? prev : { width, height }
    );
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadPhoto = async () => {
      setImageLoading(true);
      setLoadFailed(false);
      setSkiaImage(null);
      setImageSize(null);

      const fallbackSizePromise = getFallbackImageSize(currentUri).then((sz) => {
        if (!cancelled && sz) {
          setImageSize(sz);
        }
        return sz;
      });

      const skiaReady = isSkiaAvailable();
      let decoded: SkImage | null = null;

      if (skiaReady) {
        try {
          decoded = await loadImage(currentUri);
        } catch {
          decoded = null;
        }

        if (!decoded && !cancelled) {
          if (Platform.OS === 'web') {
            const png = await convertWebUriToPngBase64(currentUri);
            if (png && !cancelled) {
              setImageSize({ width: png.width, height: png.height });
              try {
                const data = Skia.Data.fromBase64(png.base64);
                decoded = Skia.Image.MakeFromEncoded(data);
              } catch {
                decoded = null;
              }
            }
          } else {
            try {
              const manipulated = await ImageManipulator.manipulateAsync(
                currentUri,
                [],
                { format: ImageManipulator.SaveFormat.PNG, base64: true }
              );
              if (manipulated.base64 && !cancelled) {
                setImageSize({
                  width: manipulated.width,
                  height: manipulated.height,
                });
                const data = Skia.Data.fromBase64(manipulated.base64);
                decoded = Skia.Image.MakeFromEncoded(data);
              }
            } catch {
              decoded = null;
            }
          }
        }
      }

      const fallbackSz = await fallbackSizePromise;

      if (!cancelled) {
        if (decoded) {
          setSkiaImage(decoded);
          setImageSize({
            width: decoded.width(),
            height: decoded.height(),
          });
          setLoadFailed(false);
        } else if (fallbackSz) {
          setImageSize({ width: fallbackSz.width, height: fallbackSz.height });
          setLoadFailed(false);
        } else {
          setImageSize({ width: 1200, height: 900 });
          setLoadFailed(false);
        }
        setImageLoading(false);
      }
    };

    loadPhoto();
    return () => {
      cancelled = true;
    };
  }, [currentUri]);

  const display = useMemo<Display | null>(() => {
    if (!imageSize || canvasSize.width <= 0 || canvasSize.height <= 0) {
      return null;
    }
    const scale = Math.min(
      canvasSize.width / imageSize.width,
      canvasSize.height / imageSize.height
    );
    const dw = imageSize.width * scale;
    const dh = imageSize.height * scale;
    return {
      scale,
      ox: (canvasSize.width - dw) / 2,
      oy: (canvasSize.height - dh) / 2,
      dw,
      dh,
    };
  }, [imageSize, canvasSize]);

  const selectedAnnotation = useMemo(
    () => annotations.find((a) => a.id === selectedId) ?? null,
    [annotations, selectedId]
  );

  const showShapeFillToggle =
    mode === 'rect' ||
    mode === 'circle' ||
    selectedAnnotation?.kind === 'rect' ||
    selectedAnnotation?.kind === 'circle';

  const effectiveShapeFilled =
    selectedAnnotation?.kind === 'rect' || selectedAnnotation?.kind === 'circle'
      ? selectedAnnotation.filled
      : shapeFilled;

  const scrollCarouselBy = useCallback((deltaX: number) => {
    const nextX = Math.max(0, carouselScrollX.current + deltaX);
    carouselRef.current?.scrollTo({ x: nextX, animated: true });
  }, []);

  const recordHistory = useCallback(
    (snapshot?: ExtendedAnnotation[]) => {
      const stateToPush = snapshot ?? annotations;
      setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), stateToPush]);
      setRedoStack([]);
    },
    [annotations]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((prev) => [...prev, annotations]);
    setUndoStack((prev) => prev.slice(0, prev.length - 1));
    setAnnotations(previous);
    setSelectedId(null);
    setDraft(null);
    setGrab(null);
  }, [undoStack, annotations]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((prev) => [...prev, annotations]);
    setRedoStack((prev) => prev.slice(0, prev.length - 1));
    setAnnotations(next);
    setSelectedId(null);
    setDraft(null);
    setGrab(null);
  }, [redoStack, annotations]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    recordHistory();
    setAnnotations((prev) => prev.filter((a) => a.id !== selectedId));
    setSelectedId(null);
    setDraft(null);
    setGrab(null);
  }, [selectedId, recordHistory]);

  const handleToggleFillOption = useCallback(() => {
    const nextFilled = !effectiveShapeFilled;
    setShapeFilled(nextFilled);
    if (
      selectedAnnotation &&
      (selectedAnnotation.kind === 'rect' || selectedAnnotation.kind === 'circle')
    ) {
      recordHistory();
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === selectedAnnotation.id ? { ...a, filled: nextFilled } : a
        )
      );
    }
  }, [effectiveShapeFilled, selectedAnnotation, recordHistory]);

  const handleEditButtonPress = useCallback(() => {
    setToolsExpanded(true);
    setCropRect(null);
    setDraft(null);
    setGrab(null);

    if (
      selectedAnnotation &&
      (selectedAnnotation.kind === 'text' || selectedAnnotation.kind === 'speech')
    ) {
      setTextModalKind(selectedAnnotation.kind);
      setEditingTextId(selectedAnnotation.id);
      setTextInputValue(selectedAnnotation.text);
      setPendingTextPoint({ x: selectedAnnotation.x, y: selectedAnnotation.y });
      setTextModalVisible(true);
      return;
    }

    // Switch to 'select' mode so touching any placed shape/annotation selects & edits it
    setMode('select');
  }, [selectedAnnotation]);

  const clampBlurRect = useCallback(
    (ann: BlurAnnotation): BlurAnnotation => {
      if (!imageSize) return ann;
      const w = Math.min(Math.max(ann.w, MIN_BLUR_SIZE), imageSize.width);
      const h = Math.min(Math.max(ann.h, MIN_BLUR_SIZE), imageSize.height);
      const x = Math.max(0, Math.min(ann.x, imageSize.width - w));
      const y = Math.max(0, Math.min(ann.y, imageSize.height - h));
      return { ...ann, x, y, w, h };
    },
    [imageSize]
  );

  const clampShapeBox = useCallback(
    <T extends { x: number; y: number; w: number; h: number }>(box: T): T => {
      if (!imageSize) return box;
      const w = Math.min(Math.max(box.w, MIN_SHAPE_SIZE), imageSize.width);
      const h = Math.min(Math.max(box.h, MIN_SHAPE_SIZE), imageSize.height);
      const x = Math.max(0, Math.min(box.x, imageSize.width - w));
      const y = Math.max(0, Math.min(box.y, imageSize.height - h));
      return { ...box, x, y, w, h };
    },
    [imageSize]
  );

  const initCropBox = useCallback(() => {
    if (!imageSize) return;
    const padX = imageSize.width * 0.1;
    const padY = imageSize.height * 0.1;
    setCropRect({
      x: padX,
      y: padY,
      w: Math.max(MIN_SHAPE_SIZE * 2, imageSize.width - padX * 2),
      h: Math.max(MIN_SHAPE_SIZE * 2, imageSize.height - padY * 2),
    });
  }, [imageSize]);

  const handleApplyCrop = async () => {
    if (!cropRect || !imageSize) return;
    const originX = Math.max(0, Math.round(cropRect.x));
    const originY = Math.max(0, Math.round(cropRect.y));
    const width = Math.max(1, Math.min(Math.round(cropRect.w), imageSize.width - originX));
    const height = Math.max(1, Math.min(Math.round(cropRect.h), imageSize.height - originY));

    setProcessing(true);
    try {
      if (Platform.OS === 'web') {
        const g = globalThis as unknown as WebGlobals;
        if (g.Image && g.document) {
          const ImageCtor = g.Image;
          const doc = g.document;
          const croppedUrl = await new Promise<string | null>((resolve) => {
            const img = new ImageCtor();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              const canvas = doc.createElement('canvas');
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d');
              if (!ctx) return resolve(null);
              ctx.drawImage(img, originX, originY, width, height, 0, 0, width, height);
              resolve(canvas.toDataURL('image/png'));
            };
            img.onerror = () => resolve(null);
            img.src = currentUri;
          });
          if (croppedUrl) {
            setCurrentUri(croppedUrl);
            setImageSize({ width, height });
            setAnnotations([]);
            setUndoStack([]);
            setRedoStack([]);
          }
        }
      } else {
        const result = await ImageManipulator.manipulateAsync(
          currentUri,
          [{ crop: { originX, originY, width, height } }],
          { compress: 0.92, format: ImageManipulator.SaveFormat.PNG }
        );
        if (result?.uri) {
          setCurrentUri(result.uri);
          setImageSize({ width: result.width, height: result.height });
          setAnnotations([]);
          setUndoStack([]);
          setRedoStack([]);
        }
      }
      setCropRect(null);
      setMode('select');
    } catch (err) {
      showAlert('Crop failed', err instanceof Error ? err.message : String(err));
    } finally {
      setProcessing(false);
    }
  };

  const hitTest = useCallback(
    (ix: number, iy: number): Omit<Grab, 'origin' | 'meta'> | null => {
      if (!display) return null;
      const ptol = 20 / display.scale;
      const etol = 20 / display.scale;

      for (let i = annotations.length - 1; i >= 0; i -= 1) {
        const ann = annotations[i];
        if (ann.kind === 'speech') {
          if (Math.hypot(ix - ann.tailX, iy - ann.tailY) <= etol) {
            return { id: ann.id, kind: 'tail' };
          }
        }
        if (
          ann.kind === 'blur' ||
          ann.kind === 'rect' ||
          ann.kind === 'circle' ||
          ann.kind === 'speech'
        ) {
          const corners: Array<{ key: Corner; cx: number; cy: number }> = [
            { key: 'tl', cx: ann.x, cy: ann.y },
            { key: 'tr', cx: ann.x + ann.w, cy: ann.y },
            { key: 'bl', cx: ann.x, cy: ann.y + ann.h },
            { key: 'br', cx: ann.x + ann.w, cy: ann.y + ann.h },
          ];
          for (const c of corners) {
            if (Math.abs(ix - c.cx) <= ptol && Math.abs(iy - c.cy) <= ptol) {
              return { id: ann.id, kind: 'resize', corner: c.key };
            }
          }
          if (
            ix >= ann.x - ptol * 0.5 &&
            ix <= ann.x + ann.w + ptol * 0.5 &&
            iy >= ann.y - ptol * 0.5 &&
            iy <= ann.y + ann.h + ptol * 0.5
          ) {
            return { id: ann.id, kind: 'move' };
          }
        } else if (ann.kind === 'arrow') {
          if (Math.hypot(ix - ann.x1, iy - ann.y1) <= etol) {
            return { id: ann.id, kind: 'endpoint', end: 'start' };
          }
          if (Math.hypot(ix - ann.x2, iy - ann.y2) <= etol) {
            return { id: ann.id, kind: 'endpoint', end: 'end' };
          }
          if (distToSegment(ix, iy, ann.x1, ann.y1, ann.x2, ann.y2) <= 16 / display.scale) {
            return { id: ann.id, kind: 'move' };
          }
        } else if (ann.kind === 'highlighter') {
          for (let j = 1; j < ann.points.length; j += 1) {
            const p0 = ann.points[j - 1];
            const p1 = ann.points[j];
            if (distToSegment(ix, iy, p0.x, p0.y, p1.x, p1.y) <= 20 / display.scale) {
              return { id: ann.id, kind: 'move' };
            }
          }
        } else if (ann.kind === 'text') {
          const approxW = Math.max(80, ann.text.length * ann.fontSize * 0.62);
          const approxH = ann.fontSize * 1.4;
          if (
            ix >= ann.x - ptol &&
            ix <= ann.x + approxW + ptol &&
            iy >= ann.y - ptol &&
            iy <= ann.y + approxH + ptol
          ) {
            return { id: ann.id, kind: 'move' };
          }
        }
      }
      return null;
    },
    [annotations, display]
  );

  const selectTool = (nextMode: ToolMode) => {
    setColorPickerOpen(false);
    if (nextMode === 'highlighter' && activeColor === '#EF4444') {
      setActiveColor('#FACC15');
    } else if (nextMode === 'arrow' && activeColor === '#FACC15') {
      setActiveColor('#EF4444');
    }

    if (nextMode === 'crop') {
      setMode((prev) => {
        if (prev === 'crop') {
          setCropRect(null);
          return 'select';
        }
        initCropBox();
        return 'crop';
      });
      setSelectedId(null);
      setGrab(null);
      setDraft(null);
      return;
    }

    setCropRect(null);
    setMode((prev) => (prev === nextMode ? 'select' : nextMode));
    setGrab(null);
    setDraft(null);
  };

  const handleSelectColor = (color: string) => {
    setActiveColor(color);
    if (selectedId) {
      const target = annotations.find((a) => a.id === selectedId);
      if (target && target.kind !== 'blur') {
        recordHistory();
        setAnnotations((prev) =>
          prev.map((a) => (a.id === selectedId ? { ...a, color } : a))
        );
      }
    }
    setColorPickerOpen(false);
  };

  const getLocalCoords = (e: GestureResponderEvent) => {
    const ne = e.nativeEvent as unknown as {
      locationX?: number;
      locationY?: number;
      offsetX?: number;
      offsetY?: number;
      clientX?: number;
      clientY?: number;
    };

    if (Platform.OS === 'web' && typeof ne.clientX === 'number' && typeof ne.clientY === 'number') {
      const el = responderRef.current as unknown as {
        getBoundingClientRect?: () => { left: number; top: number };
      } | null;
      if (el?.getBoundingClientRect) {
        const rect = el.getBoundingClientRect();
        return {
          lx: ne.clientX - rect.left,
          ly: ne.clientY - rect.top,
        };
      }
    }

    return {
      lx: ne.locationX ?? ne.offsetX ?? 0,
      ly: ne.locationY ?? ne.offsetY ?? 0,
    };
  };

  const onTouchStart = useCallback(
    (e: GestureResponderEvent) => {
      if (!display) return;
      if (colorPickerOpen) {
        setColorPickerOpen(false);
      }
      const { lx, ly } = getLocalCoords(e);
      const pt = toImage(display, lx, ly);
      startImage.current = pt;
      dragChanged.current = false;

      if (mode === 'crop' && cropRect) {
        const ptol = 22 / display.scale;
        const corners: Array<{ key: Corner; cx: number; cy: number }> = [
          { key: 'tl', cx: cropRect.x, cy: cropRect.y },
          { key: 'tr', cx: cropRect.x + cropRect.w, cy: cropRect.y },
          { key: 'bl', cx: cropRect.x, cy: cropRect.y + cropRect.h },
          { key: 'br', cx: cropRect.x + cropRect.w, cy: cropRect.y + cropRect.h },
        ];
        for (const c of corners) {
          if (Math.abs(pt.x - c.cx) <= ptol && Math.abs(pt.y - c.cy) <= ptol) {
            setCropGrab({ kind: 'resize', corner: c.key, origin: pt, meta: { ...cropRect } });
            return;
          }
        }
        if (
          pt.x >= cropRect.x &&
          pt.x <= cropRect.x + cropRect.w &&
          pt.y >= cropRect.y &&
          pt.y <= cropRect.y + cropRect.h
        ) {
          setCropGrab({ kind: 'move', origin: pt, meta: { ...cropRect } });
          return;
        }
      }

      const hit = hitTest(pt.x, pt.y);
      if (hit && (mode === 'select' || hit.id === selectedId)) {
        const ann = annotations.find((a) => a.id === hit.id);
        if (ann) {
          setSelectedId(hit.id);
          if (ann.kind === 'rect' || ann.kind === 'circle' || ann.kind === 'speech') {
            setShapeFilled(ann.filled);
          }
          const meta: Record<string, number> =
            ann.kind === 'blur' ||
            ann.kind === 'rect' ||
            ann.kind === 'circle' ||
            ann.kind === 'speech'
              ? {
                  x: ann.x,
                  y: ann.y,
                  w: ann.w,
                  h: ann.h,
                  ...(ann.kind === 'speech'
                    ? { tailX: ann.tailX, tailY: ann.tailY }
                    : {}),
                }
              : ann.kind === 'arrow'
              ? { x1: ann.x1, y1: ann.y1, x2: ann.x2, y2: ann.y2 }
              : ann.kind === 'text'
              ? { x: ann.x, y: ann.y }
              : {};
          recordHistory();
          setGrab({
            ...hit,
            origin: pt,
            meta,
          });
          return;
        }
      }

      if (mode === 'blur') {
        setDraft({
          id: nextId('blur'),
          kind: 'blur',
          x: pt.x,
          y: pt.y,
          w: MIN_BLUR_SIZE,
          h: MIN_BLUR_SIZE,
          sigma: blurSigma,
          color: '#FFFFFF',
          alpha: 0.2,
        });
        setSelectedId(null);
        setGrab(null);
      } else if (mode === 'rect' || mode === 'circle') {
        const strokeWidth = Math.max(4, (imageSize?.width ?? 1000) * 0.005);
        setDraft({
          id: nextId(mode),
          kind: mode,
          x: pt.x,
          y: pt.y,
          w: MIN_SHAPE_SIZE,
          h: MIN_SHAPE_SIZE,
          color: activeColor,
          strokeWidth,
          filled: shapeFilled,
        });
        setSelectedId(null);
        setGrab(null);
      } else if (mode === 'arrow') {
        const scaleStroke = Math.max(4, (imageSize?.width ?? 1000) * 0.006);
        setDraft({
          id: nextId('arr'),
          kind: 'arrow',
          x1: pt.x,
          y1: pt.y,
          x2: pt.x,
          y2: pt.y,
          color: activeColor,
          width: scaleStroke,
        });
        setSelectedId(null);
        setGrab(null);
      } else if (mode === 'highlighter') {
        const hlWidth = Math.max(18, (imageSize?.width ?? 1000) * 0.025);
        setDraft({
          id: nextId('hl'),
          kind: 'highlighter',
          points: [pt],
          color: activeColor,
          width: hlWidth,
          alpha: 0.45,
        });
        setSelectedId(null);
        setGrab(null);
      } else if (mode === 'text' || mode === 'speech') {
        if (hit) {
          const existing = annotations.find((a) => a.id === hit.id);
          if (existing?.kind === 'text' || existing?.kind === 'speech') {
            setTextModalKind(existing.kind);
            setEditingTextId(existing.id);
            setTextInputValue(existing.text);
            setPendingTextPoint({ x: existing.x, y: existing.y });
            setTextModalVisible(true);
            return;
          }
        }
        setTextModalKind(mode);
        setEditingTextId(null);
        setTextInputValue('');
        setPendingTextPoint(pt);
        setTextModalVisible(true);
      } else {
        setSelectedId(null);
        setGrab(null);
      }
    },
    [
      display,
      colorPickerOpen,
      mode,
      cropRect,
      hitTest,
      selectedId,
      annotations,
      recordHistory,
      blurSigma,
      imageSize,
      activeColor,
      shapeFilled,
    ]
  );

  const onTouchMove = useCallback(
    (e: GestureResponderEvent) => {
      if (!display) return;
      const { lx, ly } = getLocalCoords(e);
      const pt = toImage(display, lx, ly);

      if (cropGrab && cropRect) {
        const dx = pt.x - cropGrab.origin.x;
        const dy = pt.y - cropGrab.origin.y;
        const m = cropGrab.meta;
        if (cropGrab.kind === 'move') {
          setCropRect(clampShapeBox({ ...m, x: m.x + dx, y: m.y + dy }));
        } else {
          let { x, y, w, h } = m;
          if (cropGrab.corner === 'br') {
            w = Math.max(MIN_SHAPE_SIZE * 2, m.w + dx);
            h = Math.max(MIN_SHAPE_SIZE * 2, m.h + dy);
          } else if (cropGrab.corner === 'bl') {
            const nw = Math.max(MIN_SHAPE_SIZE * 2, m.w - dx);
            x = m.x + (m.w - nw);
            w = nw;
            h = Math.max(MIN_SHAPE_SIZE * 2, m.h + dy);
          } else if (cropGrab.corner === 'tr') {
            const nh = Math.max(MIN_SHAPE_SIZE * 2, m.h - dy);
            y = m.y + (m.h - nh);
            w = Math.max(MIN_SHAPE_SIZE * 2, m.w + dx);
            h = nh;
          } else if (cropGrab.corner === 'tl') {
            const nw = Math.max(MIN_SHAPE_SIZE * 2, m.w - dx);
            const nh = Math.max(MIN_SHAPE_SIZE * 2, m.h - dy);
            x = m.x + (m.w - nw);
            y = m.y + (m.h - nh);
            w = nw;
            h = nh;
          }
          setCropRect(clampShapeBox({ x, y, w, h }));
        }
        return;
      }

      if (draft?.kind === 'blur') {
        const x = Math.min(pt.x, startImage.current.x);
        const y = Math.min(pt.y, startImage.current.y);
        setDraft({
          ...draft,
          x,
          y,
          w: Math.max(MIN_BLUR_SIZE, Math.abs(pt.x - startImage.current.x)),
          h: Math.max(MIN_BLUR_SIZE, Math.abs(pt.y - startImage.current.y)),
        });
      } else if (draft?.kind === 'rect' || draft?.kind === 'circle') {
        const x = Math.min(pt.x, startImage.current.x);
        const y = Math.min(pt.y, startImage.current.y);
        setDraft({
          ...draft,
          x,
          y,
          w: Math.max(MIN_SHAPE_SIZE, Math.abs(pt.x - startImage.current.x)),
          h: Math.max(MIN_SHAPE_SIZE, Math.abs(pt.y - startImage.current.y)),
        });
      } else if (draft?.kind === 'arrow') {
        setDraft({ ...draft, x2: pt.x, y2: pt.y });
      } else if (draft?.kind === 'highlighter') {
        setDraft({ ...draft, points: [...draft.points, pt] });
      } else if (grab) {
        dragChanged.current = true;
        const dx = pt.x - grab.origin.x;
        const dy = pt.y - grab.origin.y;

        setAnnotations((prev) =>
          prev.map((ann) => {
            if (ann.id !== grab.id) return ann;
            if (ann.kind === 'blur') {
              const m = grab.meta;
              let { x, y, w, h } = m;
              if (grab.kind === 'move') {
                x = m.x + dx;
                y = m.y + dy;
              } else if (grab.kind === 'resize') {
                if (grab.corner === 'br') {
                  w = Math.max(MIN_BLUR_SIZE, m.w + dx);
                  h = Math.max(MIN_BLUR_SIZE, m.h + dy);
                } else if (grab.corner === 'bl') {
                  const nw = Math.max(MIN_BLUR_SIZE, m.w - dx);
                  x = m.x + (m.w - nw);
                  w = nw;
                  h = Math.max(MIN_BLUR_SIZE, m.h + dy);
                } else if (grab.corner === 'tr') {
                  const nh = Math.max(MIN_BLUR_SIZE, m.h - dy);
                  y = m.y + (m.h - nh);
                  w = Math.max(MIN_BLUR_SIZE, m.w + dx);
                  h = nh;
                } else if (grab.corner === 'tl') {
                  const nw = Math.max(MIN_BLUR_SIZE, m.w - dx);
                  const nh = Math.max(MIN_BLUR_SIZE, m.h - dy);
                  x = m.x + (m.w - nw);
                  y = m.y + (m.h - nh);
                  w = nw;
                  h = nh;
                }
              }
              return clampBlurRect({ ...ann, x, y, w, h });
            }
            if (ann.kind === 'rect' || ann.kind === 'circle') {
              const m = grab.meta;
              let { x, y, w, h } = m;
              if (grab.kind === 'move') {
                x = m.x + dx;
                y = m.y + dy;
              } else if (grab.kind === 'resize') {
                if (grab.corner === 'br') {
                  w = Math.max(MIN_SHAPE_SIZE, m.w + dx);
                  h = Math.max(MIN_SHAPE_SIZE, m.h + dy);
                } else if (grab.corner === 'bl') {
                  const nw = Math.max(MIN_SHAPE_SIZE, m.w - dx);
                  x = m.x + (m.w - nw);
                  w = nw;
                  h = Math.max(MIN_SHAPE_SIZE, m.h + dy);
                } else if (grab.corner === 'tr') {
                  const nh = Math.max(MIN_SHAPE_SIZE, m.h - dy);
                  y = m.y + (m.h - nh);
                  w = Math.max(MIN_SHAPE_SIZE, m.w + dx);
                  h = nh;
                } else if (grab.corner === 'tl') {
                  const nw = Math.max(MIN_SHAPE_SIZE, m.w - dx);
                  const nh = Math.max(MIN_SHAPE_SIZE, m.h - dy);
                  x = m.x + (m.w - nw);
                  y = m.y + (m.h - nh);
                  w = nw;
                  h = nh;
                }
              }
              return clampShapeBox({ ...ann, x, y, w, h });
            }
            if (ann.kind === 'speech') {
              const m = grab.meta;
              if (grab.kind === 'tail') {
                return { ...ann, tailX: pt.x, tailY: pt.y };
              }
              if (grab.kind === 'move') {
                return {
                  ...ann,
                  x: m.x + dx,
                  y: m.y + dy,
                  tailX: m.tailX + dx,
                  tailY: m.tailY + dy,
                };
              }
              let { x, y, w, h } = m;
              if (grab.corner === 'br') {
                w = Math.max(80, m.w + dx);
                h = Math.max(48, m.h + dy);
              } else if (grab.corner === 'bl') {
                const nw = Math.max(80, m.w - dx);
                x = m.x + (m.w - nw);
                w = nw;
                h = Math.max(48, m.h + dy);
              } else if (grab.corner === 'tr') {
                const nh = Math.max(48, m.h - dy);
                y = m.y + (m.h - nh);
                w = Math.max(80, m.w + dx);
                h = nh;
              } else if (grab.corner === 'tl') {
                const nw = Math.max(80, m.w - dx);
                const nh = Math.max(48, m.h - dy);
                x = m.x + (m.w - nw);
                y = m.y + (m.h - nh);
                w = nw;
                h = nh;
              }
              return { ...ann, x, y, w, h };
            }
            if (ann.kind === 'arrow') {
              const m = grab.meta;
              if (grab.kind === 'move') {
                return {
                  ...ann,
                  x1: m.x1 + dx,
                  y1: m.y1 + dy,
                  x2: m.x2 + dx,
                  y2: m.y2 + dy,
                };
              }
              if (grab.end === 'start') {
                return { ...ann, x1: pt.x, y1: pt.y };
              }
              return { ...ann, x2: pt.x, y2: pt.y };
            }
            if (ann.kind === 'text') {
              return {
                ...ann,
                x: grab.meta.x + dx,
                y: grab.meta.y + dy,
              };
            }
            return ann;
          })
        );
      }
    },
    [display, cropGrab, cropRect, draft, grab, clampBlurRect, clampShapeBox]
  );

  const onTouchEnd = useCallback(() => {
    setCropGrab(null);

    if (draft?.kind === 'blur') {
      const fitted = clampBlurRect(draft);
      if (fitted.w >= MIN_BLUR_SIZE && fitted.h >= MIN_BLUR_SIZE) {
        recordHistory();
        setAnnotations((prev) => [...prev, fitted]);
        setSelectedId(fitted.id);
      }
    } else if (draft?.kind === 'rect' || draft?.kind === 'circle') {
      const fitted = clampShapeBox(draft);
      if (fitted.w >= MIN_SHAPE_SIZE && fitted.h >= MIN_SHAPE_SIZE) {
        recordHistory();
        setAnnotations((prev) => [...prev, fitted]);
        setSelectedId(fitted.id);
      }
    } else if (draft?.kind === 'arrow') {
      const dist = Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1);
      if (dist > 14) {
        recordHistory();
        setAnnotations((prev) => [...prev, draft]);
        setSelectedId(draft.id);
      }
    } else if (draft?.kind === 'highlighter') {
      if (draft.points.length > 1) {
        recordHistory();
        setAnnotations((prev) => [...prev, draft]);
        setSelectedId(draft.id);
      }
    } else if (grab && !dragChanged.current) {
      setUndoStack((prev) => prev.slice(0, prev.length - 1));
    }

    setDraft(null);
    setGrab(null);
  }, [draft, grab, clampBlurRect, clampShapeBox, recordHistory]);

  const handleConfirmText = () => {
    const trimmed = textInputValue.trim();
    if (!trimmed) {
      setTextModalVisible(false);
      return;
    }

    recordHistory();
    if (editingTextId) {
      setAnnotations((prev) =>
        prev.map((a) => (a.id === editingTextId ? { ...a, text: trimmed } : a))
      );
      setSelectedId(editingTextId);
    } else if (pendingTextPoint) {
      const baseW = imageSize?.width ?? 1000;
      const fontSize = Math.max(20, Math.round(baseW * 0.03));

      if (textModalKind === 'speech') {
        const bubbleW = Math.max(
          180,
          Math.min(baseW * 0.36, trimmed.length * fontSize * 0.65 + 48)
        );
        const bubbleH = Math.max(76, fontSize * 2.4);
        const bubble: SpeechBubbleAnnotation = {
          id: nextId('sp'),
          kind: 'speech',
          x: pendingTextPoint.x,
          y: pendingTextPoint.y,
          w: bubbleW,
          h: bubbleH,
          tailX: pendingTextPoint.x + bubbleW * 0.25,
          tailY: pendingTextPoint.y + bubbleH + 28,
          text: trimmed,
          fontSize,
          color: activeColor,
          filled: shapeFilled,
        };
        setAnnotations((prev) => [...prev, bubble]);
        setSelectedId(bubble.id);
      } else {
        const ann: TextAnnotation = {
          id: nextId('txt'),
          kind: 'text',
          text: trimmed,
          x: pendingTextPoint.x,
          y: pendingTextPoint.y,
          fontSize,
          color: activeColor,
          alpha: 1,
        };
        setAnnotations((prev) => [...prev, ann]);
        setSelectedId(ann.id);
      }
    }

    setTextModalVisible(false);
    setPendingTextPoint(null);
    setEditingTextId(null);
    setTextInputValue('');
  };

  const navigateWithResult = (outputUri?: string | null) => {
    const safeUri = outputUri && outputUri.trim().length > 0 ? outputUri : currentUri;
    const routeParams = route.params as {
      caseId?: string;
      draftKey?: string;
      newCaseSessionId?: string;
    };

    if (photoId) {
      navigation.navigate({
        name: 'Submission',
        params: {
          caseId,
          draftKey: routeParams.draftKey,
          newCaseSessionId: routeParams.newCaseSessionId,
          editedPhotoId: photoId,
          editedUri: safeUri,
          editedAnnotations: annotations as unknown as BaseAnnotation[],
        },
        merge: true,
      });
    } else {
      navigation.navigate('Preview', { editedUri: safeUri, caseId });
    }
  };

  const uriToDataUrl = async (uri: string): Promise<string | null> => {
    if (uri.startsWith('data:')) return uri;

    if (Platform.OS === 'web' && typeof fetch !== 'undefined') {
      try {
        const res = await fetch(uri);
        const blob = await res.blob();
        return await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () =>
            resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
      } catch {
        return null;
      }
    }

    return null;
  };

  const handleDone = async () => {
    const targetSize = imageSize ?? { width: 1200, height: 900 };
    setProcessing(true);

    try {
      setSelectedId(null);
      setCropRect(null);

      if (skiaImage && isSkiaAvailable()) {
        const surface = Skia.Surface.MakeRaster(targetSize.width, targetSize.height);
        if (surface) {
          const canvas = surface.getCanvas();
          canvas.clear(Skia.Color('#000000'));
          canvas.drawImageRect(
            skiaImage,
            Skia.XYWHRect(0, 0, skiaImage.width(), skiaImage.height()),
            Skia.XYWHRect(0, 0, targetSize.width, targetSize.height),
            Skia.Paint()
          );

          for (const ann of annotations) {
            if (ann.kind === 'blur') {
              canvas.save();
              canvas.clipRect(Skia.XYWHRect(ann.x, ann.y, ann.w, ann.h), 1, true);
              const blurPaint = Skia.Paint();
              blurPaint.setImageFilter(
                Skia.ImageFilter.MakeBlur(ann.sigma, ann.sigma, TileMode.Clamp, null)
              );
              canvas.drawImageRect(
                skiaImage,
                Skia.XYWHRect(0, 0, skiaImage.width(), skiaImage.height()),
                Skia.XYWHRect(0, 0, targetSize.width, targetSize.height),
                blurPaint
              );
              const veilPaint = Skia.Paint();
              veilPaint.setColor(Skia.Color('#FFFFFF'));
              veilPaint.setAlphaf(0.14);
              canvas.drawRect(Skia.XYWHRect(ann.x, ann.y, ann.w, ann.h), veilPaint);
              canvas.restore();
            } else if (ann.kind === 'rect') {
              const paint = Skia.Paint();
              paint.setColor(Skia.Color(ann.color));
              paint.setAntiAlias(true);
              if (ann.filled) {
                paint.setStyle(PaintStyle.Fill);
                paint.setAlphaf(0.35);
              } else {
                paint.setStyle(PaintStyle.Stroke);
                paint.setStrokeWidth(ann.strokeWidth);
              }
              canvas.drawRect(Skia.XYWHRect(ann.x, ann.y, ann.w, ann.h), paint);
            } else if (ann.kind === 'circle') {
              const paint = Skia.Paint();
              paint.setColor(Skia.Color(ann.color));
              paint.setAntiAlias(true);
              if (ann.filled) {
                paint.setStyle(PaintStyle.Fill);
                paint.setAlphaf(0.35);
              } else {
                paint.setStyle(PaintStyle.Stroke);
                paint.setStrokeWidth(ann.strokeWidth);
              }
              canvas.drawOval(Skia.XYWHRect(ann.x, ann.y, ann.w, ann.h), paint);
            } else if (ann.kind === 'arrow') {
              const headLen = Math.max(20, ann.width * 4.5);
              const headW = Math.max(14, ann.width * 3.2);
              const { shaft, head } = buildArrowPaths(
                ann.x1,
                ann.y1,
                ann.x2,
                ann.y2,
                headLen,
                headW
              );
              const linePaint = Skia.Paint();
              linePaint.setColor(Skia.Color(ann.color));
              linePaint.setStyle(PaintStyle.Stroke);
              linePaint.setStrokeWidth(ann.width);
              linePaint.setStrokeCap(StrokeCap.Round);
              linePaint.setAntiAlias(true);
              canvas.drawPath(shaft, linePaint);

              const headPaint = Skia.Paint();
              headPaint.setColor(Skia.Color(ann.color));
              headPaint.setStyle(PaintStyle.Fill);
              headPaint.setAntiAlias(true);
              canvas.drawPath(head, headPaint);
            } else if (ann.kind === 'highlighter') {
              const strokePath = buildStrokePath(ann.points);
              const hlPaint = Skia.Paint();
              hlPaint.setColor(Skia.Color(ann.color));
              hlPaint.setAlphaf(ann.alpha);
              hlPaint.setStyle(PaintStyle.Stroke);
              hlPaint.setStrokeWidth(ann.width);
              hlPaint.setStrokeCap(StrokeCap.Round);
              hlPaint.setStrokeJoin(StrokeJoin.Round);
              hlPaint.setAntiAlias(true);
              canvas.drawPath(strokePath, hlPaint);
            } else if (ann.kind === 'text' && Platform.OS !== 'web') {
              try {
                const builder = Skia.ParagraphBuilder.Make({
                  textStyle: { color: Skia.Color(ann.color), fontSize: ann.fontSize },
                });
                builder.addText(ann.text);
                const paragraph = builder.build();
                paragraph.layout(Math.max(100, targetSize.width - ann.x));
                paragraph.paint(canvas, ann.x, ann.y);
              } catch {
                // ignore if paragraph font unavailable
              }
            }
          }

          const snapshot = surface.makeImageSnapshot();
          let base64 = snapshot ? await snapshot.encodeToBase64() : '';

          if (base64) {
            const overlayTexts = annotations.filter(
              (a): a is TextAnnotation | SpeechBubbleAnnotation =>
                a.kind === 'text' || a.kind === 'speech'
            );
            if (Platform.OS === 'web' && overlayTexts.length > 0) {
              base64 = await compositeTextOnWeb(
                `data:image/png;base64,${base64}`,
                targetSize.width,
                targetSize.height,
                overlayTexts
              );
            }

            const cacheDir =
              (FileSystem as unknown as { cacheDir?: string }).cacheDir ?? '';
            const documentDir =
              (FileSystem as unknown as { documentDirectory?: string })
                .documentDirectory ?? '';
            const dir = cacheDir || documentDir || '';
            if (dir) {
              const outputUri = `${dir}edited_${Date.now()}.png`;
              await FileSystem.writeAsStringAsync(outputUri, base64, {
                encoding: 'base64',
              });
              navigateWithResult(outputUri);
              return;
            }

            if (Platform.OS === 'web') {
              navigateWithResult(`data:image/png;base64,${base64}`);
              return;
            }
          }
        }
      }

      if (Platform.OS === 'web') {
        const safeSrc = (await uriToDataUrl(currentUri)) || currentUri;
        const rendered = await renderAnnotationsOnWebCanvas(
          safeSrc,
          targetSize.width,
          targetSize.height,
          annotations
        );
        navigateWithResult(rendered || safeSrc || currentUri);
        return;
      }

      if (shotRef.current) {
        const uri = await captureRef(shotRef as React.RefObject<React.Component>, {
          format: 'jpg',
          quality: 0.85,
        });
        if (uri) {
          navigateWithResult(uri);
          return;
        }
      }

      navigateWithResult(currentUri);
    } catch (error) {
      showAlert('Render failed', error instanceof Error ? error.message : String(error));
      navigateWithResult(currentUri);
    } finally {
      setProcessing(false);
    }
  };

  const renderSkiaBlur = (ann: BlurAnnotation, isDraft = false) => {
    if (!display || !skiaImage) return null;
    const { x: vx, y: vy } = toView(display, ann.x, ann.y);
    const vw = ann.w * display.scale;
    const vh = ann.h * display.scale;
    const selected = selectedId === ann.id || isDraft;

    return (
      <Group key={ann.id}>
        <Group clip={Skia.XYWHRect(vx, vy, vw, vh)}>
          <SkiaImage
            image={skiaImage}
            x={display.ox}
            y={display.oy}
            width={display.dw}
            height={display.dh}
            fit="contain"
          >
            <Blur blur={Math.max(4, ann.sigma * display.scale)} mode="clamp" />
          </SkiaImage>
          <Rect x={vx} y={vy} width={vw} height={vh} color="rgba(255,255,255,0.14)" />
        </Group>

        {selected && (
          <>
            <Rect
              x={vx}
              y={vy}
              width={vw}
              height={vh}
              style="stroke"
              strokeWidth={1.8}
              color="#FFFFFF"
            />
            {[
              { x: vx - 4, y: vy - 4 },
              { x: vx + vw - 4, y: vy - 4 },
              { x: vx - 4, y: vy + vh - 4 },
              { x: vx + vw - 4, y: vy + vh - 4 },
            ].map((corner, idx) => (
              <Rect
                key={idx}
                x={corner.x}
                y={corner.y}
                width={8}
                height={8}
                color="#FFFFFF"
              />
            ))}
          </>
        )}
      </Group>
    );
  };

  const renderSkiaArrow = (ann: ArrowAnnotation, isDraft = false) => {
    if (!display) return null;
    const p1 = toView(display, ann.x1, ann.y1);
    const p2 = toView(display, ann.x2, ann.y2);
    const strokeW = Math.max(3, ann.width * display.scale);
    const { shaft, head } = buildArrowPaths(
      p1.x,
      p1.y,
      p2.x,
      p2.y,
      Math.max(16, strokeW * 4.2),
      Math.max(12, strokeW * 3.1)
    );
    const selected = selectedId === ann.id && !isDraft;

    return (
      <Group key={ann.id} opacity={isDraft ? 0.8 : 1}>
        <Path
          path={shaft}
          style="stroke"
          strokeWidth={strokeW}
          strokeCap="round"
          color={ann.color}
        />
        <Path path={head} style="fill" color={ann.color} />
        {selected && (
          <>
            <Circle cx={p1.x} cy={p1.y} r={6} color="#FFFFFF" />
            <Circle cx={p1.x} cy={p1.y} r={4} color={ann.color} />
            <Circle cx={p2.x} cy={p2.y} r={6} color="#FFFFFF" />
            <Circle cx={p2.x} cy={p2.y} r={4} color={ann.color} />
          </>
        )}
      </Group>
    );
  };

  const renderSkiaHighlighter = (ann: HighlighterAnnotation, isDraft = false) => {
    if (!display) return null;
    const viewPoints = ann.points.map((p) => toView(display, p.x, p.y));
    const path = buildStrokePath(viewPoints);
    return (
      <Path
        key={ann.id}
        path={path}
        style="stroke"
        strokeWidth={Math.max(10, ann.width * display.scale)}
        strokeCap="round"
        strokeJoin="round"
        color={ann.color}
        opacity={isDraft ? ann.alpha * 0.85 : ann.alpha}
      />
    );
  };

  const renderSkiaShape = (
    ann: RectShapeAnnotation | CircleShapeAnnotation,
    isDraft = false
  ) => {
    if (!display) return null;
    const { x: vx, y: vy } = toView(display, ann.x, ann.y);
    const vw = ann.w * display.scale;
    const vh = ann.h * display.scale;
    const sw = Math.max(2.5, ann.strokeWidth * display.scale);
    const selected = selectedId === ann.id && !isDraft;

    return (
      <Group key={ann.id} opacity={isDraft ? 0.85 : 1}>
        {ann.kind === 'rect' ? (
          <>
            {ann.filled && (
              <Rect x={vx} y={vy} width={vw} height={vh} color={ann.color} opacity={0.35} />
            )}
            <Rect
              x={vx}
              y={vy}
              width={vw}
              height={vh}
              style="stroke"
              strokeWidth={sw}
              color={ann.color}
            />
          </>
        ) : (
          <>
            {ann.filled && (
              <Path
                path={(() => {
                  const b = Skia.PathBuilder.Make();
                  b.addOval(Skia.XYWHRect(vx, vy, vw, vh));
                  return b.build();
                })()}
                style="fill"
                color={ann.color}
                opacity={0.35}
              />
            )}
            <Path
              path={(() => {
                const b = Skia.PathBuilder.Make();
                b.addOval(Skia.XYWHRect(vx, vy, vw, vh));
                return b.build();
              })()}
              style="stroke"
              strokeWidth={sw}
              color={ann.color}
            />
          </>
        )}
        {selected &&
          [
            { x: vx - 4, y: vy - 4 },
            { x: vx + vw - 4, y: vy - 4 },
            { x: vx - 4, y: vy + vh - 4 },
            { x: vx + vw - 4, y: vy + vh - 4 },
          ].map((corner, idx) => (
            <Rect key={idx} x={corner.x} y={corner.y} width={8} height={8} color="#FFFFFF" />
          ))}
      </Group>
    );
  };

  const renderSkiaAnnotation = (ann: ExtendedAnnotation, isDraft = false) => {
    if (ann.kind === 'blur') return renderSkiaBlur(ann, isDraft);
    if (ann.kind === 'arrow') return renderSkiaArrow(ann, isDraft);
    if (ann.kind === 'highlighter') return renderSkiaHighlighter(ann, isDraft);
    if (ann.kind === 'rect' || ann.kind === 'circle') return renderSkiaShape(ann, isDraft);
    return null;
  };

  const renderSvgAnnotation = (ann: ExtendedAnnotation, isDraft = false) => {
    if (!display) return null;
    if (ann.kind === 'blur') {
      const { x: vx, y: vy } = toView(display, ann.x, ann.y);
      const vw = ann.w * display.scale;
      const vh = ann.h * display.scale;
      const selected = selectedId === ann.id || isDraft;
      return (
        <React.Fragment key={ann.id}>
          <SvgRect
            x={vx}
            y={vy}
            width={vw}
            height={vh}
            fill="rgba(220, 226, 235, 0.78)"
            stroke={selected ? '#FFFFFF' : 'rgba(255,255,255,0.45)'}
            strokeWidth={selected ? 1.8 : 1}
          />
          {selected &&
            [
              { x: vx - 4, y: vy - 4 },
              { x: vx + vw - 4, y: vy - 4 },
              { x: vx - 4, y: vy + vh - 4 },
              { x: vx + vw - 4, y: vy + vh - 4 },
            ].map((corner, idx) => (
              <SvgRect key={idx} x={corner.x} y={corner.y} width={8} height={8} fill="#FFFFFF" />
            ))}
        </React.Fragment>
      );
    }
    if (ann.kind === 'rect' || ann.kind === 'circle') {
      const { x: vx, y: vy } = toView(display, ann.x, ann.y);
      const vw = ann.w * display.scale;
      const vh = ann.h * display.scale;
      const sw = Math.max(2.5, ann.strokeWidth * display.scale);
      const selected = selectedId === ann.id && !isDraft;
      return (
        <React.Fragment key={ann.id}>
          {ann.kind === 'rect' ? (
            <SvgRect
              x={vx}
              y={vy}
              width={vw}
              height={vh}
              fill={ann.filled ? ann.color : 'none'}
              fillOpacity={ann.filled ? 0.35 : 0}
              stroke={ann.color}
              strokeWidth={sw}
              opacity={isDraft ? 0.85 : 1}
            />
          ) : (
            <SvgEllipse
              cx={vx + vw / 2}
              cy={vy + vh / 2}
              rx={vw / 2}
              ry={vh / 2}
              fill={ann.filled ? ann.color : 'none'}
              fillOpacity={ann.filled ? 0.35 : 0}
              stroke={ann.color}
              strokeWidth={sw}
              opacity={isDraft ? 0.85 : 1}
            />
          )}
          {selected &&
            [
              { x: vx - 4, y: vy - 4 },
              { x: vx + vw - 4, y: vy - 4 },
              { x: vx - 4, y: vy + vh - 4 },
              { x: vx + vw - 4, y: vy + vh - 4 },
            ].map((corner, idx) => (
              <SvgRect key={idx} x={corner.x} y={corner.y} width={8} height={8} fill="#FFFFFF" />
            ))}
        </React.Fragment>
      );
    }
    if (ann.kind === 'arrow') {
      const p1 = toView(display, ann.x1, ann.y1);
      const p2 = toView(display, ann.x2, ann.y2);
      const strokeW = Math.max(3, ann.width * display.scale);
      const { shaftEnd, left, right } = computeArrowGeometry(
        p1.x,
        p1.y,
        p2.x,
        p2.y,
        Math.max(16, strokeW * 4.2),
        Math.max(12, strokeW * 3.1)
      );
      const selected = selectedId === ann.id && !isDraft;
      return (
        <React.Fragment key={ann.id}>
          <SvgLine
            x1={p1.x}
            y1={p1.y}
            x2={shaftEnd.x}
            y2={shaftEnd.y}
            stroke={ann.color}
            strokeWidth={strokeW}
            strokeLinecap="round"
            opacity={isDraft ? 0.8 : 1}
          />
          <SvgPolygon
            points={`${p2.x},${p2.y} ${left.x},${left.y} ${right.x},${right.y}`}
            fill={ann.color}
            opacity={isDraft ? 0.8 : 1}
          />
          {selected && (
            <>
              <SvgCircle
                cx={p1.x}
                cy={p1.y}
                r={5}
                fill={ann.color}
                stroke="#FFFFFF"
                strokeWidth={2}
              />
              <SvgCircle
                cx={p2.x}
                cy={p2.y}
                r={5}
                fill={ann.color}
                stroke="#FFFFFF"
                strokeWidth={2}
              />
            </>
          )}
        </React.Fragment>
      );
    }
    if (ann.kind === 'highlighter') {
      const pts = ann.points
        .map((p) => toView(display, p.x, p.y))
        .map((p) => `${p.x},${p.y}`)
        .join(' ');
      return (
        <SvgPolyline
          key={ann.id}
          points={pts}
          fill="none"
          stroke={ann.color}
          strokeWidth={Math.max(10, ann.width * display.scale)}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={isDraft ? ann.alpha * 0.85 : ann.alpha}
        />
      );
    }
    return null;
  };

  const textAnnotations = annotations.filter(
    (a): a is TextAnnotation => a.kind === 'text'
  );
  const speechAnnotations = annotations.filter(
    (a): a is SpeechBubbleAnnotation => a.kind === 'speech'
  );
  const allAnnotationsWithDraft = draft ? [...annotations, draft] : annotations;
  const useSkiaCanvas = Boolean(skiaImage && isSkiaAvailable());

  return (
    <View style={styles.page}>
      <StatusBar barStyle="light-content" />

      <SafeAreaView edges={['top']} style={styles.topSafe}>
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={() => navigation.navigate('Submission')}
            style={styles.cancelBtn}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>

          <View style={styles.topRightGroup}>
            {showShapeFillToggle && (
              <TouchableOpacity
                style={[styles.fillPill, effectiveShapeFilled && styles.fillPillActive]}
                onPress={handleToggleFillOption}
              >
                <Text
                  style={[styles.fillPillText, effectiveShapeFilled && styles.fillPillTextActive]}
                >
                  {effectiveShapeFilled ? 'Filled' : 'Fill'}
                </Text>
              </TouchableOpacity>
            )}

            {cropRect ? (
              <TouchableOpacity style={styles.applyCropBtn} onPress={handleApplyCrop}>
                <Text style={styles.applyCropText}>Apply Crop</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.doneBtn, (processing || !imageSize) && styles.disabled]}
                onPress={handleDone}
                disabled={processing || !imageSize}
              >
                {processing ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.doneText}>Done</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>
      </SafeAreaView>

      <View
        ref={shotRef}
        collapsable={false}
        style={styles.canvasWrapper}
        onLayout={onCanvasLayout}
      >
        {!useSkiaCanvas && (
          <RNImage
            source={{ uri: currentUri }}
            style={
              display
                ? {
                    position: 'absolute',
                    left: display.ox,
                    top: display.oy,
                    width: display.dw,
                    height: display.dh,
                  }
                : StyleSheet.absoluteFill
            }
            resizeMode="contain"
          />
        )}

        {useSkiaCanvas ? (
          <Canvas style={styles.canvas}>
            {skiaImage && display && (
              <SkiaImage
                image={skiaImage}
                x={display.ox}
                y={display.oy}
                width={display.dw}
                height={display.dh}
                fit="contain"
              />
            )}
            {annotations.map((ann) => renderSkiaAnnotation(ann, false))}
            {draft && renderSkiaAnnotation(draft, true)}
          </Canvas>
        ) : (
          display && (
            <Svg
              style={StyleSheet.absoluteFill}
              width={canvasSize.width}
              height={canvasSize.height}
            >
              {allAnnotationsWithDraft.map((ann) =>
                renderSvgAnnotation(ann, ann.id === draft?.id)
              )}
            </Svg>
          )
        )}

        {display && speechAnnotations.length > 0 && (
          <Svg
            style={StyleSheet.absoluteFill}
            width={canvasSize.width}
            height={canvasSize.height}
            pointerEvents="none"
          >
            {speechAnnotations.map((sp) => {
              const p = toView(display, sp.x, sp.y);
              const t = toView(display, sp.tailX, sp.tailY);
              const vw = sp.w * display.scale;
              const vh = sp.h * display.scale;
              const dPath = buildSpeechBubbleSvgPath(p.x, p.y, vw, vh, t.x, t.y, 12);
              return (
                <React.Fragment key={sp.id}>
                  <SvgPath
                    d={dPath}
                    fill={sp.filled ? sp.color : '#FFFFFF'}
                    fillOpacity={sp.filled ? 0.92 : 0.94}
                    stroke={sp.color}
                    strokeWidth={2.5}
                  />
                  {selectedId === sp.id && (
                    <SvgCircle
                      cx={t.x}
                      cy={t.y}
                      r={5}
                      fill="#3B82F6"
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </Svg>
        )}

        {display &&
          speechAnnotations.map((sp) => {
            const p = toView(display, sp.x, sp.y);
            const vw = sp.w * display.scale;
            const vh = sp.h * display.scale;
            return (
              <View
                key={`${sp.id}_label`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: p.x + 8,
                  top: p.y + 6,
                  width: Math.max(20, vw - 16),
                  height: Math.max(20, vh - 12),
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <Text
                  numberOfLines={3}
                  style={{
                    color: sp.filled ? '#FFFFFF' : '#111827',
                    fontSize: Math.max(12, sp.fontSize * display.scale * 0.72),
                    fontWeight: '700',
                    textAlign: 'center',
                  }}
                >
                  {sp.text}
                </Text>
              </View>
            );
          })}

        {display &&
          textAnnotations.map((ann) => {
            const pos = toView(display, ann.x, ann.y);
            const selected = selectedId === ann.id;
            return (
              <View
                key={ann.id}
                pointerEvents="none"
                style={[
                  styles.textOverlay,
                  {
                    left: pos.x,
                    top: pos.y,
                    borderColor: selected ? '#3B82F6' : 'transparent',
                  },
                ]}
              >
                <Text
                  style={{
                    color: ann.color,
                    fontSize: Math.max(13, ann.fontSize * display.scale),
                    fontWeight: '700',
                    textShadowColor: 'rgba(0,0,0,0.6)',
                    textShadowOffset: { width: 0, height: 1 },
                    textShadowRadius: 3,
                  }}
                >
                  {ann.text}
                </Text>
              </View>
            );
          })}

        {display && cropRect && (
          <Svg
            style={StyleSheet.absoluteFill}
            width={canvasSize.width}
            height={canvasSize.height}
            pointerEvents="none"
          >
            {(() => {
              const p = toView(display, cropRect.x, cropRect.y);
              const vw = cropRect.w * display.scale;
              const vh = cropRect.h * display.scale;
              return (
                <>
                  <SvgRect
                    x={p.x}
                    y={p.y}
                    width={vw}
                    height={vh}
                    fill="rgba(59, 130, 246, 0.14)"
                    stroke="#3B82F6"
                    strokeWidth={2}
                  />
                  {[
                    { x: p.x - 5, y: p.y - 5 },
                    { x: p.x + vw - 5, y: p.y - 5 },
                    { x: p.x - 5, y: p.y + vh - 5 },
                    { x: p.x + vw - 5, y: p.y + vh - 5 },
                  ].map((c, idx) => (
                    <SvgRect key={idx} x={c.x} y={c.y} width={10} height={10} fill="#3B82F6" />
                  ))}
                </>
              );
            })()}
          </Svg>
        )}

        <View
          ref={responderRef}
          style={StyleSheet.absoluteFill}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={onTouchStart}
          onResponderMove={onTouchMove}
          onResponderRelease={onTouchEnd}
          onResponderTerminate={onTouchEnd}
        />

        {imageLoading && (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator size="large" color="#FFFFFF" />
          </View>
        )}

        {loadFailed && !imageLoading && (
          <View style={styles.loadingOverlay}>
            <Text style={styles.errorText}>Unable to load photograph.</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => navigation.goBack()}>
              <Text style={styles.retryBtnText}>Go Back</Text>
            </TouchableOpacity>
          </View>
        )}

        {colorPickerOpen && (
          <View style={styles.colorTray}>
            {COLOR_SWATCHES.map((swatch) => (
              <TouchableOpacity
                key={swatch}
                style={[
                  styles.swatch,
                  { backgroundColor: swatch },
                  activeColor === swatch && styles.swatchActive,
                ]}
                onPress={() => handleSelectColor(swatch)}
              />
            ))}
          </View>
        )}
      </View>

      <SafeAreaView edges={['bottom']} style={styles.bottomDockWrapper}>
        {toolsExpanded && (
          <View style={styles.carouselContainer}>
            <TouchableOpacity
              style={styles.pagerBtn}
              onPress={() => scrollCarouselBy(-CAROUSEL_STEP_PX)}
              accessibilityLabel="Previous tools"
            >
              <Text style={styles.pagerArrow}>{'‹'}</Text>
            </TouchableOpacity>

            <ScrollView
              ref={carouselRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              scrollEventThrottle={16}
              onScroll={(e) => {
                carouselScrollX.current = e.nativeEvent.contentOffset.x;
              }}
              contentContainerStyle={styles.carouselTrack}
            >
              <TouchableOpacity style={styles.toolItem} onPress={() => selectTool('blur')}>
                <View style={[styles.circleBtn, mode === 'blur' && styles.circleBtnActive]}>
                  <BlurBoxToolIcon size={18} color="#111827" />
                </View>
                <Text style={[styles.toolCaption, mode === 'blur' && styles.toolCaptionActive]}>
                  blur
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toolItem} onPress={() => selectTool('arrow')}>
                <View style={[styles.circleBtn, mode === 'arrow' && styles.circleBtnActive]}>
                  <ArrowToolIcon size={18} color="#111827" />
                </View>
                <Text style={[styles.toolCaption, mode === 'arrow' && styles.toolCaptionActive]}>
                  arrow
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toolItem} onPress={() => selectTool('highlighter')}>
                <View style={[styles.circleBtn, mode === 'highlighter' && styles.circleBtnActive]}>
                  <HighlighterToolIcon size={18} color="#111827" />
                </View>
                <Text
                  style={[styles.toolCaption, mode === 'highlighter' && styles.toolCaptionActive]}
                >
                  highlighter
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toolItem} onPress={() => selectTool('text')}>
                <View style={[styles.circleBtn, mode === 'text' && styles.circleBtnActive]}>
                  <TextToolIcon size={18} color="#111827" />
                </View>
                <Text style={[styles.toolCaption, mode === 'text' && styles.toolCaptionActive]}>
                  text
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.toolItem}
                onPress={() => setColorPickerOpen((open) => !open)}
              >
                <View
                  style={[
                    styles.circleBtn,
                    colorPickerOpen && styles.circleBtnActive,
                    { borderWidth: 2.5, borderColor: activeColor },
                  ]}
                >
                  <ColorPickerToolIcon size={18} />
                </View>
                <Text style={[styles.toolCaption, colorPickerOpen && styles.toolCaptionActive]}>
                  color
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toolItem} onPress={() => selectTool('crop')}>
                <View style={[styles.circleBtn, mode === 'crop' && styles.circleBtnActive]}>
                  <Text style={styles.glyphDark}>✂</Text>
                </View>
                <Text style={[styles.toolCaption, mode === 'crop' && styles.toolCaptionActive]}>
                  crop
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toolItem} onPress={() => selectTool('rect')}>
                <View style={[styles.circleBtn, mode === 'rect' && styles.circleBtnActive]}>
                  <View
                    style={[
                      styles.miniRectGlyph,
                      { borderColor: activeColor },
                      shapeFilled && { backgroundColor: activeColor },
                    ]}
                  />
                </View>
                <Text style={[styles.toolCaption, mode === 'rect' && styles.toolCaptionActive]}>
                  rect
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toolItem} onPress={() => selectTool('circle')}>
                <View style={[styles.circleBtn, mode === 'circle' && styles.circleBtnActive]}>
                  <View
                    style={[
                      styles.miniCircleGlyph,
                      { borderColor: activeColor },
                      shapeFilled && { backgroundColor: activeColor },
                    ]}
                  />
                </View>
                <Text style={[styles.toolCaption, mode === 'circle' && styles.toolCaptionActive]}>
                  circle
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toolItem} onPress={() => selectTool('speech')}>
                <View style={[styles.circleBtn, mode === 'speech' && styles.circleBtnActive]}>
                  <Text style={styles.glyphDark}>💬</Text>
                </View>
                <Text style={[styles.toolCaption, mode === 'speech' && styles.toolCaptionActive]}>
                  speech
                </Text>
              </TouchableOpacity>
            </ScrollView>

            <TouchableOpacity
              style={styles.pagerBtn}
              onPress={() => scrollCarouselBy(CAROUSEL_STEP_PX)}
              accessibilityLabel="Next tools"
            >
              <Text style={styles.pagerArrow}>{'›'}</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.plusFabWrapper} pointerEvents="box-none">
          <TouchableOpacity
            style={[styles.plusFab, toolsExpanded && styles.plusFabExpanded]}
            onPress={() => {
              setColorPickerOpen(false);
              setToolsExpanded((prev) => !prev);
            }}
            accessibilityLabel="Toggle editor tools"
          >
            <Text style={styles.plusFabText}>{toolsExpanded ? '×' : '+'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.actionBar}>
          <View style={styles.actionSide}>
            <TouchableOpacity
              style={styles.actionIconBtn}
              onPress={handleEditButtonPress}
              accessibilityLabel="Edit selected annotation"
            >
              <EditActionIcon color={mode === 'select' ? '#1D6FF2' : '#111827'} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionIconBtn, !selectedId && styles.disabled]}
              onPress={handleDeleteSelected}
              disabled={!selectedId}
              accessibilityLabel="Delete selected annotation"
            >
              <DeleteActionIcon color="#111827" />
            </TouchableOpacity>
          </View>

          <View style={styles.centerSpacer} />

          <View style={styles.actionSide}>
            <TouchableOpacity
              style={[styles.actionIconBtn, redoStack.length === 0 && styles.disabled]}
              onPress={handleRedo}
              disabled={redoStack.length === 0}
              accessibilityLabel="Redo"
            >
              <RedoIcon color="#111827" />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionIconBtn, undoStack.length === 0 && styles.disabled]}
              onPress={handleUndo}
              disabled={undoStack.length === 0}
              accessibilityLabel="Undo"
            >
              <UndoIcon size={20} color="#111827" />
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>

      <Modal
        visible={textModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTextModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingTextId
                ? 'Edit Text'
                : textModalKind === 'speech'
                ? 'Speech Bubble Text'
                : 'Add Label Text'}
            </Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Enter annotation text..."
              placeholderTextColor="#9CA3AF"
              value={textInputValue}
              onChangeText={setTextInputValue}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancel}
                onPress={() => setTextModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSave} onPress={handleConfirmText}>
                <Text style={styles.modalSaveText}>{editingTextId ? 'Save' : 'Add'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

async function compositeTextOnWeb(
  baseDataUrl: string,
  width: number,
  height: number,
  items: Array<TextAnnotation | SpeechBubbleAnnotation>
): Promise<string> {
  const g = globalThis as unknown as WebGlobals;
  if (!g.Image || !g.document) {
    return baseDataUrl.replace(/^data:image\/png;base64,/, '');
  }
  const ImageCtor = g.Image;
  const doc = g.document;

  return new Promise((resolve) => {
    const img = new ImageCtor();
    img.onload = () => {
      const canvas = doc.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(baseDataUrl.replace(/^data:image\/png;base64,/, ''));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      for (const item of items) {
        if (item.kind === 'speech') {
          ctx.save();
          ctx.fillStyle = item.filled ? item.color : 'rgba(255,255,255,0.94)';
          ctx.strokeStyle = item.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.rect(item.x, item.y, item.w, item.h);
          ctx.fill();
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(item.x + item.w * 0.2, item.y + item.h);
          ctx.lineTo(item.tailX, item.tailY);
          ctx.lineTo(item.x + item.w * 0.35, item.y + item.h);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.font = `700 ${Math.round(item.fontSize * 0.72)}px sans-serif`;
          ctx.fillStyle = item.filled ? '#FFFFFF' : '#111827';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(item.text, item.x + item.w / 2, item.y + item.h / 2);
          ctx.restore();
        } else {
          ctx.save();
          ctx.font = `700 ${item.fontSize}px sans-serif`;
          ctx.fillStyle = item.color;
          ctx.textBaseline = 'top';
          ctx.textAlign = 'left';
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = 4;
          ctx.fillText(item.text, item.x, item.y);
          ctx.restore();
        }
      }
      const out = canvas.toDataURL('image/png');
      resolve(out.replace(/^data:image\/png;base64,/, ''));
    };
    img.onerror = () => resolve(baseDataUrl.replace(/^data:image\/png;base64,/, ''));
    img.src = baseDataUrl;
  });
}

async function renderAnnotationsOnWebCanvas(
  uri: string,
  width: number,
  height: number,
  annotations: ExtendedAnnotation[]
): Promise<string | null> {
  const g = globalThis as unknown as WebGlobals;
  if (!g.Image || !g.document) return null;
  const ImageCtor = g.Image;
  const doc = g.document;

  return new Promise((resolve) => {
    const img = new ImageCtor();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = doc.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      for (const ann of annotations) {
        if (ann.kind === 'blur') {
          ctx.save();
          ctx.beginPath();
          ctx.rect(ann.x, ann.y, ann.w, ann.h);
          ctx.clip();
          ctx.filter = `blur(${Math.max(8, ann.sigma)}px)`;
          ctx.drawImage(img, 0, 0, width, height);
          ctx.filter = 'none';
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.fillRect(ann.x, ann.y, ann.w, ann.h);
          ctx.restore();
        } else if (ann.kind === 'rect') {
          ctx.save();
          ctx.strokeStyle = ann.color;
          ctx.fillStyle = ann.color;
          ctx.lineWidth = ann.strokeWidth;
          if (ann.filled) {
            ctx.globalAlpha = 0.35;
            ctx.fillRect(ann.x, ann.y, ann.w, ann.h);
            ctx.globalAlpha = 1;
          }
          ctx.strokeRect(ann.x, ann.y, ann.w, ann.h);
          ctx.restore();
        } else if (ann.kind === 'circle') {
          ctx.save();
          ctx.strokeStyle = ann.color;
          ctx.fillStyle = ann.color;
          ctx.lineWidth = ann.strokeWidth;
          ctx.beginPath();
          ctx.ellipse(
            ann.x + ann.w / 2,
            ann.y + ann.h / 2,
            ann.w / 2,
            ann.h / 2,
            0,
            0,
            Math.PI * 2
          );
          if (ann.filled) {
            ctx.globalAlpha = 0.35;
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          ctx.stroke();
          ctx.restore();
        } else if (ann.kind === 'speech') {
          ctx.save();
          ctx.fillStyle = ann.filled ? ann.color : 'rgba(255,255,255,0.94)';
          ctx.strokeStyle = ann.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.rect(ann.x, ann.y, ann.w, ann.h);
          ctx.fill();
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(ann.x + ann.w * 0.2, ann.y + ann.h);
          ctx.lineTo(ann.tailX, ann.tailY);
          ctx.lineTo(ann.x + ann.w * 0.35, ann.y + ann.h);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.font = `700 ${Math.round(ann.fontSize * 0.72)}px sans-serif`;
          ctx.fillStyle = ann.filled ? '#FFFFFF' : '#111827';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ann.text, ann.x + ann.w / 2, ann.y + ann.h / 2);
          ctx.restore();
        } else if (ann.kind === 'arrow') {
          const headLen = Math.max(20, ann.width * 4.5);
          const headW = Math.max(14, ann.width * 3.2);
          const { shaftEnd, left, right } = computeArrowGeometry(
            ann.x1,
            ann.y1,
            ann.x2,
            ann.y2,
            headLen,
            headW
          );
          ctx.save();
          ctx.strokeStyle = ann.color;
          ctx.fillStyle = ann.color;
          ctx.lineWidth = ann.width;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ann.x1, ann.y1);
          ctx.lineTo(shaftEnd.x, shaftEnd.y);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(ann.x2, ann.y2);
          ctx.lineTo(left.x, left.y);
          ctx.lineTo(right.x, right.y);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else if (ann.kind === 'highlighter' && ann.points.length > 0) {
          ctx.save();
          ctx.globalAlpha = ann.alpha;
          ctx.strokeStyle = ann.color;
          ctx.lineWidth = ann.width;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(ann.points[0].x, ann.points[0].y);
          for (let i = 1; i < ann.points.length; i += 1) {
            ctx.lineTo(ann.points[i].x, ann.points[i].y);
          }
          ctx.stroke();
          ctx.restore();
        } else if (ann.kind === 'text') {
          ctx.save();
          ctx.font = `700 ${ann.fontSize}px sans-serif`;
          ctx.fillStyle = ann.color;
          ctx.textBaseline = 'top';
          ctx.textAlign = 'left';
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = 4;
          ctx.fillText(ann.text, ann.x, ann.y);
          ctx.restore();
        }
      }

      try {
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = uri;
  });
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#111214',
  },
  topSafe: {
    backgroundColor: '#111214',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fillPill: {
    backgroundColor: '#27272A',
    borderWidth: 1,
    borderColor: '#52525B',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  fillPillActive: {
    backgroundColor: '#FACC15',
    borderColor: '#FACC15',
  },
  fillPillText: {
    color: '#E5E7EB',
    fontSize: 12.5,
    fontWeight: '700',
  },
  fillPillTextActive: {
    color: '#111827',
  },
  cancelBtn: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  cancelText: {
    color: '#E5E7EB',
    fontSize: 16,
    fontWeight: '500',
  },
  doneBtn: {
    backgroundColor: '#1D6FF2',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 7,
    minWidth: 68,
    alignItems: 'center',
  },
  doneText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  applyCropBtn: {
    backgroundColor: '#1D6FF2',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  applyCropText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.35,
  },
  canvasWrapper: {
    flex: 1,
    backgroundColor: '#000000',
    position: 'relative',
  },
  canvas: {
    flex: 1,
    backgroundColor: '#000000',
  },
  textOverlay: {
    position: 'absolute',
    borderWidth: 1.5,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(0,0,0,0.75)',
  },
  errorText: {
    color: '#E5E7EB',
    fontSize: 15,
    fontWeight: '600',
  },
  retryBtn: {
    backgroundColor: '#1D6FF2',
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  colorTray: {
    position: 'absolute',
    bottom: 18,
    alignSelf: 'center',
    flexDirection: 'row',
    backgroundColor: '#27272A',
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 12,
    borderWidth: 1,
    borderColor: '#3F3F46',
  },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  swatchActive: {
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.15 }],
  },
  bottomDockWrapper: {
    backgroundColor: 'transparent',
  },
  carouselContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(17, 24, 39, 0.92)',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  carouselTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 14,
  },
  pagerBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pagerArrow: {
    color: '#F9FAFB',
    fontSize: 26,
    fontWeight: '700',
    lineHeight: 28,
  },
  toolItem: {
    width: 64,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtnActive: {
    backgroundColor: '#FACC15',
    borderWidth: 2,
    borderColor: '#1D6FF2',
  },
  glyphDark: {
    color: '#111827',
    fontSize: 16,
    fontWeight: '700',
  },
  miniRectGlyph: {
    width: 16,
    height: 12,
    borderWidth: 2,
    borderRadius: 2,
  },
  miniCircleGlyph: {
    width: 15,
    height: 15,
    borderWidth: 2,
    borderRadius: 7.5,
  },
  toolCaption: {
    color: '#F3F4F6',
    fontSize: 10.5,
    fontWeight: '600',
  },
  toolCaptionActive: {
    color: '#FACC15',
    fontWeight: '700',
  },
  plusFabWrapper: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    zIndex: 20,
  },
  plusFab: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#93C5FD',
    elevation: 5,
  },
  plusFabExpanded: {
    backgroundColor: '#FDE047',
  },
  plusFabText: {
    color: '#111827',
    fontSize: 28,
    fontWeight: '600',
    lineHeight: 30,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F9FAFB',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  actionSide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
  },
  centerSpacer: {
    width: 56,
  },
  actionIconBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#1F2937',
    borderRadius: 14,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: '#374151',
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  modalInput: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#4B5563',
    borderRadius: 8,
    padding: 10,
    color: '#FFFFFF',
    fontSize: 15,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalCancel: {
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  modalCancelText: {
    color: '#9CA3AF',
    fontSize: 14,
    fontWeight: '600',
  },
  modalSave: {
    backgroundColor: '#1D6FF2',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 18,
  },
  modalSaveText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
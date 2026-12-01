import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  GestureResponderEvent,
  Image as RNImage,
  LayoutChangeEvent,
  Modal,
  Platform,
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
  Line as SvgLine,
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
  Annotation,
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
} from '../components/Icons';

type EditorRoute = RouteProp<RootStackParamList, 'Editor'>;
type ToolMode = 'select' | 'blur' | 'arrow' | 'highlighter' | 'text';
type Corner = 'tl' | 'tr' | 'bl' | 'br';

const MIN_BLUR_SIZE = APP_CONFIG.editor.minBlurSize;
const MAX_UNDO_STEPS = APP_CONFIG.editor.maxUndoSteps;

const COLOR_SWATCHES = [
  '#EF4444', // Red
  '#FACC15', // Yellow
  '#3B82F6', // Blue
  '#22C55E', // Green
  '#F97316', // Orange
  '#FFFFFF', // White
  '#111827', // Black
];

type Grab = {
  id: string;
  kind: 'move' | 'resize' | 'endpoint';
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
        shadowColor: string;
        shadowBlur: number;
        save: () => void;
        restore: () => void;
        beginPath: () => void;
        rect: (x: number, y: number, w: number, h: number) => void;
        clip: () => void;
        moveTo: (x: number, y: number) => void;
        lineTo: (x: number, y: number) => void;
        closePath: () => void;
        stroke: () => void;
        fill: () => void;
        fillRect: (x: number, y: number, w: number, h: number) => void;
        drawImage: (img: unknown, x: number, y: number, w: number, h: number) => void;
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
  const { imageUri, photoId, caseId, initialAnnotations } = route.params;

  const shotRef = useRef<React.ElementRef<typeof View> | null>(null);
  const responderRef = useRef<React.ElementRef<typeof View> | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [skiaImage, setSkiaImage] = useState<SkImage | null>(null);
  const [imageSize, setImageSize] = useState<ImageSize | null>(null);
  const [imageLoading, setImageLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [annotations, setAnnotations] = useState<Annotation[]>(initialAnnotations ?? []);
  const [undoStack, setUndoStack] = useState<Annotation[][]>([]);
  const [mode, setMode] = useState<ToolMode>('blur');
  const [activeColor, setActiveColor] = useState<string>('#EF4444');
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [blurSigma] = useState<number>(APP_CONFIG.editor.defaultBlurSigma);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [grab, setGrab] = useState<Grab | null>(null);
  const [processing, setProcessing] = useState(false);

  // Text prompt modal state
  const [textModalVisible, setTextModalVisible] = useState(false);
  const [textInputValue, setTextInputValue] = useState('');
  const [pendingTextPoint, setPendingTextPoint] = useState<{ x: number; y: number } | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const startImage = useRef({ x: 0, y: 0 });
  const dragChanged = useRef(false);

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

      const fallbackSizePromise = getFallbackImageSize(imageUri).then((sz) => {
        if (!cancelled && sz) {
          setImageSize(sz);
        }
        return sz;
      });

      const skiaReady = isSkiaAvailable();
      let decoded: SkImage | null = null;

      if (skiaReady) {
        try {
          decoded = await loadImage(imageUri);
        } catch {
          decoded = null;
        }

        if (!decoded && !cancelled) {
          if (Platform.OS === 'web') {
            const png = await convertWebUriToPngBase64(imageUri);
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
                imageUri,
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
          // Last-resort dimensions so editor can still open on unusual URIs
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
  }, [imageUri]);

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

  const recordHistory = useCallback(
    (snapshot?: Annotation[]) => {
      const stateToPush = snapshot ?? annotations;
      setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), stateToPush]);
    },
    [annotations]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, prev.length - 1));
    setAnnotations(previous);
    setSelectedId(null);
    setDraft(null);
    setGrab(null);
  }, [undoStack]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    recordHistory();
    setAnnotations((prev) => prev.filter((a) => a.id !== selectedId));
    setSelectedId(null);
    setDraft(null);
    setGrab(null);
  }, [selectedId, recordHistory]);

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

  const hitTest = useCallback(
    (ix: number, iy: number): Omit<Grab, 'origin' | 'meta'> | null => {
      if (!display) return null;
      const ptol = 18 / display.scale;
      const etol = 18 / display.scale;

      for (let i = annotations.length - 1; i >= 0; i -= 1) {
        const ann = annotations[i];
        if (ann.kind === 'blur') {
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
          if (distToSegment(ix, iy, ann.x1, ann.y1, ann.x2, ann.y2) <= 14 / display.scale) {
            return { id: ann.id, kind: 'move' };
          }
        } else if (ann.kind === 'highlighter') {
          for (let j = 1; j < ann.points.length; j += 1) {
            const p0 = ann.points[j - 1];
            const p1 = ann.points[j];
            if (distToSegment(ix, iy, p0.x, p0.y, p1.x, p1.y) <= 18 / display.scale) {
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

      const hit = hitTest(pt.x, pt.y);
      if (hit && (mode === 'select' || hit.id === selectedId)) {
        const ann = annotations.find((a) => a.id === hit.id);
        if (ann) {
          setSelectedId(hit.id);
          const meta: Record<string, number> =
            ann.kind === 'blur'
              ? { x: ann.x, y: ann.y, w: ann.w, h: ann.h }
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
      } else if (mode === 'text') {
        if (hit) {
          const existing = annotations.find((a) => a.id === hit.id);
          if (existing?.kind === 'text') {
            setEditingTextId(existing.id);
            setTextInputValue(existing.text);
            setPendingTextPoint({ x: existing.x, y: existing.y });
            setTextModalVisible(true);
            return;
          }
        }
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
      hitTest,
      mode,
      selectedId,
      annotations,
      recordHistory,
      blurSigma,
      activeColor,
      imageSize,
    ]
  );

  const onTouchMove = useCallback(
    (e: GestureResponderEvent) => {
      if (!display) return;
      const { lx, ly } = getLocalCoords(e);
      const pt = toImage(display, lx, ly);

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
    [display, draft, grab, clampBlurRect]
  );

  const onTouchEnd = useCallback(() => {
    if (draft?.kind === 'blur') {
      const fitted = clampBlurRect(draft);
      if (fitted.w >= MIN_BLUR_SIZE && fitted.h >= MIN_BLUR_SIZE) {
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
  }, [draft, grab, clampBlurRect, recordHistory]);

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
      const fontSize = Math.max(22, Math.round((imageSize?.width ?? 1000) * 0.035));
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

    setTextModalVisible(false);
    setPendingTextPoint(null);
    setEditingTextId(null);
    setTextInputValue('');
  };

  const navigateWithResult = (outputUri?: string | null) => {
    const safeUri = outputUri && outputUri.trim().length > 0 ? outputUri : imageUri;

    console.log('[Editor -> Submission]', {
      photoId,
      hasSafeUri: Boolean(safeUri),
      uriPrefix: safeUri?.slice(0, 32),
      uriLen: safeUri?.length,
    });


    if (photoId) {
      navigation.navigate({
        name: 'Submission',
        params: {
          caseId,
          editedPhotoId: photoId,
          editedUri: safeUri,
          editedAnnotations: annotations,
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
            const textAnnotations = annotations.filter(
              (a): a is TextAnnotation => a.kind === 'text'
            );
            if (Platform.OS === 'web' && textAnnotations.length > 0) {
              base64 = await compositeTextOnWeb(
                `data:image/png;base64,${base64}`,
                targetSize.width,
                targetSize.height,
                textAnnotations
              );
            }

            // On web, save the edited image to a file and pass the file URI
            // instead of the large base64 data URI to avoid navigation param issues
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

            // Fallback: pass base64 URI only if no directory available
            if (Platform.OS === 'web') {
              navigateWithResult(`data:image/png;base64,${base64}`);
              return;
            }
          }
        }
      }

      if (Platform.OS === 'web') {
        const safeSrc = (await uriToDataUrl(imageUri)) || imageUri;
        const rendered = await renderAnnotationsOnWebCanvas(
          safeSrc,
          targetSize.width,
          targetSize.height,
          annotations
        );
        navigateWithResult(rendered || safeSrc || imageUri);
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

      navigateWithResult(imageUri);
    } catch (error) {
      showAlert('Render failed', error instanceof Error ? error.message : String(error));
      navigateWithResult(imageUri);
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

  const renderSkiaAnnotation = (ann: Annotation, isDraft = false) => {
    if (ann.kind === 'blur') return renderSkiaBlur(ann, isDraft);
    if (ann.kind === 'arrow') return renderSkiaArrow(ann, isDraft);
    if (ann.kind === 'highlighter') return renderSkiaHighlighter(ann, isDraft);
    return null;
  };

  const renderSvgAnnotation = (ann: Annotation, isDraft = false) => {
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
              <SvgRect
                key={idx}
                x={corner.x}
                y={corner.y}
                width={8}
                height={8}
                fill="#FFFFFF"
              />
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
              <SvgCircle cx={p1.x} cy={p1.y} r={5} fill={ann.color} stroke="#FFFFFF" strokeWidth={2} />
              <SvgCircle cx={p2.x} cy={p2.y} r={5} fill={ann.color} stroke="#FFFFFF" strokeWidth={2} />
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
  const allAnnotationsWithDraft = draft ? [...annotations, draft] : annotations;
  const useSkiaCanvas = Boolean(skiaImage && isSkiaAvailable());

  return (
    <View style={styles.page}>
      <StatusBar barStyle="light-content" />

      <SafeAreaView edges={['top']} style={styles.topSafe}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => navigation.navigate('Submission')} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>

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
        </View>

        <View style={styles.subBar}>
          {selectedId ? (
            <TouchableOpacity style={styles.deletePill} onPress={handleDeleteSelected}>
              <Text style={styles.deletePillText}>Delete Selected</Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}

          <TouchableOpacity
            style={[styles.undoBtn, undoStack.length === 0 && styles.disabled]}
            onPress={handleUndo}
            disabled={undoStack.length === 0}
          >
            <UndoIcon size={16} color="#E5E7EB" />
            <Text style={styles.undoText}>Undo</Text>
          </TouchableOpacity>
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
            source={{ uri: imageUri }}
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
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() => navigation.goBack()}
            >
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

      <SafeAreaView edges={['bottom']} style={styles.bottomSafe}>
        <View style={styles.toolbar}>
          <TouchableOpacity style={styles.toolBtn} onPress={() => selectTool('blur')}>
            <BlurBoxToolIcon
              size={22}
              color={mode === 'blur' ? '#3B82F6' : '#D1D5DB'}
            />
            <Text style={[styles.toolLabel, mode === 'blur' && styles.toolLabelActive]}>
              Blur Box
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.toolBtn} onPress={() => selectTool('arrow')}>
            <ArrowToolIcon
              size={22}
              color={mode === 'arrow' ? '#3B82F6' : '#D1D5DB'}
            />
            <Text style={[styles.toolLabel, mode === 'arrow' && styles.toolLabelActive]}>
              Arrow
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolBtn}
            onPress={() => selectTool('highlighter')}
          >
            <HighlighterToolIcon
              size={22}
              color={mode === 'highlighter' ? '#3B82F6' : '#D1D5DB'}
            />
            <Text
              style={[
                styles.toolLabel,
                mode === 'highlighter' && styles.toolLabelActive,
              ]}
            >
              Highlighter
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.toolBtn} onPress={() => selectTool('text')}>
            <TextToolIcon
              size={22}
              color={mode === 'text' ? '#3B82F6' : '#D1D5DB'}
            />
            <Text style={[styles.toolLabel, mode === 'text' && styles.toolLabelActive]}>
              Text
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.toolBtn}
            onPress={() => setColorPickerOpen((open) => !open)}
          >
            <ColorPickerToolIcon size={22} />
            <Text style={[styles.toolLabel, colorPickerOpen && styles.toolLabelActive]}>
              Color Picker
            </Text>
          </TouchableOpacity>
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
            <Text style={styles.modalTitle}>Add Label Text</Text>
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
                <Text style={styles.modalSaveText}>Add</Text>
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
  texts: TextAnnotation[]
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
      for (const t of texts) {
        ctx.font = `700 ${t.fontSize}px sans-serif`;
        ctx.fillStyle = t.color;
        ctx.textBaseline = 'top';
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 4;
        ctx.fillText(t.text, t.x, t.y);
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
  annotations: Annotation[]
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
  subBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  undoText: {
    color: '#E5E7EB',
    fontSize: 13.5,
    fontWeight: '500',
  },
  deletePill: {
    backgroundColor: 'rgba(220, 38, 38, 0.2)',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  deletePillText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.4,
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
    bottom: 14,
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
  bottomSafe: {
    backgroundColor: '#16171A',
    borderTopWidth: 1,
    borderTopColor: '#27272A',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 10,
    paddingHorizontal: 4,
    backgroundColor: '#16171A',
  },
  toolBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  toolLabel: {
    color: '#D1D5DB',
    fontSize: 11,
    fontWeight: '500',
  },
  toolLabelActive: {
    color: '#3B82F6',
    fontWeight: '700',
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
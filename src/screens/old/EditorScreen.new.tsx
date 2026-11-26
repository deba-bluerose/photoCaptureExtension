import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  GestureResponderEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import {
  Canvas,
  Image as SkiaImage,
  Path,
  Rect,
  Group,
  Circle,
  BlurMask,
  useCanvasRef,
  useCanvasSize,
  useImage,
  Skia,
  BlurStyle,
} from 'react-native-skia';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';

import { RootStackParamList } from '../navigation/RootNavigator';
import {
  Annotation,
  ArrowAnnotation,
  BlurAnnotation,
  ImageSize,
  nextId,
} from '../types';
import { APP_CONFIG } from '../config';

type EditorRoute = RouteProp<RootStackParamList, 'Editor'>;

const MIN_BLUR_SIZE = APP_CONFIG.editor.minBlurSize;
const MAX_UNDO_STEPS = APP_CONFIG.editor.maxUndoSteps;

type Grab = {
  id: string;
  kind: 'move' | 'resize' | 'endpoint';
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

const buildArrowPath = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headLen = 24,
  headW = 16
) => {
  const b = Skia.PathBuilder.Make();
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const px = -uy;
  const py = ux;
  const len = Math.min(headLen, dist * 0.5);
  const width = Math.min(headW, len * 0.75);
  b.moveTo(x1, y1);
  b.lineTo(x2 - ux * len, y2 - uy * len);
  b.moveTo(x2 - ux * len - px * (width / 2), y2 - uy * len - py * (width / 2));
  b.lineTo(x2, y2);
  b.lineTo(x2 - ux * len + px * (width / 2), y2 - uy * len + py * (width / 2));
  return b.build();
};

export default function EditorScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const route = useRoute<EditorRoute>();
  const { imageUri } = route.params;

  const canvasRef = useCanvasRef();
  const { size: canvasSize, onLayout: onCanvasLayout } = useCanvasSize();
  const skiaImage = useImage(imageUri);

  const [imageSize, setImageSize] = useState<ImageSize | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [undoStack, setUndoStack] = useState<Annotation[][]>([]);
  const [mode, setMode] = useState<'blur' | 'arrow' | 'select'>('select');
  const [blurSigma, setBlurSigma] = useState<number>(APP_CONFIG.editor.defaultBlurSigma);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [grab, setGrab] = useState<Grab | null>(null);
  const [processing, setProcessing] = useState(false);

  const startPoint = useRef({ x: 0, y: 0 });
  const startImage = useRef({ x: 0, y: 0 });

  const display = useMemo<Display | null>(() => {
    if (!imageSize || !canvasSize || canvasSize.width <= 0 || canvasSize.height <= 0) {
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

  const selectedBlur = useMemo(
    () => (selectedId ? annotations.find((a) => a.id === selectedId) : null),
    [annotations, selectedId]
  );

  const recordHistory = useCallback(() => {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), annotations]);
  }, [annotations]);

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

  const handleBlurSigma = useCallback(
    (sigma: number) => {
      setBlurSigma(sigma);
      if (selectedBlur?.kind === 'blur') {
        recordHistory();
        setAnnotations((prev) =>
          prev.map((a) =>
            a.id === selectedBlur.id ? { ...a, sigma } : a
          )
        );
      }
    },
    [selectedBlur, recordHistory]
  );

  const clampBlurRect = useCallback(
    (ann: BlurAnnotation): BlurAnnotation => {
      const w = Math.min(Math.max(ann.w, MIN_BLUR_SIZE), imageSize!.width);
      const h = Math.min(Math.max(ann.h, MIN_BLUR_SIZE), imageSize!.height);
      const x = Math.max(0, Math.min(ann.x, imageSize!.width - w));
      const y = Math.max(0, Math.min(ann.y, imageSize!.height - h));
      return { ...ann, x, y, w, h };
    },
    [imageSize]
  );

  const hitTest = useCallback(
    (ix: number, iy: number) => {
      if (!display) return null;
      const ptol = 14 / display.scale;
      const etol = 16 / display.scale;
      for (let i = annotations.length - 1; i >= 0; i--) {
        const ann = annotations[i];
        if (ann.kind === 'blur') {
          if (
            ix >= ann.x - ptol &&
            ix <= ann.x + ann.w + ptol &&
            iy >= ann.y - ptol &&
            iy <= ann.y + ann.h + ptol
          ) {
            const cx = ann.x + ann.w;
            const cy = ann.y + ann.h;
            if (Math.abs(ix - cx) <= ptol && Math.abs(iy - cy) <= ptol) {
              return { id: ann.id, kind: 'resize' as const };
            }
            return { id: ann.id, kind: 'move' as const };
          }
        } else {
          if (Math.hypot(ix - ann.x1, iy - ann.y1) <= etol) {
            return { id: ann.id, kind: 'endpoint', end: 'start' } as const;
          }
          if (Math.hypot(ix - ann.x2, iy - ann.y2) <= etol) {
            return { id: ann.id, kind: 'endpoint', end: 'end' } as const;
          }
          if (
            distToSegment(ix, iy, ann.x1, ann.y1, ann.x2, ann.y2) <=
            12 / display.scale
          ) {
            return { id: ann.id, kind: 'move' as const };
          }
        }
      }
      return null;
    },
    [annotations, display]
  );

  const onTouchStart = useCallback(
    (e: GestureResponderEvent) => {
      const { locationX: lx, locationY: ly } = e.nativeEvent;
      if (!display) return;
      startPoint.current = { x: lx, y: ly };
      const pt = toImage(display, lx, ly);
      startImage.current = pt;

      if (mode === 'blur') {
        recordHistory();
        const ann: BlurAnnotation = {
          id: nextId(),
          kind: 'blur',
          x: pt.x,
          y: pt.y,
          w: 80,
          h: 80,
          sigma: blurSigma,
          color: '#000000',
          alpha: 0.85,
        };
        setDraft(ann);
        setSelectedId(ann.id);
        setGrab(null);
      } else if (mode === 'arrow') {
        recordHistory();
        setDraft({
          id: nextId(),
          kind: 'arrow',
          x1: pt.x,
          y1: pt.y,
          x2: pt.x,
          y2: pt.y,
          color: APP_CONFIG.editor.arrowColor,
          width: APP_CONFIG.editor.arrowWidth,
        });
        setSelectedId(null);
        setGrab(null);
      } else {
        const hit = hitTest(pt.x, pt.y);
        if (hit) {
          const ann = annotations.find((a) => a.id === hit.id);
          setSelectedId(hit.id);
          setGrab({
            ...hit,
            origin: pt,
            meta: ann
              ? ann.kind === 'blur'
                ? { x: ann.x, y: ann.y, w: ann.w, h: ann.h }
                : { x1: ann.x1, y1: ann.y1, x2: ann.x2, y2: ann.y2 }
              : {},
          } as Grab);
        } else {
          setSelectedId(null);
          setGrab(null);
        }
      }
    },
    [mode, blurSigma, recordHistory, hitTest, display, annotations]
  );

  const onTouchMove = useCallback(
    (e: GestureResponderEvent) => {
      const { locationX: lx, locationY: ly } = e.nativeEvent;
      if (!display) return;
      const pt = toImage(display, lx, ly);

      if (mode === 'blur' && draft?.kind === 'blur') {
        const x = Math.min(pt.x, startImage.current.x);
        const y = Math.min(pt.y, startImage.current.y);
        setDraft({
          ...draft,
          x,
          y,
          w: Math.max(MIN_BLUR_SIZE, Math.abs(pt.x - startImage.current.x)),
          h: Math.max(MIN_BLUR_SIZE, Math.abs(pt.y - startImage.current.y)),
        });
      } else if (mode === 'arrow' && draft?.kind === 'arrow') {
        setDraft({ ...draft, x2: pt.x, y2: pt.y });
      } else if (grab) {
        const ann = annotations.find((a) => a.id === grab.id);
        if (!ann) return;
        const dx = pt.x - grab.origin.x;
        const dy = pt.y - grab.origin.y;
        const next = { ...ann };
        if (ann.kind === 'blur') {
          const m = grab.meta as {
            x: number;
            y: number;
            w: number;
            h: number;
          };
          const blurAnn = next as BlurAnnotation;
          if (grab.kind === 'move') {
            blurAnn.x = Math.max(0, m.x + dx);
            blurAnn.y = Math.max(0, m.y + dy);
          } else {
            blurAnn.w = Math.max(MIN_BLUR_SIZE, m.w + dx);
            blurAnn.h = Math.max(MIN_BLUR_SIZE, m.h + dy);
          }
          const fitted = clampBlurRect(blurAnn);
          setAnnotations((prev) =>
            prev.map((a) => (a.id === ann.id ? fitted : a))
          );
        } else {
          // Arrow annotation operations
          const arrowAnn = next as ArrowAnnotation;
          if (grab.kind === 'move') {
            arrowAnn.x1 += dx;
            arrowAnn.y1 += dy;
            arrowAnn.x2 += dx;
            arrowAnn.y2 += dy;
          } else if (grab.end === 'start') {
            arrowAnn.x1 = pt.x;
            arrowAnn.y1 = pt.y;
          } else {
            arrowAnn.x2 = pt.x;
            arrowAnn.y2 = pt.y;
          }
          setAnnotations((prev) =>
            prev.map((a) => (a.id === ann.id ? next : a))
          );
        }
        setSelectedId(ann.id);
      }
    },
    [mode, draft, grab, annotations, display, clampBlurRect]
  );

  const onTouchEnd = useCallback(() => {
    if (mode === 'blur' && draft?.kind === 'blur') {
      const fitted = clampBlurRect(draft as BlurAnnotation);
      setAnnotations([...annotations, fitted]);
      setSelectedId(fitted.id);
    } else if (mode === 'arrow' && draft?.kind === 'arrow') {
      const d = Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1);
      if (d > 18) {
        setAnnotations([...annotations, draft]);
        setSelectedId(draft.id);
      }
    }
    setDraft(null);
    setGrab(null);
  }, [mode, draft, annotations, clampBlurRect]);

  const handleAttach = async () => {
    if (!imageSize || !skiaImage) return;
    setProcessing(true);
    try {
      const surface = Skia.Surface.MakeRaster(imageSize.width, imageSize.height);
      if (!surface) {
        throw new Error('Unable to create offscreen render surface');
      }
      const canvas = surface.getCanvas();
      canvas.clear(Skia.Color('#FFFFFF'));
      canvas.drawImage(skiaImage, 0, 0);

      annotations.forEach((ann) => {
        if (ann.kind === 'blur') {
          const paint = Skia.Paint();
          paint.setColor(Skia.Color('#000000'));
          paint.setAlphaf(ann.alpha ?? 0.85);
          paint.setMaskFilter(
            Skia.MaskFilter.MakeBlur(BlurStyle.Normal, ann.sigma, true)
          );
          paint.setAntiAlias(true);
          canvas.drawRect(
            { x: ann.x, y: ann.y, width: ann.w, height: ann.h },
            paint
          );
        } else {
          const linePaint = Skia.Paint();
          linePaint.setColor(Skia.Color(ann.color));
          linePaint.setStyle('stroke' as any);
          linePaint.setStrokeWidth(ann.width);
          linePaint.setAntiAlias(true);
          canvas.drawLine(ann.x1, ann.y1, ann.x2, ann.y2, linePaint);
          const head = buildArrowPath(ann.x1, ann.y1, ann.x2, ann.y2);
          const headPaint = Skia.Paint();
          headPaint.setColor(Skia.Color(ann.color));
          headPaint.setStyle('fill' as any);
          headPaint.setAntiAlias(true);
          canvas.drawPath(head, headPaint);
        }
      });

      const snapshot = surface.makeImageSnapshot();
      const base64 = await snapshot.encodeToBase64();
      const fileName = `edited_${Date.now()}.png`;
      const fileUri = `${FileSystem.cacheDir}${fileName}`;
      await FileSystem.writeAsStringAsync(fileUri, base64, {
        encoding: 'base64',
      });
      navigation.navigate('Preview', { editedUri: fileUri });
    } catch (error) {
      Alert.alert(
        'Render failed',
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      setProcessing(false);
    }
  };

  const isBlur = (ann: Annotation): ann is BlurAnnotation => ann.kind === 'blur';

const renderBlur = (ann: BlurAnnotation) => {
    const d = display!;
    const { x: vx, y: vy } = toView(d, ann.x, ann.y);
    const vw = ann.w * d.scale;
    const vh = ann.h * d.scale;
    const selected = selectedId === ann.id;
    return (
      <Group key={ann.id}>
        <Rect
          x={vx}
          y={vy}
          width={vw}
          height={vh}
          color="#000000"
          opacity={ann.alpha}
        >
          <BlurMask blur={ann.sigma} style="normal" />
        </Rect>
        {selected && (
          <>
            <Rect
              x={vx}
              y={vy}
              width={vw}
              height={vh}
              style="stroke"
              strokeWidth={2.5}
              color="#0F62FE"
            />
            <Rect
              x={vx + vw - 7}
              y={vy + vh - 7}
              width={14}
              height={14}
              color="#0F62FE"
            />
          </>
        )}
      </Group>
    );
  };

  const renderArrow = (ann: ArrowAnnotation) => {
    const d = display!;
    const p1 = toView(d, ann.x1, ann.y1);
    const p2 = toView(d, ann.x2, ann.y2);
    const selected = selectedId === ann.id;
    return (
      <Group key={ann.id}>
        <Path
          path={buildArrowPath(p1.x, p1.y, p2.x, p2.y)}
          style="stroke"
          strokeWidth={Math.max(2, ann.width * d.scale)}
          color={ann.color}
        />
        {selected && (
          <>
            <Circle cx={p1.x} cy={p1.y} r={7} color={ann.color} />
            <Circle cx={p2.x} cy={p2.y} r={7} color={ann.color} />
          </>
        )}
      </Group>
    );
  };

  const renderAnnotation = (ann: Annotation) =>
    isBlur(ann) ? renderBlur(ann) : renderArrow(ann);

  const renderDraft = (ann: Annotation) => {
    const d = display!;
    if (isBlur(ann)) {
      const { x: vx, y: vy } = toView(d, ann.x, ann.y);
      return (
        <Rect
          x={vx}
          y={vy}
          width={ann.w * d.scale}
          height={ann.h * d.scale}
          color="#000000"
          opacity={0.45}
        >
          <BlurMask blur={ann.sigma} style="normal" />
        </Rect>
      );
    }
    const p1 = toView(d, ann.x1, ann.y1);
    const p2 = toView(d, ann.x2, ann.y2);
    return (
      <Path
        path={buildArrowPath(p1.x, p1.y, p2.x, p2.y)}
        style="stroke"
        strokeWidth={Math.max(2, ann.width * d.scale)}
        color={ann.color}
        opacity={0.6}
      />
    );
  };

  const MODES = [
    { id: 'select' as const, label: 'Select' },
    { id: 'blur' as const, label: 'Blur' },
    { id: 'arrow' as const, label: 'Arrow' },
  ] as const;
  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.topBar}>
        <Text style={styles.sectionTitle}>Edit photograph</Text>
        <View style={styles.modeRow}>
          {MODES.map((m) => (
            <TouchableOpacity
              key={m.id}
              style={[styles.modePill, mode === m.id && styles.modePillActive]}
              onPress={() => {
                setMode(m.id);
                setGrab(null);
                setDraft(null);
              }}
            >
              <Text style={[styles.modeText, mode === m.id && styles.modeTextActive]}>
                {m.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.iconButton, undoStack.length === 0 && styles.disabled]}
            onPress={handleUndo}
            disabled={undoStack.length === 0}
          >
            <Text style={styles.iconText}>â†© Undo</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconButton, !selectedId && styles.disabled]}
            onPress={handleDeleteSelected}
            disabled={!selectedId}
          >
            <Text style={styles.iconText}>ðŸ—‘ Delete</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Canvas
        ref={canvasRef}
        style={styles.canvas}
        colorSpace="srgb"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onLayout={onCanvasLayout}
      >
        {skiaImage && display && (
          <SkiaImage
            image={skiaImage}
            x={display.ox}
            y={display.oy}
            width={display.dw}
            height={display.dh}
            fit="cover"
          />
        )}
        {annotations.map(renderAnnotation)}
        {draft && renderDraft(draft)}
        {!skiaImage && <ActivityIndicator style={styles.loading} />}
      </Canvas>

      <View style={styles.bottomPanel}>
        {mode === 'blur' && (
          <>
            <Text style={styles.panelTitle}>Blur strength</Text>
            <View style={styles.chipRow}>
              {[8, 16, 26].map((s) => (
                <TouchableOpacity
                  key={s}
                  style={[styles.chip, blurSigma === s && styles.chipActive]}
                  onPress={() => handleBlurSigma(s)}
                >
                  <Text style={[styles.chipText, blurSigma === s && styles.chipTextActive]}>
                    {s}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {selectedBlur && (
              <Text style={styles.hintText}>
                Selected blur. Drag to move; drag bottom-right corner to resize.
              </Text>
            )}
          </>
        )}
        {mode === 'arrow' && (
          <Text style={styles.hintText}>
            Drag to draw an arrow. Tap an arrow to move it; drag its ends to adjust.
          </Text>
        )}
        {mode === 'select' && (
          <Text style={styles.hintText}>
            Tap a blur area or arrow to select it, then drag to move or resize.
          </Text>
        )}
      </View>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[styles.primaryButton, processing && styles.disabled]}
          onPress={handleAttach}
          disabled={processing}
        >
          <Text style={styles.primaryText}>
            {processing ? 'Renderingâ€¦' : 'ðŸ“Ž Attach to Pega'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryButton} onPress={() => navigation.goBack()}>
          <Text style={styles.secondaryText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F3F4F6' },
  topBar: {
    flexDirection: 'row',
    padding: 12,
    gap: 10,
    alignItems: 'center',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#111827' },
  modeRow: { flexDirection: 'row', gap: 6, flex: 1 },
  modePill: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: 'center',
  },
  modePillActive: { borderColor: '#0F62FE', backgroundColor: '#EFF6FF' },
  modeText: { fontSize: 12, color: '#4B5563', fontWeight: '600' },
  modeTextActive: { color: '#0F62FE' },
  actionRow: { flexDirection: 'row', gap: 8 },
  iconButton: {
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
  },
  disabled: { opacity: 0.5 },
  iconText: { fontSize: 13, fontWeight: '600', color: '#111827' },
  canvas: { flex: 1, backgroundColor: '#FFFFFF' },
  loading: { position: 'absolute', inset: 0 },
  bottomPanel: {
    padding: 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    gap: 8,
  },
  panelTitle: { fontSize: 13, fontWeight: '700', color: '#111827' },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  chipActive: { borderColor: '#0F62FE', backgroundColor: '#EFF6FF' },
  chipText: { fontSize: 13, color: '#4B5563' },
  chipTextActive: { color: '#0F62FE' },
  hintText: { fontSize: 12.5, color: '#6B7280' },
  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    padding: 14,
    backgroundColor: '#F3F4F6',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  primaryButton: {
    backgroundColor: '#0F62FE',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignItems: 'center',
    flex: 1,
    maxWidth: 260,
  },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  secondaryButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  secondaryText: { color: '#4B5563', fontWeight: '600', fontSize: 15 },
});


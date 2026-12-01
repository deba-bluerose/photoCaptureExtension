import React from 'react';
import Svg, {
  Circle,
  Line,
  Path,
  Polygon,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

interface IconProps {
  size?: number;
  color?: string;
}

export function CameraFilledIcon({ size = 32, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9.5 4L7.8 6H5C3.9 6 3 6.9 3 8V18C3 19.1 3.9 20 5 20H19C20.1 20 21 19.1 21 18V8C21 6.9 20.1 6 19 6H16.2L14.5 4H9.5Z"
        fill={color}
      />
      <Circle cx="12" cy="13" r="3.4" fill="#2576D1" />
      <Circle cx="12" cy="13" r="2.1" fill={color} />
    </Svg>
  );
}

export function CameraOutlineIcon({ size = 30, color = '#1F2937' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9.2 5L7.6 7H5C3.9 7 3 7.9 3 9V18C3 19.1 3.9 20 5 20H19C20.1 20 21 19.1 21 18V9C21 7.9 20.1 7 19 7H16.4L14.8 5H9.2Z"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <Circle cx="12" cy="13.5" r="3.2" stroke={color} strokeWidth="1.8" />
    </Svg>
  );
}

export function GalleryOutlineIcon({ size = 30, color = '#1F2937' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="3"
        y="4"
        width="18"
        height="16"
        rx="2.5"
        stroke={color}
        strokeWidth="1.8"
      />
      <Circle cx="8.5" cy="9.5" r="1.6" stroke={color} strokeWidth="1.6" />
      <Path
        d="M4 17.5L9.2 12.5L13 16L16 13.2L20 17.5"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function HomeTabIcon({ size = 22, color = '#1D63DC', filled = false }: IconProps & { filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 10.5L12 4L20 10.5V19.5C20 20.05 19.55 20.5 19 20.5H14.5V14.5H9.5V20.5H5C4.45 20.5 4 20.05 4 19.5V10.5Z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function HistoryTabIcon({ size = 22, color = '#6B7280' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3.5 12A8.5 8.5 0 1 0 6 6.1L3.8 8.2"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3.5 4.5V8.5H7.5"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M12 7.5V12.2L15.2 14"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ProfileTabIcon({ size = 22, color = '#6B7280', filled = false }: IconProps & { filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="12"
        cy="8"
        r="3.5"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth="1.8"
      />
      <Path
        d="M5 19.5C5.8 16.2 8.6 14.5 12 14.5C15.4 14.5 18.2 16.2 19 19.5"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function BackChevronIcon({ size = 22, color = '#111827' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5L8 12L15 19"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function SearchIcon({ size = 18, color = '#9CA3AF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="11" cy="11" r="6.5" stroke={color} strokeWidth="2" />
      <Line
        x1="16"
        y1="16"
        x2="20.5"
        y2="20.5"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function UndoIcon({ size = 18, color = '#E5E7EB' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 14L4 9L9 4"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M4 9H14.5C17.5 9 20 11.2 20 14C20 16.8 17.5 19 14.5 19H11"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function RedoIcon({ size = 18, color = '#E5E7EB' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 14L20 9L15 4"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M20 9H9.5C6.5 9 4 11.2 4 14C4 16.8 6.5 19 9.5 19H13"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// function RedoActionIcon({ color = '#111827', size = 20 }: { color?: string; size?: number }) {
//   return (
//     <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
//       <SvgPath
//         d="M21 7v6h-6M20.49 13A9 9 0 1 0 21 15"
//         stroke={color}
//         strokeWidth={2}
//         strokeLinecap="round"
//         strokeLinejoin="round"
//       />
//     </Svg>
//   );
// }

export function BlurBoxToolIcon({ size = 22, color = '#D1D5DB' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="4"
        y="4"
        width="16"
        height="16"
        rx="2"
        stroke={color}
        strokeWidth="1.9"
        strokeDasharray="3.5 2.5"
      />
      <Rect x="2.5" y="2.5" width="3.5" height="3.5" fill={color} rx="0.5" />
      <Rect x="18" y="2.5" width="3.5" height="3.5" fill={color} rx="0.5" />
      <Rect x="2.5" y="18" width="3.5" height="3.5" fill={color} rx="0.5" />
      <Rect x="18" y="18" width="3.5" height="3.5" fill={color} rx="0.5" />
    </Svg>
  );
}

export function ArrowToolIcon({ size = 22, color = '#D1D5DB' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line
        x1="5"
        y1="19"
        x2="18.5"
        y2="5.5"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <Path
        d="M11 5H19V13"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function HighlighterToolIcon({ size = 22, color = '#D1D5DB' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15.5 4.5L19.5 8.5L9.5 18.5H5.5V14.5L15.5 4.5Z"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <Polygon points="5.5,14.5 9.5,18.5 4.2,20.5" fill="#FACC15" />
      <Line
        x1="4"
        y1="21"
        x2="19"
        y2="21"
        stroke="#FACC15"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function TextToolIcon({ size = 22, color = '#D1D5DB' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <SvgText
        x="12"
        y="18.5"
        textAnchor="middle"
        fontSize="19"
        fontWeight="700"
        fill={color}
      >
        T
      </SvgText>
    </Svg>
  );
}

export function ColorPickerToolIcon({ size = 22 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="8.5" r="4.8" fill="#38BDF8" opacity={0.9} />
      <Circle cx="8.5" cy="14.5" r="4.8" fill="#F472B6" opacity={0.9} />
      <Circle cx="15.5" cy="14.5" r="4.8" fill="#FACC15" opacity={0.9} />
    </Svg>
  );
}

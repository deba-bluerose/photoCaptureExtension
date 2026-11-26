/**
 * Minimal ambient type shim for `react-native`.
 *
 * This registry's @types/react-native package is an empty stub, and React
 * Native 0.88 does not ship its own types. The shim types only the surface
 * used by this project; every exported value is intentionally `any` so the
 * app compiles while keeping the real, typed Expo / navigation / skia
 * packages fully type-checked.
 */

import * as React from 'react';

export interface ViewStyle {
  [key: string]: any;
}
export interface TextStyle {
  [key: string]: any;
}
export interface ImageStyle {
  [key: string]: any;
}
export type StyleProp<T> = T | ReadonlyArray<T> | undefined;
export type ColorValue = string;
export interface ImageSourcePropLike {
  uri?: string;
  [key: string]: any;
}
export interface GestureResponderEvent {
  nativeEvent: any;
  [key: string]: any;
}
export interface LayoutChangeEvent {
  nativeEvent: {
    layout: { width: number; height: number; x: number; y: number };
  };
  [key: string]: any;
}
export interface Insets {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export const Platform: {
  OS: 'ios' | 'android' | 'web';
  select: <T>(spec: {
    ios?: T;
    android?: T;
    web?: T;
    default?: T;
  }) => T;
};
export const PixelRatio: { get: () => number };
export const Dimensions: {
  get: (dim: 'window' | 'screen') => {
    width: number;
    height: number;
    scale: number;
    fontScale: number;
  };
};

export const StyleSheet: {
  create: <T extends object>(styles: T) => T;
  flatten: (style: any) => any;
  hairlineWidth: number;
  absoluteFill: ViewStyle;
  absoluteFillObject: ViewStyle;
};

export const View: React.ComponentType<any>;
export const Text: React.ComponentType<any>;
export const TextInput: React.ComponentType<any>;
export const TouchableOpacity: React.ComponentType<any>;
export const ScrollView: React.ComponentType<any>;
export const FlatList: React.ComponentType<any>;
export const Image: React.ComponentType<any>;
export const ImageBackground: React.ComponentType<any>;
export const ActivityIndicator: React.ComponentType<any>;
export const Button: React.ComponentType<any>;
export const KeyboardAvoidingView: React.ComponentType<any>;
export const SafeAreaView: React.ComponentType<any>;
export const StatusBar: any;

declare module 'react-native' {
  export {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    ScrollView,
    FlatList,
    Image,
    ImageBackground,
    ActivityIndicator,
    Button,
    KeyboardAvoidingView,
    SafeAreaView,
    StatusBar,
    StyleSheet,
    Dimensions,
    Platform,
    PixelRatio,
    GestureResponderEvent,
    LayoutChangeEvent,
    Insets,
    ImageSourcePropLike as ImageSourceProp,
    ColorValue,
    StyleProp,
    ViewStyle,
    TextStyle,
    ImageStyle,
  };
  export const View: typeof View;
  export const Text: typeof Text;
}
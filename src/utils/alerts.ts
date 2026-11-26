import { Alert, Platform } from 'react-native';

export function showAlert(title: string, message?: string): void {
  const g = globalThis as unknown as { alert?: (msg: string) => void };
  if (Platform.OS === 'web' && typeof g.alert === 'function') {
    g.alert(message ? `${title}: ${message}` : title);
    return;
  }
  Alert.alert(title, message);
}

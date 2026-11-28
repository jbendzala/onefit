import { Alert, Platform } from "react-native";

/** Alert.alert is a no-op on web, so fall back to window.alert there. Always logs. */
export function notify(title: string, message: string) {
  console.warn(`${title}: ${message}`);
  if (Platform.OS === "web") window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

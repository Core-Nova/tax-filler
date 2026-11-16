/** Test stand-in: no device insets under Node, so the safe-area view is a plain view. */
import { View } from 'react-native';

export const SafeAreaView = View;
export const SafeAreaProvider = View;
export const useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });

import { useNavigation } from 'expo-router';
import { useEffect } from 'react';

/**
 * Takes a one-time return query off the address (`?payment=`, `?deletion=`, `?google=`, `?emailChange=`): `onValue` is
 * called once with the value, then the query is cleared. Cleared through the screen's own navigation object: the
 * router's `setParams` goes to the focused route, which in the desktop frame is not this screen, so the query stayed (V31).
 */
export function useClearQuery(
  name: string,
  value: string | string[] | undefined,
  onValue: (value: string | string[]) => void,
): void {
  const navigation = useNavigation();
  useEffect(() => {
    if (value === undefined) return;
    onValue(value);
    navigation.setParams({ [name]: undefined } as never);
  }, [name, value, onValue, navigation]);
}

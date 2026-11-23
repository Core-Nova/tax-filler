import NetInfo from '@react-native-community/netinfo';

/** Calls `onOnline` each time the device gets its connection back (native: NetInfo). Returns the unsubscribe. */
export function subscribeOnline(onOnline: () => void): () => void {
  let wasOnline: boolean | undefined;
  return NetInfo.addEventListener((s) => {
    const online = s.isConnected === true && s.isInternetReachable !== false;
    if (online && wasOnline === false) onOnline();
    wasOnline = online;
  });
}

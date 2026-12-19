/** Test stand-in for @react-native-community/netinfo (native code): a listener the test can call. */
export interface NetState {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}

export const netInfoListeners = new Set<(state: NetState) => void>();

export default {
  addEventListener(listener: (state: NetState) => void): () => void {
    netInfoListeners.add(listener);
    return () => {
      netInfoListeners.delete(listener);
    };
  },
};

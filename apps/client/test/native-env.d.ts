/// <reference types="vite/client" />

/** react-native-web ships no types: the native project's `react-native` stand-in re-exports it with React Native's types. */
declare module 'react-native-web' {
  export * from 'react-native';
}

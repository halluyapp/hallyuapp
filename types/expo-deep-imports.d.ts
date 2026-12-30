declare module 'expo-font/build/ExpoFontLoader' {
  const ExpoFontLoader: {
    loadAsync?: (fontFamilyName: string, resource: { uri: string; display?: string }) => Promise<void>;
    [key: string]: unknown;
  };
  export default ExpoFontLoader;
}

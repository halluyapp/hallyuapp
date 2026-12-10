export interface FontFaceSetLike {
  load?: (font: string) => Promise<unknown>;
}

export interface WebFontLoaderLike {
  loadAsync?: (fontFamilyName: string, resource: { uri: string; display?: string }) => Promise<void>;
  __hallyuFontGuardInstalled?: boolean;
}

export function isFontTimeoutError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /\b\d+ms timeout exceeded\b/i.test(message) || /font.*timeout/i.test(message);
}

/**
 * Wraps `ExpoFontLoader.loadAsync` on web so slow or icon-font `FontFaceObserver` timeouts
 * (`Error: 6000ms timeout exceeded`) do not throw unhandled Promise rejections or freeze
 * `@expo/vector-icons` components before their CSS `@font-face` finishes downloading.
 */
export function guardWebFontLoader(
  loader: WebFontLoaderLike | null | undefined,
  docFonts?: FontFaceSetLike | null,
): boolean {
  if (!loader || typeof loader.loadAsync !== 'function') return false;
  if (loader.__hallyuFontGuardInstalled) return false;

  const originalLoadAsync = loader.loadAsync;
  loader.__hallyuFontGuardInstalled = true;

  loader.loadAsync = (fontFamilyName: string, resource: { uri: string; display?: string }) => {
    let pending: Promise<void>;
    try {
      pending = Promise.resolve(originalLoadAsync.call(loader, fontFamilyName, resource));
    } catch (syncErr) {
      if (isFontTimeoutError(syncErr)) {
        return Promise.resolve();
      }
      return Promise.reject(syncErr);
    }

    return pending.catch((err: unknown) => {
      if (!isFontTimeoutError(err)) {
        throw err;
      }
      // The @font-face rule is already appended to #expo-generated-fonts; ask the browser
      // CSS Font Loading API to continue fetching quietly without rejecting UI callers.
      try {
        if (docFonts && typeof docFonts.load === 'function') {
          void docFonts.load(`16px "${fontFamilyName}"`).catch(() => {});
        }
      } catch {
        // Ignore browser FontFaceSet quirks.
      }
    });
  };

  return true;
}

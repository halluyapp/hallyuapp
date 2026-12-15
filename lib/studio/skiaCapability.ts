/**
 * Web Skia / Canvas capability check.
 * Web keeps Canvas2D/WebCodecs decoupled from native Skia JSI bindings so `expo export -p web`
 * never pulls node-only CanvasKit fs/path imports.
 */

export interface SkiaCapability {
  available: boolean;
  backend: 'skia-native' | 'canvas2d-web' | 'none';
  reason?: string;
}

export function getSkiaCapability(): SkiaCapability {
  return {
    available: false,
    backend: 'canvas2d-web',
    reason: 'Web uses unified Canvas2D composition stage (native Skia shaders run on iOS/Android Dev Client).',
  };
}

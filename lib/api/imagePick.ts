import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export interface PickedImageAttachment {
  uri: string;
  mimeType: string;
  base64Data: string;
  fileName?: string;
}

const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB limit before base64 expansion

function bytesToBase64(bytes: Uint8Array): string {
  const btoaImpl = (globalThis as { btoa?: (s: string) => string }).btoa;
  if (!btoaImpl) throw new Error('Image encoding is not supported in this runtime.');
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoaImpl(binary);
}

function inferMimeType(uri: string, explicit?: string | null): string {
  if (explicit && ALLOWED_MIME.has(explicit.toLowerCase())) {
    return explicit.toLowerCase() === 'image/jpg' ? 'image/jpeg' : explicit.toLowerCase();
  }
  const clean = uri.split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

export async function pickImageAttachment(): Promise<PickedImageAttachment | null> {
  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Photo library permission is needed to attach an image.');
    }
  }

  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing: false,
    quality: 0.75,
    base64: true,
  });

  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  if (!asset.uri) return null;

  let base64Data = asset.base64 ?? '';
  let mimeType = inferMimeType(asset.uri, asset.mimeType);

  if (!base64Data && asset.uri.startsWith('data:')) {
    const match = asset.uri.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      mimeType = inferMimeType(asset.uri, match[1]);
      base64Data = match[2];
    }
  }

  if (!base64Data) {
    const fetched = await fetch(asset.uri);
    const buf = await fetched.arrayBuffer();
    if (buf.byteLength > MAX_IMAGE_BYTES) {
      throw new Error('Image is too large (max 4 MB).');
    }
    base64Data = bytesToBase64(new Uint8Array(buf));
  } else {
    const approxBytes = Math.floor((base64Data.length * 3) / 4);
    if (approxBytes > MAX_IMAGE_BYTES) {
      throw new Error('Image is too large (max 4 MB).');
    }
  }

  if (!ALLOWED_MIME.has(mimeType)) {
    throw new Error('Unsupported image format. Please choose PNG, JPEG, WEBP, or GIF.');
  }

  return {
    uri: asset.uri,
    mimeType,
    base64Data,
    fileName: asset.fileName ?? undefined,
  };
}

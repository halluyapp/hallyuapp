/**
 * Minimal re-export of `@expo/vector-icons` containing only `Ionicons`.
 *
 * Hallyu uses `Ionicons` exclusively across every screen and component. Re-exporting only
 * `Ionicons` lets Metro skip bundling 15 unused icon font packs (~3.4 MB of `.ttf` assets) from
 * both the Android APK (keeping it well under the 49 MiB limit) and the web `dist/` output.
 */
export { default as Ionicons } from '@expo/vector-icons/Ionicons';

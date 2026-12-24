export const FIRST_POST_BANNER_KEY_PREFIX = 'hallyu.firstPostBannerDismissed.';

export function firstPostBannerDismissKey(userId: string): string {
  return `${FIRST_POST_BANNER_KEY_PREFIX}${userId}`;
}

export interface FirstPostBannerInput {
  signedIn: boolean;
  hydrated: boolean;
  userId?: string | null;
  postCount?: number | null;
  hasLocalPost: boolean;
  dismissed: boolean;
}

/**
 * Pure visibility predicate for the Home feed "Make your first post?" prompt.
 * Only shown to signed-in members who have not published any post yet and have not dismissed it.
 */
export function shouldShowFirstPostBanner(input: FirstPostBannerInput): boolean {
  if (!input.signedIn || !input.hydrated || !input.userId) return false;
  if (input.dismissed) return false;
  if (input.hasLocalPost) return false;
  return (input.postCount ?? 0) === 0;
}

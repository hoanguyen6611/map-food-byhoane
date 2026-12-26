'use client';

import { useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useSessionContext } from './SessionProvider';

const RETRY_MS = 1500;
const MAX_ATTEMPTS = 3;

/**
 * Rendered when the server built the page with an expired access token.
 * SessionProvider's own background calls (/api/session on load, the unread
 * count on navigation) rotate that token; re-render the page once they have,
 * so viewer-specific state (the "Hữu ích" votes) is correct. A successful
 * re-render unmounts this component, which stops the retries.
 */
export function RefreshWhenSessionReady() {
  const router = useRouter();
  const { session } = useSessionContext();
  const isReady = Boolean(session);

  useEffect(() => {
    if (!isReady) return;
    let attempts = 1;
    router.refresh();
    const timer = window.setInterval(() => {
      if (attempts >= MAX_ATTEMPTS) {
        window.clearInterval(timer);
        return;
      }
      attempts += 1;
      router.refresh();
    }, RETRY_MS);
    return () => window.clearInterval(timer);
  }, [isReady, router]);

  return null;
}

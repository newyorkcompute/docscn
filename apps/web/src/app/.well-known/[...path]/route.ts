import { getAuth } from '../../../lib/auth';
import { getClientIp } from '../../../lib/rate-limit';

/**
 * OAuth clients look for their metadata here, outside Better Auth's own path.
 * It answers 404 for anything else. Without the address, Better Auth would count
 * all callers together, and one could use up the limit for everyone.
 */
export function GET(request: Request) {
  return getAuth().handler(
    new Request(request.url, {
      headers: { 'x-forwarded-for': getClientIp(request) },
    }),
  );
}

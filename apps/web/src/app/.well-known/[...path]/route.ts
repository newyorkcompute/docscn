import { getAuth } from '../../../lib/auth';

/**
 * OAuth clients look for their metadata here, outside Better Auth's own path.
 * It answers 404 for anything else.
 */
export function GET(request: Request) {
  return getAuth().handler(new Request(request.url));
}

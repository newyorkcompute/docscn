import { headers } from 'next/headers';
import { getAuth, type AuthSession } from './auth';

export async function getRequestSession(
  request: Request,
): Promise<AuthSession | null> {
  return getAuth().api.getSession({ headers: request.headers });
}

export async function getServerSession(): Promise<AuthSession | null> {
  return getAuth().api.getSession({ headers: await headers() });
}

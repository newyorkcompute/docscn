import { RevisionHtmlUnavailableError } from '@docscn/db';

/** Turns a storage failure into a 503 response, so it never looks like a blank page. */
export async function loadHtmlOrReject<T>(
  loading: Promise<T>,
): Promise<T | Response> {
  try {
    return await loading;
  } catch (error) {
    if (error instanceof RevisionHtmlUnavailableError) {
      return Response.json({ error: error.message }, { status: 503 });
    }

    throw error;
  }
}

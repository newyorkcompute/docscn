import {
  artifactFrameCsp,
  artifactFrameDocument,
} from '../../lib/artifact-frame-document';

export function GET() {
  return new Response(artifactFrameDocument, {
    headers: {
      'cache-control': 'public, max-age=300',
      'content-security-policy': artifactFrameCsp,
      'content-type': 'text/html; charset=utf-8',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
    },
  });
}

import { NextResponse } from 'next/server';
import { openApiSpec } from '@docscn/sdk';
import { getRequestOrigin } from '../../lib/request-origin';

type OpenApiDocument = {
  servers?: Array<{ url: string; description?: string }>;
  [key: string]: unknown;
};

export async function GET() {
  const origin = await getRequestOrigin();
  const baseSpec = openApiSpec as OpenApiDocument;
  const spec = {
    ...baseSpec,
    servers: [
      { url: origin, description: 'Current host' },
      ...(baseSpec.servers ?? []),
    ],
  };

  return NextResponse.json(spec, {
    headers: {
      // Contains the address from the request's headers, so a shared cache must
      // not serve one visitor's copy to another.
      'cache-control': 'private, max-age=3600',
    },
  });
}

/** Lets a new Vercel project work before anyone configures its URL. */
function getVercelOrigin() {
  const host =
    process.env['VERCEL_ENV'] === 'production'
      ? process.env['VERCEL_PROJECT_PRODUCTION_URL']
      : process.env['VERCEL_BRANCH_URL'] || process.env['VERCEL_URL'];

  return host ? `https://${host}` : undefined;
}

export function getAppOrigin() {
  return (
    process.env['BETTER_AUTH_URL'] ||
    process.env['NEXT_PUBLIC_APP_URL'] ||
    getVercelOrigin() ||
    'http://localhost:3000'
  );
}

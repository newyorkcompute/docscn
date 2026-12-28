/**
 * Better Auth sends people here with a signed OAuth request in the address when
 * an app wants to connect. Returns that request to keep it in links, because
 * without it they would end up on the dashboard instead of back in the app.
 */
export function getAppRequest(
  query: Record<string, string | string[] | undefined>,
) {
  if (!query.sig || !query.client_id) {
    return undefined;
  }

  return new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) =>
      [value ?? []].flat().map((item) => [name, item]),
    ),
  ).toString();
}

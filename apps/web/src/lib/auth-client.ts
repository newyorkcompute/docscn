'use client';

import { oauthProviderClient } from '@better-auth/oauth-provider/client';
import { createAuthClient } from 'better-auth/react';

export const authClient = createAuthClient({
  // Lets a sign-in that an app started continue to that app.
  plugins: [oauthProviderClient()],
});

import { defineCloudflareConfig } from '@opennextjs/cloudflare';

export default {
  ...defineCloudflareConfig(),
  buildCommand: 'npx nx build web',
  packageJsonPath: '../../package.json',
};

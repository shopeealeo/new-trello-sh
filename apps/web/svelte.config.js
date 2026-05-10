import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter(),
    alias: {
      '@new-trello/shared': '../../packages/shared/src/index.ts',
      '@new-trello/shared/*': '../../packages/shared/src/*',
    },
  },
};

export default config;

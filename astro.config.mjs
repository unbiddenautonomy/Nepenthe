import { defineConfig } from 'astro/config';
export default defineConfig({
  trailingSlash: 'ignore',
  build: { format: 'file', inlineStylesheets: 'never' },
  devToolbar: { enabled: false },
});

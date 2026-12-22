import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://mrnednick.github.io',
  base: '/after-midnight/',
  devToolbar: { enabled: false },
  vite: { build: { chunkSizeWarningLimit: 700 } },
})

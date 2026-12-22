import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'


// First paint must not wait on any external file. Vite injects a render-blocking
// stylesheet link into the built index.html, and a render-blocking stylesheet
// holds back the very first paint until it arrives, which on a slow phone
// connection is seconds of blank screen. Turn it into a high-priority preload
// that applies itself once loaded, with a noscript fallback.
function nonBlockingCss() {
  return {
    name: 'briefready-non-blocking-css',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      return html.replace(
        /<link rel="stylesheet"[^>]*href="([^"]+\.css)"[^>]*>/g,
        (m, href) =>
          '<link rel="preload" as="style" href="' + href + '" onload="this.rel=\'stylesheet\'" />' +
          '<noscript><link rel="stylesheet" href="' + href + '" /></noscript>'
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), nonBlockingCss()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
  },
})

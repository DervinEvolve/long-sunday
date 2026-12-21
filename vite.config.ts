import { defineConfig, loadEnv, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The picture beside a shared link has to be named by its full address, which only the host knows.
// Set LONG_SUNDAY_URL to where the page will live and the tags go in. Without it nothing is added.
function shareTags(at: string | undefined): Plugin {
  return {
    name: 'share-tags',
    transformIndexHtml(html) {
      if (!at) return;
      const home = new URL(at.endsWith('/') ? at : `${at}/`).href;
      const card = new URL('card.png', home).href;
      const meta = (attrs: Record<string, string>) => ({ tag: 'meta', attrs, injectTo: 'head' as const });
      const tags = [
        { tag: 'link', attrs: { rel: 'canonical', href: home }, injectTo: 'head' as const },
        meta({ property: 'og:url', content: home }),
        meta({ property: 'og:image', content: card }),
        meta({ property: 'og:image:width', content: '1200' }),
        meta({ property: 'og:image:height', content: '630' }),
        meta({ property: 'og:image:alt', content: 'A drawn city on a floating island, with a teenager in an orange jacket under an arch lettered Long Sunday.' }),
        meta({ name: 'twitter:image', content: card }),
      ];
      // With a picture the large card is the right one.
      return { html: html.replace('content="summary"', 'content="summary_large_image"'), tags };
    },
  };
}

// Relative base so the build works from any static host path (GitHub Pages project sites included).
// `--mode single` inlines everything into one HTML file for previews.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [shareTags(loadEnv(mode, '.', 'LONG_SUNDAY_URL').LONG_SUNDAY_URL?.trim())],
  build: {
    target: 'es2022',
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    assetsInlineLimit: mode === 'single' ? 100_000_000 : 4096,
    chunkSizeWarningLimit: 1500,
  },
}));

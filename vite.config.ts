import { defineConfig, type Plugin } from 'vite';
import { APP_STORE_ID, pageDescription, pageTitle, type Route, ROUTES, SITE } from './src/site.ts';

// `npm run build -- --mode preview` makes a copy that works from any folder, as one page.
const isPreview = (mode: string): boolean => mode === 'preview';

// What the published pages may use: their own files, and nothing else. No scripts written into the
// page, nothing from other websites, no sending anything anywhere, and no turning text into HTML.
// GitHub Pages can't send this as a header, so it goes in the page. The dev server needs more freedom
// than this, so use `npm run build && npm run preview` to see the site with the policy on.
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
].join('; ');

const safe = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

const addressOf = (route: Route): string => (route === 'home' ? SITE : `${SITE}${route}/`);

/** What tells one page from another before any code has run. */
function head(route: Route): string {
  const title = safe(pageTitle(route)), description = safe(pageDescription(route)), address = addressOf(route);
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    route === 'you' ? '<meta name="robots" content="noindex" />' : '',
    `<link rel="canonical" href="${address}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Vocabrawl" />',
    `<meta property="og:url" content="${address}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${SITE}og.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    // Safari on an iPhone offers to open the app.
    APP_STORE_ID && `<meta name="apple-itunes-app" content="app-id=${APP_STORE_ID}" />`,
  ].filter(Boolean).join('\n    ');
}

/** What the page is about, for readers and search engines that don't run the games. */
const about = (route: Route): string => `<p>${safe(pageDescription(route))}</p>`;

/** The preview is one page, and says what it is to Claude instead of to search engines. */
const PREVIEW_HEAD = `<title>Vocabrawl</title>
    <meta name="claude:search" content="Vocabrawl, a website of seven quick word games: Crack (find a five-letter word in six guesses, like Wordle), Duel, Scramble, Grid (like Boggle), Ladder, Fuse and Blitz. Pick a colourful tile, choose bots or share the screen with friends, and play against the clock. Brawl plays three games in a row." />`;

/** Writes a real page for every address, so links, bookmarks and search engines all work. */
function pages(mode: string): Plugin {
  return {
    name: 'pages',
    enforce: 'post',
    transformIndexHtml: { order: 'pre', handler: (html, { server }) => (server ? html.replace('<!--page-->', head('home')).replace('<!--about-->', about('home')) : html) },
    generateBundle(_, bundle) {
      const { 'index.html': file, '404.html': missing } = bundle;
      if (file?.type !== 'asset') throw new Error('There is no page to copy');
      const page = String(file.source);
      const locked = (html: string) => html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${POLICY}" />`);
      if (isPreview(mode)) {
        file.source = page.replace('<!--page-->', PREVIEW_HEAD).replace('<!--about-->', about('home')).replace('data-root="./"', 'data-root="./" data-pages="one"').replace(/\s*<link rel="manifest"[^>]*>/, '');
        return;
      }
      for (const route of ROUTES) {
        const source = locked(page).replace('<!--page-->', head(route)).replace('<!--about-->', about(route));
        if (route === 'home') file.source = source;
        // One folder down, so everything else is one folder up.
        else this.emitFile({ type: 'asset', fileName: `${route}/index.html`, source: source.replaceAll('"./', '"../') });
      }
      // Shown for any wrong address, however many folders down it seems to be.
      if (missing?.type === 'asset') missing.source = locked(String(missing.source)).replaceAll('"./', '"/');
      const listed = ROUTES.filter((route) => route !== 'you').map((route) => `  <url><loc>${addressOf(route)}</loc></url>`);
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed.join('\n')}\n</urlset>\n` });
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    target: ['chrome111', 'firefox121', 'safari16.4'], assetsInlineLimit: 0, modulePreload: { polyfill: false },
    outDir: isPreview(mode) ? 'dist-preview' : 'dist',
    rolldownOptions: { input: isPreview(mode) ? ['index.html'] : ['index.html', '404.html'] },
  },
  plugins: [pages(mode)],
}));

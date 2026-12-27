/** What search engines and shared links are told. Both only take whole addresses, so none of it is written while the site has none. */
import type { SiteData } from './load.ts';

/** The pages a search engine should list, in order. The rest carry `noindex`. */
export const listed = (d: SiteData) => ['/', '/work', ...(d.words.settings.pages.with_me ? ['/with-me'] : []), ...d.paged.map((p) => `/p/${p.id}`)];

export const sitemap = (d: SiteData) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed(d).map((path) => `  <url><loc>${d.address}${path}</loc></url>`).join('\n')}\n</urlset>\n`;

export const robots = (d: SiteData) => `User-agent: *\nDisallow: /api/\n${d.address ? `\nSitemap: ${d.address}/sitemap.xml\n` : ''}`;

/** The name a search engine shows above a result. It reads this on Home only. */
export const siteName = (d: SiteData) => JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: d.words.name, url: `${d.address}/`, description: d.words.description }).replace(/</g, '\\u003c');

/** The site map. There is none until the site has an address. */
import { data } from '../lib/data.ts';
import { sitemap } from '../lib/listing.ts';
export const getStaticPaths = () => (data.address ? [{ params: { map: 'sitemap' } }] : []);
export const GET = () => new Response(sitemap(data), { headers: { 'content-type': 'application/xml' } });

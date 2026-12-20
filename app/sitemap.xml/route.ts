import { NextResponse } from 'next/server';
import { apiFetch } from '@/lib/api/config';

const BASE_URL = 'https://www.globemarketresearch.com';
const ITEMS_PER_SITEMAP = 1000;

interface SitemapMeta {
  total?: number;
}

/**
 * Number of paginated child sitemaps needed for a content type.
 * `endpoint` is the backend sitemap endpoint the child route reads from.
 * Asks for a single item: only `meta.total` is needed here.
 */
async function getSitemapTotalPages(endpoint: string): Promise<number> {
  const res = await apiFetch<unknown>(`/api/v1/sitemap/${endpoint}?page=1&limit=1`);
  if (!res.success) return 1;
  const total = (res as unknown as { meta?: SitemapMeta }).meta?.total;
  if (!total) return 1;
  return Math.ceil(total / ITEMS_PER_SITEMAP);
}

/**
 * Sitemap index (/sitemap.xml).
 *
 * Must be a <sitemapindex>, not a <urlset>: search engines only follow child
 * sitemaps listed as <sitemap> entries. A <urlset> listing .xml files is read
 * as a list of ordinary pages, so sitemap-reports-2.xml and later were never
 * discovered.
 *
 * Children:
 * - /sitemap-pages.xml - static pages
 * - /news-sitemap.xml - Google News sitemap
 * - /sitemap-reports-N.xml - published reports, 1000 per file
 * - /sitemap-statistics-N.xml - published statistics (blog) posts, 1000 per file
 * - /sitemap-press-releases-N.xml - published press releases, 1000 per file
 * - /sitemap-industry-news-N.xml - published industry news, 1000 per file
 *
 * <lastmod> is left out: it is optional for index entries, and a fake
 * "now" on every child would only tell crawlers nothing useful.
 */
export async function GET() {
  const [reportsPages, statisticsPages, pressReleasePages, industryNewsPages] = await Promise.all([
    getSitemapTotalPages('reports'),
    getSitemapTotalPages('blogs'), // sitemap-statistics-N.xml reads the blogs endpoint
    getSitemapTotalPages('press-releases'),
    getSitemapTotalPages('industry-news'),
  ]);

  const paged = (prefix: string, pages: number) =>
    Array.from({ length: pages }, (_, i) => `${BASE_URL}/${prefix}-${i + 1}.xml`);

  const sitemaps = [
    `${BASE_URL}/sitemap-pages.xml`,
    `${BASE_URL}/news-sitemap.xml`,
    ...paged('sitemap-reports', reportsPages),
    ...paged('sitemap-statistics', statisticsPages),
    ...paged('sitemap-press-releases', pressReleasePages),
    ...paged('sitemap-industry-news', industryNewsPages),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemaps.map((loc) => `  <sitemap>
    <loc>${loc}</loc>
  </sitemap>`).join('\n')}
</sitemapindex>`;

  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}

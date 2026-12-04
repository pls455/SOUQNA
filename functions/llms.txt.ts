import { PagesContext } from './_shared';
import { SITE, FAQ, getStores } from './_seo';

// llms.txt: a plain summary of the site for AI answer engines.
export const onRequestGet = async (ctx: PagesContext) => {
  const stores = await getStores(ctx);
  const text = [
    '# سوقنا (SOUQNA)',
    '',
    '> منصة تجارة محلية في قطاع غزة. متاجر موثقة، طلب كضيف بدون حساب، والتواصل والدفع مباشرة مع المتجر عبر واتساب. فتح المتجر مجاني.',
    '',
    '## صفحات رئيسية',
    `- [الرئيسية](${SITE}/): أحدث المنتجات والمتاجر`,
    `- [عن سوقنا](${SITE}/about)`,
    `- [أسئلة شائعة](${SITE}/faq)`,
    `- [الشروط](${SITE}/terms)`,
    `- [الخصوصية](${SITE}/privacy)`,
    '',
    '## المتاجر',
    ...stores.map((s) => `- [${s.name}](${SITE}/store/${s.username})${s.region ? `: ${s.region}` : ''}`),
    '',
    '## أسئلة شائعة',
    ...FAQ.map(([q, a]) => `- ${q} ${a}`),
    '',
    `Sitemap: ${SITE}/sitemap.xml`,
    '',
  ].join('\n');
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
};

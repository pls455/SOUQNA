import { SITE, urlset, xmlResponse } from './_seo';

export const onRequestGet = () =>
  xmlResponse(urlset([
    { loc: `${SITE}/`, freq: 'daily', prio: '1.0' },
    { loc: `${SITE}/about`, freq: 'monthly', prio: '0.5' },
    { loc: `${SITE}/faq`, freq: 'monthly', prio: '0.5' },
    { loc: `${SITE}/terms`, freq: 'yearly', prio: '0.2' },
    { loc: `${SITE}/privacy`, freq: 'yearly', prio: '0.2' },
  ]));

import { Router, type Request, type Response, type NextFunction } from 'express';
import { findShareInfo } from '../repositories/community.repository';
import { mapPicturePng } from '../utils/mapImage';
import { siteUrl } from '../utils/mailer';

// Share links for community maps: <API>/s/<slug>
// X, Facebook, Telegram, WhatsApp… don't run the site's JavaScript, so they read the map's title, text and
// picture from this little page. People who open the link are sent on to the map at once (<site>/m/<slug>).
export const shareRoutes = Router();

const SLUG = /^[A-Za-z0-9]{6,16}$/;
const html = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const apiUrl = (req: Request) => (process.env.API_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

shareRoutes.get('/:slug', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const slug = req.params.slug;
    const map = SLUG.test(slug) ? await findShareInfo(slug) : null;
    const target = map ? `${siteUrl()}/m/${slug}` : `${siteUrl()}/community`;
    if (!map) {
      res.status(404).type('html').send(`<!doctype html><meta charset="utf-8"><title>Map not found</title><script>location.replace(${JSON.stringify(target)})</script><a href="${html(target)}">See other maps</a>`);
      return;
    }
    const by = map.display_name || map.username;
    const title = `${map.title} — by ${by}`;
    const desc = (map.description || `A map by ${by} on W3Map.`).replace(/\s+/g, ' ').slice(0, 200);
    const self = `${apiUrl(req)}/s/${slug}`;
    const image = `${self}/image.png?v=${new Date(map.updated_at).getTime()}`; // a new picture after each save
    res
      .type('html')
      .set('Cache-Control', 'public, max-age=300')
      .send(
        `<!doctype html><html><head><meta charset="utf-8"><title>${html(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${html(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="W3Map — Map makers">
<meta property="og:title" content="${html(title)}">
<meta property="og:description" content="${html(desc)}">
<meta property="og:url" content="${html(self)}">
<meta property="og:image" content="${html(image)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${html(title)}">
<meta name="twitter:description" content="${html(desc)}">
<meta name="twitter:image" content="${html(image)}">
</head><body style="font-family:system-ui;padding:40px">
<script>location.replace(${JSON.stringify(target).replace(/</g, '\\u003c')})</script>
<p><a href="${html(target)}">Open the map: ${html(map.title)}</a></p>
</body></html>`,
      );
  } catch (err) {
    next(err);
  }
});

shareRoutes.get('/:slug/image.png', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const map = SLUG.test(req.params.slug) ? await findShareInfo(req.params.slug) : null;
    if (!map) {
      res.status(404).end();
      return;
    }
    res.type('png').set('Cache-Control', 'public, max-age=86400').send(mapPicturePng(map.geojson));
  } catch (err) {
    next(err);
  }
});

import { AppError } from './AppError';

// The social accounts a map maker can show on their profile. Each one is kept as a full https link.
// They can type the link, or only their @name (then the link is made from it).
const SITES: Record<string, { hosts: string[]; fromName?: (name: string) => string }> = {
  x: { hosts: ['x.com', 'twitter.com'], fromName: (n) => `https://x.com/${n}` },
  instagram: { hosts: ['instagram.com'], fromName: (n) => `https://instagram.com/${n}` },
  telegram: { hosts: ['t.me', 'telegram.me'], fromName: (n) => `https://t.me/${n}` },
  youtube: { hosts: ['youtube.com', 'youtu.be'], fromName: (n) => `https://youtube.com/@${n}` },
  facebook: { hosts: ['facebook.com', 'fb.com'], fromName: (n) => `https://facebook.com/${n}` },
  tiktok: { hosts: ['tiktok.com'], fromName: (n) => `https://tiktok.com/@${n}` },
  website: { hosts: [] }, // any https site
};
export const SOCIAL_SITES = Object.keys(SITES);
export type Socials = Record<string, string>;

const NAME = /^@?([A-Za-z0-9_.]{1,60})$/;

function clean(site: string, raw: string): string {
  const value = raw.trim();
  const rule = SITES[site];
  const name = value.match(NAME);
  // No "/" → just a name (it can have dots, like john.doe on Instagram)
  if (name && rule.fromName && !rule.hosts.includes(value.toLowerCase())) return rule.fromName(name[1]);
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    throw AppError.badRequest(`The ${site} link is not valid`);
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw AppError.badRequest(`The ${site} link is not valid`);
  if (rule.hosts.length && !rule.hosts.includes(host)) throw AppError.badRequest(`The ${site} link must be on ${rule.hosts[0]}`);
  if (!rule.hosts.length && !host.includes('.')) throw AppError.badRequest('The website link is not valid');
  if (url.username || url.password) throw AppError.badRequest(`The ${site} link is not valid`);
  url.protocol = 'https:';
  const out = url.toString();
  if (out.length > 200) throw AppError.badRequest(`The ${site} link is too long`);
  return out;
}

// From the account form: { x: "@name", website: "example.com", instagram: "" } → only the filled ones, as links
export function readSocials(input: unknown): Socials {
  if (input === undefined || input === null) return {};
  if (typeof input !== 'object' || Array.isArray(input)) throw AppError.badRequest('Social links must be an object');
  const out: Socials = {};
  for (const [site, value] of Object.entries(input as Record<string, unknown>)) {
    if (!SITES[site]) continue; // unknown sites are dropped
    if (typeof value !== 'string' || !value.trim()) continue;
    out[site] = clean(site, value);
  }
  return out;
}

export const xLink = (handle: string) => `https://x.com/${handle}`;

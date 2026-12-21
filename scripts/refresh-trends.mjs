// Public metadata only. New videos remain review candidates, never auto-enter weekly tasks.
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const T = require('../app/trends.js');
export const feeds = [
  { creator: 'Hosico Cat', species: ['cat'], channel: 'UCTCOnxnWsjYiFByBqTJbLOw' },
  { creator: 'Lou the Chichi', species: ['dog'], channel: 'UCLG7tVBqBomxU96D2zOxoJA' },
];
const decode = s => s.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, t => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'" }[t]));
export function parseFeed(xml, feed) {
  if (!/<feed[\s>]/.test(xml)) throw new Error('invalid_feed');
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, entry]) => {
    const get = tag => entry.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`))?.[1] || '';
    const id = get('yt:videoId'), published = get('published');
    if (!/^[\w-]{11}$/.test(id) || !Number.isFinite(+new Date(published))) return [];
    return [{ id, url: 'https://www.youtube.com/watch?v=' + id, title: decode(get('title')).slice(0, 300), published, creator: feed.creator, species: feed.species, review: 'pending', popularity: null }];
  });
}
export function linkState(status) {
  if ([401, 403, 429].includes(status)) return 'blocked';
  if ([404, 410].includes(status)) return 'unavailable';
  return status >= 200 && status < 300 ? 'reachable' : 'unknown';
}
async function request(url) {
  return fetch(url, { headers: { 'User-Agent': 'PetBankbook-SourceCheck/1.0' }, signal: AbortSignal.timeout(12000), redirect: 'follow' });
}
export async function refresh(fetcher = request, now = new Date(), out = path.join(root, 'app/data')) {
  const checkedAt = now.toISOString(), sourceChecks = [];
  for (const s of T.sources) {
    const endpoint = s.platform === 'youtube' ? 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(s.url) : s.url;
    try { const r = await fetcher(endpoint); const body = await r.text(); sourceChecks.push({ id: s.id, url: s.url, checkedAt, status: r.status, state: linkState(r.status), method: s.platform === 'youtube' ? 'oembed' : 'http', playbackVerified: false, loginRedirect: /login|accounts\/login/.test(r.url || ''), responseBytes: body.length }); }
    catch { sourceChecks.push({ id: s.id, url: s.url, checkedAt, state: 'unknown', playbackVerified: false }); }
  }
  let previous = []; try { previous = JSON.parse(await readFile(path.join(out, 'trend-candidates.json'), 'utf8')).candidates || []; } catch {}
  const known = new Set(T.sources.map(s => s.url)), candidates = new Map(previous.filter(c => c.review === 'pending').map(c => [c.id, c]));
  const feedChecks = [];
  for (const feed of feeds) {
    const url = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + feed.channel;
    try { const r = await fetcher(url), xml = await r.text(); if (!r.ok) throw new Error('http_' + r.status);
      const rows = parseFeed(xml, feed); for (const row of rows) if (!known.has(row.url) && +new Date(row.published) <= +now) candidates.set(row.id, { ...row, discoveredAt: candidates.get(row.id)?.discoveredAt || checkedAt });
      feedChecks.push({ creator: feed.creator, url, state: 'checked', found: rows.length });
    } catch (e) { feedChecks.push({ creator: feed.creator, url, state: 'unknown', error: e.message.startsWith('http_') ? e.message : 'fetch_failed' }); }
  }
  const data = { checkedAt, candidates: [...candidates.values()].sort((a, b) => b.published.localeCompare(a.published)).slice(0, 100), feeds: feedChecks, policy: 'metadata only; review required; no popularity ranking or clinical labels' };
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, 'source-health.json'), JSON.stringify({ checkedAt, playbackVerified: false, sources: sourceChecks }, null, 2) + '\n');
  await writeFile(path.join(out, 'trend-candidates.json'), JSON.stringify(data, null, 2) + '\n');
  return { checkedAt, checkedSources: sourceChecks.length, candidates: data.candidates.length, feeds: feedChecks };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(await refresh()));

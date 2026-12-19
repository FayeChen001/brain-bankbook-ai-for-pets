import { test } from 'node:test'; import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { parseFeed, linkState, refresh } from '../scripts/refresh-trends.mjs';
const feed='<feed><entry><yt:videoId>abcdefghijk</yt:videoId><title>Dog &amp; cat &lt;test&gt;</title><published>2026-12-01T00:00:00Z</published></entry></feed>';
test('candidate parser preserves metadata as text and leaves approval pending',()=>{ const [r]=parseFeed(feed,{creator:'Test',species:['dog']});assert.equal(r.title,'Dog & cat <test>');assert.equal(r.review,'pending');assert.equal(r.popularity,null);assert.throws(()=>parseFeed('login',{})); });
test('blocked responses are not falsely marked deleted or playable',()=>{assert.equal(linkState(403),'blocked');assert.equal(linkState(429),'blocked');assert.equal(linkState(404),'unavailable');assert.equal(linkState(200),'reachable');assert.equal(linkState(500),'unknown');});
test('refresh deduplicates candidates and preserves previous candidates on feed failure',async()=>{
 const out=await mkdtemp(path.join(os.tmpdir(),'pet-sources-'));
 try { const ok=async url=>new Response(url.includes('feeds/')?feed:'{}',{status:200});await refresh(ok,new Date('2026-12-19T00:00Z'),out);await refresh(async()=>{throw new Error('offline');},new Date('2026-12-20T00:00Z'),out);const d=JSON.parse(await readFile(path.join(out,'trend-candidates.json')));assert.equal(d.candidates.length,1);assert.ok(d.feeds.every(f=>f.state==='unknown'));assert.equal(d.candidates[0].review,'pending'); } finally {await rm(out,{recursive:true});}
});

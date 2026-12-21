// npm install --prefix /tmp/pet-qa playwright && /tmp/pet-qa/node_modules/.bin/playwright install webkit
// PLAYWRIGHT_MODULE=/tmp/pet-qa/node_modules/playwright/index.mjs node 測試工具/webkit-smoke.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const { webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const profile = await mkdtemp(path.join(os.tmpdir(), 'pet-webkit-'));
const context = await webkit.launchPersistentContext(profile, { headless: true, viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 2 });
const page = await context.newPage(), errors = [], passed = [], warnings = [];
page.on('console', m => { if (m.type() === 'warning') warnings.push(m.text()); });
page.on('pageerror', e => errors.push(e.message));
const base = process.env.APP_URL || 'http://127.0.0.1:8766';
try {
  await context.addInitScript(() => { if (!localStorage.bb_app) localStorage.setItem('bb_app', JSON.stringify({ v: 2, onboarded: true, pet: { name: '小麥', kind: 'dog', age: 12 }, tab: 'home' })); });
  await page.goto(base); await page.locator('.weekly-trends .trend-tile').first().waitFor();
  assert.equal(await page.locator('.weekly-trends .trend-tile').count(), 4); assert.equal(await page.locator('.fv-row').count(), 0); passed.push('four weekly tasks; separate video tab');
  await page.evaluate(async () => {
    for (let d = 16; d <= 18; d++) { await BBReal.put({ id: 'resp-' + d, kind: 'breath', at: `2026-12-${d}T04:00Z`, bpm: 30.4 }); await BBReal.put({ id: 'miss-' + d, kind: 'clip', ch: 'hide', at: `2026-12-${d}T04:00Z`, m: { ok: false, arrival: null, samples: 60 }, q: { bad: null, pct: 100 } }); }
    await __real.refresh();
    if (__app.A().respAbs.state !== 'alert' || __app.A().completion.state !== 'watch') throw new Error('alert boundary regression');
    __app.act('tab', 'report');
  });
  assert.match(await page.locator('#repcompletion').innerText(), /留意/); passed.push('30.4 alert and incomplete-day watch reach report');
  await page.evaluate(() => { __app.act('trendGuide', 'paws'); __app.act('trendPick', 'paws'); });
  await page.locator('[data-file="trend:paws"]:not([capture])').setInputFiles(fileURLToPath(new URL('../app/videos/dog_bowl_01.mp4', import.meta.url)));
  await page.locator('[data-act="momentSave"]').waitFor();
  await page.evaluate(() => { window.__originalPut = BBReal.put; BBReal.put = async () => { throw new DOMException('Test only: storage full', 'QuotaExceededError'); }; });
  await page.locator('[data-act="momentSave"]').click();
  await page.waitForFunction(() => /沒有存成功|失敗/.test(document.querySelector('#moment-status')?.textContent || ''));
  assert.equal(await page.locator('#rmoment-video video').count(), 1); passed.push('simulated quota failure preserves video preview and retry');
  await page.evaluate(() => { BBReal.put = async o => { try { return await window.__originalPut(o); } catch(e) { window.__storeError={name:e.name,message:e.message}; throw e; } }; });
  await page.locator('[data-act="momentSave"]').click();
  await page.waitForFunction(() => __real.items().some(i => i.kind === 'moment') || /沒有存成功|失敗/.test(document.querySelector('#moment-status')?.textContent || ''));
  assert.equal(await page.evaluate(() => __real.items().some(i=>i.kind==='moment')),true);
  await page.reload(); await page.waitForFunction(() => window.__real?.items().some(i => i.kind === 'moment')); passed.push('uploaded MP4 persists after page reload');
  const share = await page.evaluate(async () => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('cancel', 'AbortError'); } });
    return BBReal.share(new Blob(['test'], { type: 'video/mp4' }), 'test.mp4', 'test');
  }); assert.equal(share, 'cancel'); passed.push('share cancellation does not report success');
  await page.goto(base + '/device-check.html'); const device = await page.evaluate(() => BBDeviceCheck.run());
  assert.ok(device.filter(r => !r.name.includes('Canvas') && r.status !== 'manual_required').every(r => r.status === 'passed'));
  assert.equal(device.find(r => r.name.includes('Canvas')).status, 'passed'); passed.push('WebKit IndexedDB reopen/abort and canvas MediaRecorder decode');
  await page.goto(base + '/behavior-lab.html'); await page.locator('#cases a').first().waitFor(); assert.equal(await page.locator('#run').isDisabled(), true); passed.push('behavior upload starts disabled and source status loads');
  await page.locator('[data-case="bailey"]').click(); await page.waitForFunction(() => BBBehaviorLab.report?.id === 'bailey');
  assert.ok(await page.locator('#path line').count() > 50); assert.match(await page.locator('#case-note').innerText(), /前庭/);
  await page.locator('[data-case="sasha-circle"]').click(); await page.waitForFunction(() => BBBehaviorLab.report?.id === 'sasha-circle');
  assert.equal(await page.evaluate(() => BBBehaviorLab.report.sourceOffsetSeconds), 13);
  assert.equal(await page.evaluate(() => BBBehaviorLab.report.description.dementiaDiagnosis), null); passed.push('reported CCD case paths load with source offsets and no diagnosis');
  await page.goto(base + '/trend-review.html'); await page.locator('#candidates a').first().waitFor(); assert.ok(await page.locator('#candidates a').count() >= 20); passed.push('discovery snapshot renders candidate links');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.deepEqual(errors, []);
  console.log(JSON.stringify({ engine: 'Playwright WebKit; mobile viewport; NOT physical iPhone Safari', passed, device, pageErrors: errors }, null, 2));
} catch (e) { console.error(JSON.stringify({passed, errors, warnings, diagnostic: await page.evaluate(() => ({storeError:window.__storeError,text:document.body.innerText.slice(-500), live:window.__real?.live() ? {saving:__real.live().saving,kind:__real.live().kind,saved:__real.live().saved}:null,items:window.__real?.items().map(i=>({kind:i.kind,id:i.id})),put:window.BBReal?.put?.toString().slice(0,150)}))}, null, 2)); throw e; } finally { await context.close(); await rm(profile, {recursive:true,force:true}); }

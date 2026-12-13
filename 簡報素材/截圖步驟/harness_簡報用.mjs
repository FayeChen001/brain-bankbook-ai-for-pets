import { spawn, execSync } from 'node:child_process'; import fs from 'node:fs';
const PORT=+(process.env.PORT||9400); const PROF='/tmp/bb-deck-chrome-'+PORT;
try{execSync(`rm -rf ${PROF}`);}catch{}
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROF,'--hide-scrollbars','--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let ws;
for(let i=0;i<60;i++){try{const l=await(await fetch(`http://127.0.0.1:${PORT}/json`)).json();const t=l.find(x=>x.type==='page');if(t){ws=new WebSocket(t.webSocketDebuggerUrl);break;}}catch{}await sleep(250);}
await new Promise(r=>ws.onopen=r); let id=0;const pend={};const errs=[];const warns=[];
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend[m.id]){pend[m.id](m);delete pend[m.id];} if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text); if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errs.push('console:'+JSON.stringify(m.params.args.map(a=>a.value||a.description))); if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='warning')warns.push(JSON.stringify(m.params.args.map(a=>a.value||a.description)).slice(0,200)); if(m.method==='Log.entryAdded'&&m.params.entry.level==='error')errs.push('log:'+m.params.entry.text+' '+(m.params.entry.url||''));};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}));});
const ev=async e=>{const r=(await send('Runtime.evaluate',{expression:`(async()=>{${e}})()`,awaitPromise:true,returnByValue:true})).result; if(r.exceptionDetails)errs.push('eval:'+ (r.exceptionDetails.exception?.description||'')); return r.result?.value;};
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
const vp=(w,h)=>send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:+(process.env.SCALE||2),mobile:false});
await vp(+(process.env.W||375),+(process.env.H||740));
const OUT=(process.env.OUT||'./shots/');
const shot=async n=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(OUT+n+'.png',Buffer.from(r.result.data,'base64'));};
const click=a=>ev(`const e=document.querySelector('[data-act="${a}"]'); if(!e) throw new Error('no ${a}'); e.click();`);
const steps=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
for(const s of steps){ if(s.vp)await vp(s.vp[0],s.vp[1]); if(s.init)await send('Page.addScriptToEvaluateOnNewDocument',{source:s.init}); if(s.nav){await send('Page.navigate',{url:s.nav});await sleep(900);} if(s.reload){await send('Page.reload');await sleep(s.reload);} if(s.js)console.log((s.tag||'js')+' ::',await ev(s.js)); if(s.savejs){const b=await ev(s.savejs); if(b){fs.writeFileSync('./'+s.file,Buffer.from(String(b).replace(/^data:[^,]*,/,''),'base64')); console.log('saved',s.file,String(b).length);} else console.log('savejs empty',s.file);} if(s.click)await click(s.click); if(s.wait)await sleep(s.wait); if(s.media!=null)await send('Emulation.setEmulatedMedia',{media:s.media}); if(s.scroll!=null)await ev(`document.querySelector('${s.sel||'#view'}').scrollTop=${s.scroll}`); if(s.pdf){const r=await send('Page.printToPDF',{printBackground:true,preferCSSPageSize:false}); fs.writeFileSync('./'+s.pdf,Buffer.from(r.result.data,'base64')); console.log('pdf',s.pdf);} if(s.shot){await sleep(250);await shot(s.shot);} }
console.log('ERRORS',JSON.stringify(errs)); console.log('WARNS',JSON.stringify(warns)); ws.close(); chrome.kill();

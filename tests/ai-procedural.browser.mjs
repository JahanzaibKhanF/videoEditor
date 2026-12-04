import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import ts from 'typescript';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const cache=new Map();
async function mod(path){if(cache.has(path))return cache.get(path);let code=ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;for(const match of [...code.matchAll(/from ["']([^"']+)["']/g)]){const name=match[1],url=name==='uuid'?'data:text/javascript,export const v4=()=>crypto.randomUUID()':await mod(resolve(dirname(path),name+'.ts'));code=code.replaceAll(JSON.stringify(name),JSON.stringify(url)).replaceAll("'"+name+"'",JSON.stringify(url));}const url='data:text/javascript;base64,'+Buffer.from(code).toString('base64');cache.set(path,url);return url;}
const base='docs/ai-audit/artifacts/phase4';
const fixture=JSON.parse(await readFile(`${base}/fixture.json`,'utf8')),old=JSON.parse(await readFile(`${base}/old-plan.json`,'utf8')),direct=await readFile(`${base}/direct.svg`,'utf8');
const urls=Object.fromEntries(await Promise.all(['ai/procedural/compiler','ai/svgExperiment/validate','ai/editorPlan','compositeFrame'].map(async name=>[name,await mod(resolve('src/utils',name+'.ts'))])));
const browser=await chromium.launch({executablePath:'/bin/google-chrome',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});let bad=false,delay=false,calls=0;
 await page.route('**/api/ai/director',r=>r.fulfill({json:{models:[{name:'qwen2.5:7b'},{name:'qwen2.5-coder:3b'}]}}));
 await page.route('**/api/ai/procedural',async r=>{calls++;if(delay){await new Promise(resolve=>setTimeout(resolve,500));await r.abort().catch(()=>{});return;}await r.fulfill({json:{raw:JSON.stringify(bad?{version:1,parts:[{id:'missing',mirrorOf:'nope',axis:'x'}]}:fixture),diagnostics:{model:'qwen2.5-coder:3b',generatedTokens:100,totalMs:1}}});});
 await page.goto((process.env.BASE_URL||'http://localhost:3000')+'/experiments/procedural');
 await page.waitForFunction(()=>document.querySelector('select')?.value==='qwen2.5-coder:3b');
 await page.getByLabel('Drawing prompt').fill('Create a geometric assembly with one independently rotating arm.');
 await page.getByRole('button',{name:'Generate',exact:true}).click();await page.locator('iframe').waitFor();
 await page.getByRole('button',{name:'pause',exact:true}).click();
 const poses=[];
 for(const time of [0,.75,1.5]){
  const pose=await page.locator('iframe').evaluate((frame,t)=>{const doc=frame.contentDocument,svg=doc.querySelector('svg');svg.pauseAnimations();svg.setCurrentTime(t);const matrix=id=>{const m=doc.querySelector(`#${id} > g > g > g > g > :first-child`).getCTM();return [m.a,m.b,m.c,m.d,m.e,m.f];};return {base:matrix('base'),arm:matrix('arm')};},time);
  poses.push(pose);await page.locator('iframe').screenshot({path:`${base}/motion-${time}.png`});
 }
 assert.deepEqual(poses[0].base,poses[2].base);assert.notDeepEqual(poses[0].arm,poses[2].arm);
 await page.getByRole('button',{name:'restart',exact:true}).click();
 assert.equal(await page.locator('iframe').evaluate(f=>f.contentDocument.querySelector('svg').animationsPaused()),false);
 bad=true;await page.getByRole('button',{name:'Generate',exact:true}).click();await page.locator('main').getByRole('alert').waitFor();assert.equal(await page.locator('iframe').count(),0);
 delay=true;await page.getByRole('button',{name:'Generate',exact:true}).click();await page.getByRole('button',{name:/Cancel/}).click();await page.getByRole('button',{name:'Generate',exact:true}).waitFor({state:'visible'});await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Generate').disabled);assert.ok(calls<=3);
 const comparisonPage=await browser.newPage({viewport:{width:1950,height:540}});
 await comparisonPage.goto((process.env.BASE_URL||'http://localhost:3000')+'/');
 await comparisonPage.setContent('<html><body></body></html>');
 const comparison=await comparisonPage.evaluate(async({urls,fixture,old,direct})=>{
  const {compileProcedural}=await import(urls['ai/procedural/compiler']),{validateSvg}=await import(urls['ai/svgExperiment/validate']);
  const {applyPlan}=await import(urls['ai/editorPlan']),{compositeFrame}=await import(urls.compositeFrame);
  const out=compileProcedural(fixture),safe=validateSvg(out.svg),directSafe=validateSvg(direct);
  const empty={clips:[],texts:[],images:[],blurs:[],shapes:[],brushes:[],audio:[],effects:[],layerOrder:[],totalTime:3};
  const doc=applyPlan(empty,old,{width:640,height:480});
  document.body.style.cssText='margin:0;background:#ddd;display:flex';
  const canvases=[];
  for(const title of ['Native compiler (static)','Direct SVG (controlled)','Procedural (controlled)']){const div=document.createElement('div');div.textContent=title;const c=document.createElement('canvas');c.width=640;c.height=480;div.append(c);document.body.append(div);canvases.push(c);}
  compositeFrame({ctx:canvases[0].getContext('2d'),width:640,height:480,t:0,fps:30,clips:[],texts:[],images:[],blurs:[],shapes:doc.shapes,brushes:doc.brushes,clipEffects:[],imageEls:{},layerOrder:[],getVideoDrawable:()=>null});
  for(const [i,svg] of [[1,directSafe.svg],[2,safe.svg]]){const xml=new DOMParser().parseFromString(svg,'image/svg+xml');xml.querySelectorAll('animateTransform').forEach(e=>e.remove());xml.documentElement.setAttribute('width','640');xml.documentElement.setAttribute('height','480');const img=new Image();img.src='data:image/svg+xml;base64,'+btoa(new XMLSerializer().serializeToString(xml));await img.decode();const ctx=canvases[i].getContext('2d');ctx.fillStyle='black';ctx.fillRect(0,0,640,480);ctx.drawImage(img,0,0);}
  const pixels=canvases.map(c=>c.getContext('2d').getImageData(0,0,640,480).data);
  const differences=pixels.slice(1).map(p=>{let n=0;for(let i=0;i<p.length;i+=4)if([0,1,2].some(k=>Math.abs(p[i+k]-pixels[0][i+k])>12))n++;return n;});
  return {differences,validatedNodes:safe.nodes,animations:safe.animations};
 },{urls,fixture,old,direct});
 assert.ok(comparison.differences.every(n=>n<1500),JSON.stringify(comparison));
 await comparisonPage.screenshot({path:`${base}/controlled-comparison.png`});
 await writeFile(`${base}/browser.json`,JSON.stringify({poses,comparison,transport:'mocked; no model inference'},null,2));
 console.log('PASS controlled page/default model, native/direct/procedural rendered comparison, local motion frames, playback, rejection and cancellation',comparison);
}finally{await browser.close();}

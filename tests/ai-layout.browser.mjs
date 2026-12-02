// Deterministic layout + real browser fonts + production Canvas/Offscreen compositor.
// No model calls. The separate UI test covers history and actual WebCodecs export.
import ts from 'typescript';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=resolve(new URL('../',import.meta.url).pathname),cache=new Map();
async function mod(path){
 if(cache.has(path))return cache.get(path);
 let code=ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const match of [...code.matchAll(/from ["']([^"']+)["']/g)]){
  const name=match[1],url=name==='uuid'?'data:text/javascript,export const v4=()=>crypto.randomUUID()':await mod(resolve(dirname(path),name+'.ts'));
  code=code.replaceAll(JSON.stringify(name),JSON.stringify(url)).replaceAll("'"+name+"'",JSON.stringify(url));
 }
 const url='data:text/javascript;base64,'+Buffer.from(code).toString('base64');cache.set(path,url);return url;
}
const urls=Object.fromEntries(await Promise.all(['ai/editorPlan','ai/textLayout','compositeFrame','measureText'].map(async name=>[name,await mod(resolve(root,'src/utils',name+'.ts'))])));
const out=process.env.ARTIFACT_DIR||'docs/ai-audit/artifacts/2026-11-20-layout/matrix';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/bin/google-chrome',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();await page.goto(process.env.BASE_URL||'http://localhost:3000');
 const result=await page.evaluate(async urls=>{
  const {applyPlan}=await import(urls['ai/editorPlan']),{layoutReference,prepareLayoutFonts}=await import(urls['ai/textLayout']),{compositeFrame}=await import(urls.compositeFrame),{measureTextBlock}=await import(urls.measureText);
  const empty={clips:[],texts:[],images:[],blurs:[],shapes:[],brushes:[],audio:[],effects:[],layerOrder:[],totalTime:5};
  const cases=[
   {name:'portrait',canvas:{width:720,height:1280},box:[0,0,720,1280,1]},
   {name:'landscape',canvas:{width:1280,height:720},box:[0,0,1280,720,1]},
   {name:'square',canvas:{width:720,height:720},box:[0,0,720,720,1]},
   {name:'portrait-in-landscape',canvas:{width:1280,height:720},box:[437.5,0,180,320,2.25]},
   {name:'cropped-media',canvas:{width:1280,height:720},box:[-100,-40,1000,500,1.2]},
  ];
  const results=[];
  for(const c of cases)for(const relativeTo of ['canvas','v']){
   const [x,y,width,height,scale]=c.box,doc={...empty,clips:[{id:'v',src:'fixture',duration:5,startTime:0,endTime:5,startPosition:0,endPosition:5,x,y,width,height,scale,transition:'none'}],audio:[{id:'a',clipId:'v',startTime:0,endTime:5,muted:false}]};
   const plan={version:1,summary:'Layout fixture',operations:[{action:'add',layer:'text',values:{text:'Welcome to my video',fontFamily:'Arial',textColor:'#FFFF00',isBold:true},layout:{relativeTo,anchor:'top-center',motion:'left-to-right',duration:3}},{action:'update',layer:'video',targetId:'v',values:{muted:true}}]};
   await prepareLayoutFonts(plan);const next=applyPlan(doc,plan,c.canvas),text=next.texts[0],ref=layoutReference(doc,c.canvas,relativeTo),measure=measureTextBlock(text.text,text.fontSize,text.fontFamily,text.lineHeight,text.width,text.isBold,text.isItalic);
   const frames=[];
   for(const t of [0,.5,1,1.5,2,2.5,3,4]){
    const render=off=>{const canvas=off?new OffscreenCanvas(c.canvas.width,c.canvas.height):document.createElement('canvas');Object.assign(canvas,c.canvas);compositeFrame({ctx:canvas.getContext('2d'),...c.canvas,t,fps:30,clips:[],texts:next.texts,images:[],blurs:[],shapes:[],brushes:[],clipEffects:[],imageEls:{},layerOrder:[],getVideoDrawable:()=>null});return canvas;};
    const rendered=render(false),data=rendered.getContext('2d').getImageData(0,0,c.canvas.width,c.canvas.height).data,other=render(true).getContext('2d').getImageData(0,0,c.canvas.width,c.canvas.height).data;
    let count=0,minX=Infinity,minY=Infinity,maxX=-1,maxY=-1,diff=0;
    for(let i=0;i<data.length;i+=4){for(let j=0;j<4;j++)if(data[i+j]!==other[i+j])diff++;if(data[i]>170&&data[i+1]>170&&data[i+2]<100){const x=(i/4)%c.canvas.width,y=Math.floor(i/4/c.canvas.width);count++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}}
    frames.push({t,count,minX,minY,maxX,maxY,diff,...([0,1.5,3].includes(t)?{png:rendered.toDataURL()}: {})});
   }
   results.push({name:c.name,relativeTo,text,ref,measure,muted:next.audio[0].muted,frames});
  }
  // Real font wrapping/alignment: manually requested multiline text remains sized
  // as requested; each line is centered by the existing shared renderer.
  const multi=applyPlan(empty,{version:1,summary:'Multiline',operations:[{action:'add',layer:'text',values:{text:'A short line\nA longer second line',fontFamily:'Arial',fontSize:28,width:350,textColor:'#FFFF00',textAlign:'center'},layout:{relativeTo:'canvas',anchor:'top-center'}}]},{width:720,height:720}).texts[0];
  const explicit=applyPlan(empty,{version:1,summary:'Explicit',operations:[{action:'add',layer:'text',values:{text:'Hello',fontFamily:'Arial',fontSize:31,textX:70,textY:100,width:300},layout:{relativeTo:'canvas',anchor:'bottom-right'}}]},{width:720,height:720}).texts[0];
  const imgDoc={...empty,images:[{id:'img',src:'fixture',imageX:400,imageY:50,width:200,height:300,scaleX:1.5,scaleY:2,startTime:1,endTime:5,animation:'none'}]};
  const image=applyPlan(imgDoc,{version:1,summary:'Image title',operations:[{action:'add',layer:'text',values:{text:'An image title',fontFamily:'Arial'},layout:{relativeTo:'img',anchor:'bottom-center',motion:'right-to-left',duration:3}}]},{width:1280,height:720}).texts[0];
  return {results,multi,explicit,image};
 },urls);
 for(const row of result.results){assert.equal(row.measure.lines,1,row.name);assert.equal(row.measure.overflow,false);assert.equal(row.muted,true);assert.ok(row.text.fontSize>=8);assert.ok(Math.abs(row.text.textX+row.text.width/2-row.ref.x-row.ref.width/2)<.1);assert.ok(row.text.textY<row.ref.y+row.ref.height*.15);
  for(const f of row.frames){if(f.png){await writeFile(`${out}/${row.name}-${row.relativeTo}-${f.t}.png`,Buffer.from(f.png.split(',')[1],'base64'));delete f.png;}assert.equal(f.diff,0);assert.ok(f.count>20);assert.ok(f.minX>=row.ref.x&&f.maxX<row.ref.x+row.ref.width);assert.ok(f.minY>=row.ref.y&&f.maxY<row.ref.y+row.ref.height);}
  assert.ok(row.frames[6].minX>row.frames[0].minX+5);assert.equal(row.frames[7].minX,row.frames[6].minX);
 }
 assert.equal(result.multi.fontSize,28);assert.equal(result.multi.width,350);assert.equal(result.multi.textAlign,'center');assert.ok(result.multi.height>56);
 assert.equal(result.explicit.fontSize,31);assert.equal(result.explicit.textX,70);assert.equal(result.explicit.textY,100);
 assert.equal(result.image.startTime,1);assert.equal(result.image.keyframes[0].keys[1].t,4);assert.ok(result.image.textY>500);
 await writeFile(`${out}/results.json`,JSON.stringify(result,null,2));console.log('PASS 10 aspect/reference cases, 80 real Canvas/Offscreen frames, explicit layout, image placement, wrapping, native motion.');
}finally{await browser.close();}

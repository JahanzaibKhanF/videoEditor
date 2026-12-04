import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import ts from 'typescript';
const transpile=async path=>ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const url=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const brush=url(await transpile('src/utils/brushPath.ts'));
const {compileProcedural,parseProcedural,PROCEDURAL_PROMPT,PROCEDURAL_SCHEMA}=await import(url((await transpile('src/utils/ai/procedural/compiler.ts')).replace('../../brushPath',brush)));
const {compileDrawing}=await import(url(await transpile('src/utils/ai/drawingCompiler.ts')));
export const fixture={version:1,duration:3,parts:[
 {id:'assembly',kind:'group',box:[.5,.5,.6,.6]},
 {id:'base',kind:'ellipse',parent:'assembly',box:[.5,.5,.6,.5],fill:'#2962ff'},
 {id:'arm',kind:'rect',parent:'assembly',box:[.75,.5,.25,.08],fill:'#ff6600',pivot:[0,.5],motion:[[0,0,0,0,1],[.5,0,0,60,1],[1,0,0,0,1]]},
 {id:'accent',kind:'ellipse',parent:'assembly',box:[.3,.3,.1,.1],fill:'#123456'},
 {id:'reflection',mirrorOf:'accent',axis:'x'},
 {id:'curve',kind:'curve',parent:'assembly',box:[.5,.7,.5,.2],fill:'none',stroke:'#222222',points:[[0,.5],[.5,0],[1,.5]],smooth:true},
]};
const point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
test('parent fractions, reflection and brush geometry compile without scene mutation',()=>{
 const before=JSON.stringify(fixture),out=compileProcedural(fixture);assert.equal(JSON.stringify(fixture),before);assert.equal(out.parts,6);assert.equal(out.animations,1);
 const a=out.resolved.find(p=>p.id==='accent'),b=out.resolved.find(p=>p.id==='reflection');assert.equal(a.width,38.400000000000006);
 const left=point(out.worldMatrix(a.id,0),a.width/2,a.height/2),right=point(out.worldMatrix(b.id,0),b.width/2,b.height/2);
 assert.ok(Math.abs(left[0]+right[0]-640)<1e-8);assert.equal(left[1],right[1]);assert.ok(out.svg.includes(' Q '));
});
test('local pivot stays fixed while parent and unrelated parts remain unchanged',()=>{
 const out=compileProcedural(fixture),arm=out.resolved.find(p=>p.id==='arm');
 const a=point(out.worldMatrix('arm',0),0,arm.height/2),b=point(out.worldMatrix('arm',.5),0,arm.height/2);
 assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-8);
 assert.deepEqual(out.worldMatrix('assembly',0),out.worldMatrix('assembly',.5));assert.notDeepEqual(out.worldMatrix('arm',0),out.worldMatrix('arm',.5));
});
test('alignment, sibling layering, parent translation and scaling are deterministic',()=>{
 const scene=structuredClone(fixture);scene.parts[0].motion=[[0,0,0,0,1],[1,.02,0,0,1.1]];
 scene.parts[3].align=['left','top'];scene.parts[3].z=10;
 const out=compileProcedural(scene),accent=out.resolved.find(p=>p.id==='accent');assert.ok(Math.abs(accent.x-384*.04)<1e-8);assert.ok(out.svg.indexOf('id="accent"')>out.svg.indexOf('id="curve"'));
 assert.notDeepEqual(out.worldMatrix('base',0),out.worldMatrix('base',1));
});
test('invalid geometry, references, cycles, animation and unsafe fields reject',()=>{
 const bad=[
  {version:1,parts:[{id:'a',kind:'rect',box:[.5,.5,0,.2],fill:'#000'}]},
  {...fixture,parts:[{...fixture.parts[1],parent:'missing'}]},
  {...fixture,parts:[{...fixture.parts[1],parent:''}]},
  {version:1,parts:[{id:'a',kind:'group',parent:'b',box:[.5,.5,.5,.5]},{id:'b',kind:'group',parent:'a',box:[.5,.5,.5,.5]}]},
  {version:1,parts:[{id:'a',mirrorOf:'b',axis:'x'},{id:'b',mirrorOf:'a',axis:'x'}]},
  {version:1,parts:[{id:'a',kind:'rect',box:[.99,.5,.2,.2],fill:'#000'}]},
  {version:1,parts:[{id:'a',kind:'rect',box:[.5,.5,.95,.1],fill:'#000',motion:[[0,0,0,0,1],[.5,0,0,90,1],[1,0,0,0,1]]}]},
  {version:1,parts:[{id:'a',kind:'curve',box:[.5,.5,.2,.2],points:[[0,0],[0,0]],stroke:'#000'}]},
  {version:1,parts:[{id:'a',kind:'rect',box:[.5,.5,.2,.2],fill:'url(evil)'}]},
  {version:1,parts:[{id:'a',kind:'rect',box:[.5,.5,.2,.2],fill:'#000',motion:[[0,0,0,0,1],[1,0,0,0,1]]}]},
  {version:1,parts:[{...fixture.parts[0],script:'alert(1)'}]},
  {version:1,parts:Array.from({length:25},(_,i)=>({id:'x'+i,kind:'rect',box:[.5,.5,.1,.1],fill:'#000'}))},
 ];for(const scene of bad)assert.throws(()=>compileProcedural(scene),/Procedural:/);
 assert.throws(()=>parseProcedural('{broken'),/complete JSON/);
});
test('short rotation intervals are checked and off-center circles can move',()=>{
 const part={id:'bar',kind:'rect',box:[.5,.5,.95,.1],fill:'#000',motion:[[0,0,0,0,1],[.0002,0,0,180,1],[.0004,0,0,360,1],[1,0,0,360,1]]};
 assert.throws(()=>compileProcedural({version:1,parts:[part]}),/leaves canvas/);
 assert.throws(()=>compileProcedural({version:1,parts:[{...part,motion:[[0,0,0,0,1],[.000001,0,0,10,1],[1,0,0,0,1]]}]}),/invalid motion/);
 const out=compileProcedural({version:1,parts:[{id:'disk',kind:'ellipse',box:[.5,.5,.15,.2],fill:'#000',pivot:[0,0],motion:[[0,0,0,0,1],[1,0,0,90,1]]}]});
 assert.equal(out.animations,1);
});
test('controlled comparison with existing drawing compiler records representations, not model quality',async()=>{
 const old={mode:'draw',version:1,summary:'Assembly',duration:3,parts:[
 {n:'assembly',g:'group',b:[.5,.5,1,.75]},
 {n:'base',g:'ellipse',parent:'assembly',b:[0,0,.6,.375],c:'#2962ff'},
 {n:'arm',g:'rect',parent:'assembly',b:[.25,0,.25,.06],c:'#ff6600'},
 {n:'accent',g:'ellipse',parent:'assembly',b:[-.2,-.15,.1,.075],c:'#123456'},
 {n:'reflection',g:'ellipse',parent:'assembly',b:[.2,-.15,.1,.075],c:'#123456'},
 {n:'curve',g:'path',parent:'assembly',b:[0,.15,.5,.15],c:'transparent',stroke:'#222222',sw:.003,p:[[0,.5],[.5,0],[1,.5]],smooth:true,closed:false}]};
 const start=performance.now();const oldResult=compileDrawing(old,{width:640,height:480});const oldMs=performance.now()-start;
 const t=performance.now();const result=compileProcedural(fixture);const newMs=performance.now()-t;
 const direct='<svg viewBox="0 0 640 480"><ellipse cx="320" cy="240" rx="115.2" ry="72" fill="#2962ff"/><rect x="368" y="228.48" width="96" height="23.04" fill="#ff6600"><animateTransform attributeName="transform" type="rotate" values="0 368 240;60 368 240;0 368 240" dur="3s" repeatCount="indefinite"/></rect><ellipse cx="243.2" cy="182.4" rx="19.2" ry="14.4" fill="#123456"/><ellipse cx="396.8" cy="182.4" rx="19.2" ry="14.4" fill="#123456"/><path d="M224 297.6 Q320 268.8 368 283.2 L416 297.6" fill="none" stroke="#222222" stroke-width="1.152"/></svg>';
 await mkdir('docs/ai-audit/artifacts/phase4',{recursive:true});
 await writeFile('docs/ai-audit/artifacts/phase4/fixture.json',JSON.stringify(fixture,null,2));
 await writeFile('docs/ai-audit/artifacts/phase4/direct.svg',direct);
 await writeFile('docs/ai-audit/artifacts/phase4/old-plan.json',JSON.stringify(oldResult));
 await writeFile('docs/ai-audit/artifacts/phase4/comparison.json',JSON.stringify({nativeInputChars:JSON.stringify(old).length,proceduralInputChars:JSON.stringify(fixture).length,directSvgChars:direct.length,compiledSvgChars:result.svg.length,nativeCompileMs:oldMs,proceduralCompileMs:newMs,nativeOperations:oldResult.operations.length,proceduralParts:result.parts,promptChars:PROCEDURAL_PROMPT.length,schemaChars:JSON.stringify(PROCEDURAL_SCHEMA).length,note:'Hand-authored fixture. Native comparison static; SVG/procedural include local arm rotation. Character counts are not tokens or equivalent live model outputs. No inference/quality/speed superiority claim.'},null,2));
});

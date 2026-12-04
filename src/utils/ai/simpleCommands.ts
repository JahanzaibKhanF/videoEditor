import { EDIT_ACTIONS, FIELD_SCHEMAS, applyPlan, type EditorDocument, type EditorPlan } from "./editorPlan";
import { routeIntent } from "./intentRouting";
import { measureTextBlock } from "../measureText";
import type { DirectorInput } from './editorProtocol';
import type { TextLayout } from './textLayout';

type Layer = 'video'|'image'|'text'|'shape'|'brush'|'blur'|'audio';
const collections = {video:'clips',image:'images',text:'texts',shape:'shapes',brush:'brushes',blur:'blurs',audio:'audio'} as const;
type Row = Record<string, unknown> & {id:string};
const colors:Record<string,string>={red:'#FF0000',green:'#008000',blue:'#0000FF',white:'#FFFFFF',black:'#000000',yellow:'#FFFF00',orange:'#FFA500',purple:'#800080',pink:'#FFC0CB'};
const subject='((?:the )?(?:selected )?(?:video|clip|text|title|image|shape|brush|blur|audio(?: track)?|layer)(?: \\d+)?|it|its)';
const number='(\\d+(?:\\.\\d+)?)';
export type SimpleCommand = {subject:string} & (
 {kind:'mute';value:boolean}|{kind:'resize';factor:number;relative:boolean;pixels?:number;specified:boolean}|
 {kind:'color';value:string}|{kind:'style';field:'isBold'|'isItalic'|'isUnderline';value:boolean}|
 {kind:'position';anchor:TextLayout['anchor']}|{kind:'trim';start:number;end:number});
/** A closed, full-sentence grammar, not a keyword trigger. Unconsumed words,
 * clauses, negation, creative content and unsupported units always go to the LLM. */
export function parseSimpleCommand(prompt:string):SimpleCommand|null {
 const s=prompt.trim().toLowerCase().replace(/^(?:(?:can|could|would) you )?(?:please )?(?:now )?/,'').replace(/[.!]$/,'').replace(/\s+/g,' ');
 const match=(body:string)=>new RegExp(`^(?:${body})$`).exec(s);
 let m=match(`(mute|unmute) ${subject}`);if(m)return {kind:'mute',subject:m[2],value:m[1]==='mute'};
 m=match(`(?:make|resize) ${subject} (bigger|larger|smaller)(?: by ${number}%)?`);
 if(m)return {kind:'resize',subject:m[1],factor:1+(m[2]==='smaller'?-1:1)*(m[3]?Number(m[3])/100:.25),relative:true,specified:!!m[3]};
 m=match(`set (?:the )?font size of ${subject} to ${number}(?: ?px| pixels)?`);
 if(m)return {kind:'resize',subject:m[1],pixels:Number(m[2]),factor:1,relative:false,specified:true};
 m=match(`resize ${subject} to ${number}(?: ?px| pixels)`);
 if(m)return {kind:'resize',subject:m[1],pixels:Number(m[2]),factor:1,relative:false,specified:true};
 m=match(`scale ${subject} to ${number}%`);
 if(m)return {kind:'resize',subject:m[1],factor:Number(m[2])/100,relative:false,specified:true};
 m=match(`(?:make ${subject}|(?:change|set) ${subject}(?:'s)? (?:color|colour) to) (#[a-f0-9]{3}|#[a-f0-9]{6}|${Object.keys(colors).join('|')})`);
 if(m)return {kind:'color',subject:m[1]??m[2],value:colors[m[3]]??m[3].toUpperCase()};
 m=match(`make ${subject} (bold|italic|underlined|not bold|not italic|not underlined)`);
 if(m){const style=m[2].replace('not ','');return {kind:'style',subject:m[1],field:style==='bold'?'isBold':style==='italic'?'isItalic':'isUnderline',value:!m[2].startsWith('not ')};}
 m=match(`(?:move|position) ${subject} (?:to|at) (?:the )?(top(?: left| center| right)?|bottom(?: left| center| right)?|center(?: left| right)?|left|right)(?: of (?:the )?(?:canvas|composition))?`);
 if(m){const aliases:Record<string,string>={top:'top-center',bottom:'bottom-center',left:'center-left',right:'center-right'};return {kind:'position',subject:m[1],anchor:(aliases[m[2]]??m[2].replace(' ','-')) as TextLayout['anchor']};}
 m=match(`trim ${subject} from ${number} to ${number} (?:seconds|second|s)(?: of (?:the )?source)?`);
 if(m)return {kind:'trim',subject:m[1],start:Number(m[2]),end:Number(m[3])};
 return null;
}
function rows(doc:EditorDocument,layer:Layer):Row[]{return doc[collections[layer]] as unknown as Row[];}
function target(command:SimpleCommand,input:DirectorInput,doc:EditorDocument):{layer:Layer;row:Row}|null {
 const s=command.subject.replace(/^the /,'');
 const kind=s.match(/\b(video|clip|text|title|image|shape|brush|blur|audio)\b/)?.[1];
 const layer=(kind==='clip'?'video':kind==='title'?'text':kind) as Layer|undefined;
 let all=(Object.keys(collections) as Layer[]).filter(l=>!layer||l===layer).flatMap(l=>rows(doc,l).map(row=>({layer:l,row})));
 const numbered=/\d+$/.test(s);
 if(numbered){const label=s.replace(/^selected /,'').replace(/^clip /,'video ').replace(/^title /,'text ');all=all.filter(t=>(input.scene[t.layer]??[]).some(r=>r.id===t.row.id&&String(r.label).toLowerCase()===label));}
 else if(input.references?.length && (!layer||input.references.some(r=>r.layer===layer)))all=all.filter(t=>input.references!.some(r=>r.id===t.row.id&&r.layer===t.layer));
 else if(/\bselected\b/.test(s)||s==='it'||s==='its')all=all.filter(t=>input.selectedIds.includes(t.row.id));
 else {const selected=all.filter(t=>input.selectedIds.includes(t.row.id));if(selected.length)all=selected;}
 // A video plus its linked audio is a single visible subject only when selection says video.
 return all.length===1?all[0]:null;
}
const finite=(row:Row,key:string,fallback:number)=>typeof row[key]==='number'?row[key] as number:fallback;
const staticGeometry=(row:Row)=>!(row.animation&&row.animation!=='none') && !((row.keyframes??[]) as {prop:string}[]).some(t=>t.prop!=='opacity') && !(row.rotation as number) && !(row.curve as number);
function equal(a:unknown,b:unknown):boolean {
 if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<1e-6;
 // Color case and short hexadecimal notation are visually equivalent.
 const canonical=(v:unknown)=>typeof v==='string'&&/^#[a-f0-9]{3}(?:[a-f0-9]{3})?$/i.test(v)
  ? (v.length===4?'#'+[...v.slice(1)].map(c=>c+c).join(''):v).toUpperCase():v;
 return canonical(a)===canonical(b);
}
type Check={layer:Layer;id:string;field:string;value:unknown};
export type SimpleResult = {kind:'fallback';reason:string}|{kind:'ready';plan:EditorPlan;checks:Check[];command:SimpleCommand;route:string};

/** Compile to registered native actions only; no state mutation or separate renderer. */
export function compileSimpleCommand(input:DirectorInput,doc:EditorDocument):SimpleResult {
 const command=parseSimpleCommand(input.prompt);
 if(!command)return {kind:'fallback',reason:'Request is outside the complete simple-command grammar.'};
 const route=routeIntent(input),found=target(command,input,doc);
 if(!found)return {kind:'fallback',reason:'No unique current layer reference.'};
 const {layer,row}=found;let values:Record<string,unknown>={},layout:TextLayout|undefined;
 const checks:Check[]=[];const check=(field:string,value:unknown)=>checks.push({layer,id:row.id,field,value});
 const op:EditorPlan['operations'][number]={action:'update',layer,targetId:row.id};
 if(command.kind==='mute'){
  if(!['video','audio'].includes(layer))return {kind:'fallback',reason:'Target has no supported audio control.'};
  values.muted=command.value;check('muted',command.value);
  if(layer==='video')for(const a of doc.audio.filter(a=>a.clipId===row.id))checks.push({layer:'audio',id:a.id,field:'muted',value:command.value});
 }else if(command.kind==='trim'){
  if(layer!=='video')return {kind:'fallback',reason:'Trimming requires a video.'};
  Object.assign(op,{action:'trim',sourceStart:command.start,sourceEnd:command.end});
  check('startTime',command.start);check('endTime',command.end);check('startPosition',row.startPosition);
 }else if(command.kind==='color'){
  const field=layer==='text'?'textColor':layer==='shape'?'fill':layer==='brush'?'color':undefined;
  if(!field)return {kind:'fallback',reason:'Color change needs provider interpretation for this layer.'};
  values[field]=command.value;check(field,command.value);
  if(layer==='text'){values.fillMode='solid';check('fillMode','solid');}
 }else if(command.kind==='style'){
  if(layer!=='text')return {kind:'fallback',reason:'Text styling requires text.'};
  values[command.field]=command.value;check(command.field,command.value);
 }else{
  if(!staticGeometry(row)||layer==='audio'||(layer==='video'&&doc.effects.some(effect=>effect.clipId===row.id)))return {kind:'fallback',reason:'Animated, rotated or curved geometry needs provider interpretation.'};
  if(command.kind==='resize'){
   if(command.factor<=0)throw Error('Size must be positive. Nothing was applied.');
   if(layer==='text'){
    if(command.pixels===undefined&&!command.relative)return {kind:'fallback',reason:'Use a pixel font size or relative text resizing.'};
    const size=command.pixels??finite(row,'fontSize',64)*command.factor;values.fontSize=size;check('fontSize',size);
    // Match the shared compositor's font and wrapping; keep the current top-left.
    const ratio=size/finite(row,'fontSize',64);values.width=finite(row,'width',200)*ratio;
   }else if(command.pixels!==undefined)return {kind:'fallback',reason:'Pixel resizing of non-text needs width/height interpretation.'};
   else if(layer==='video'){values.scale=command.factor*(command.relative?finite(row,'scale',1):1);check('scale',values.scale);}
   else if(layer==='image'){for(const key of ['scaleX','scaleY']){values[key]=command.factor*(command.relative?finite(row,key,1):1);check(key,values[key]);}}
   else if(command.relative){for(const key of ['width','height']){values[key]=finite(row,key,0)*command.factor;check(key,values[key]);}}
   else return {kind:'fallback',reason:'Absolute scale is unsupported on this layer.'};
  }else if(command.kind==='position'){
   if(layer==='text'){
    layout={relativeTo:'canvas',anchor:command.anchor};
    values={fontSize:row.fontSize,width:row.width,startTime:row.startTime,endTime:row.endTime};
   }else{
    const w=finite(row,'width',input.canvas.width)*finite(row,layer==='video'?'scale':'scaleX',1),h=finite(row,'height',input.canvas.height)*finite(row,layer==='video'?'scale':'scaleY',1);
    const margin=Math.min(input.canvas.width,input.canvas.height)*.05;
    const x=command.anchor.endsWith('left')?margin:command.anchor.endsWith('right')?input.canvas.width-margin-w:(input.canvas.width-w)/2;
    const y=command.anchor.startsWith('top')?margin:command.anchor.startsWith('bottom')?input.canvas.height-margin-h:(input.canvas.height-h)/2;
    const xkey=layer==='image'?'imageX':'x',ykey=layer==='image'?'imageY':'y';values[xkey]=x;values[ykey]=y;check(xkey,x);check(ykey,y);
   }
  }
 }
 // Shared text metrics update the overlay box as well as the rendered glyph size.
 if(layer==='text'&&(command.kind==='resize'||command.kind==='style'||command.kind==='position')){
  const text={...row,...values};
  const measured=measureTextBlock(String(text.text),Number(text.fontSize),String(text.fontFamily),Number(text.lineHeight??1.2),Number(text.width),!!text.isBold,!!text.isItalic);
  if(measured.overflow)throw Error('The text cannot fit this box at the requested size. Nothing was applied.');
  values.height=measured.height;
 }
 if(op.action==='update'){
  if(!EDIT_ACTIONS.update.layers.includes(layer)||Object.keys(values).some(k=>!FIELD_SCHEMAS[layer]?.[k]))return {kind:'fallback',reason:'Requested property is not registered for this layer.'};
  op.values=values;if(layout)op.layout=layout;
 }
 const summary=command.kind==='resize'&&command.relative&&!command.specified?'Resized by 25%.':'Applied the requested '+command.kind+' change.';
 const plan:EditorPlan={version:1,summary,operations:[op]};
 // Native validation also checks trim windows, scale limits, linked media and timing.
 const next=applyPlan(doc,plan,input.canvas);
 if(command.kind==='position'&&layer==='text'){const t=next.texts.find(t=>t.id===row.id)!;check('textX',t.textX);check('textY',t.textY);check('textAlign',t.textAlign);}
 if(['resize','position'].includes(command.kind)){
  const r=rows(next,layer).find(r=>r.id===row.id)!;
  const x=finite(r,layer==='text'?'textX':layer==='image'?'imageX':'x',0),y=finite(r,layer==='text'?'textY':layer==='image'?'imageY':'y',0);
  const w=finite(r,'width',input.canvas.width)*finite(r,layer==='video'?'scale':'scaleX',1),h=finite(r,'height',input.canvas.height)*finite(r,layer==='video'?'scale':'scaleY',1);
  if(x<0||y<0||x+w>input.canvas.width+.01||y+h>input.canvas.height+.01)throw Error('This size or position would leave the Canvas. Nothing was applied. Specify a smaller size or a different position.');
 }
 return {kind:'ready',plan,checks,command,route:route.mode};
}
function effective(row:Row,field:string){if(['muted','isBold','isItalic','isUnderline'].includes(field))return row[field]??false;if(field==='fillMode')return row[field]??'solid';return row[field];}
export function simpleSatisfied(result:Extract<SimpleResult,{kind:'ready'}>,doc:EditorDocument):boolean {
 return result.checks.length>0&&result.checks.every(c=>{const row=rows(doc,c.layer).find(r=>r.id===c.id);return !!row&&equal(effective(row,c.field),c.value);});
}
export function assertSimpleResult(result:Extract<SimpleResult,{kind:'ready'}>,after:EditorDocument){
 if(!simpleSatisfied(result,after))throw Error('The requested properties did not change as intended. Nothing was applied.');
}
/** Also checks model plans: mentioning the correct target or changing its width is
 * not evidence that a relative text-size request was satisfied. */
export function assertSimpleOutcome(input:DirectorInput,before:EditorDocument,after:EditorDocument):void {
 const command=parseSimpleCommand(input.prompt);if(!command)return;
 // A narrow property check is not a second interpretation engine. In provider
 // mode, a standalone pronoun can use the latest unambiguous current reference.
 let checkedInput=input;
 if (/^(it|its)$/.test(command.subject) && input.conversation?.length) {
  const recent=input.conversation.at(-1)!.refs;
  checkedInput={...input,references:recent.length===1&&recent[0].available?recent:[],selectedIds:[]};
 }
 const found=target(command,checkedInput,before);if(!found)return;
 const {layer,row}=found,next=rows(after,layer).find(r=>r.id===row.id);if(!next)throw Error('The requested layer was removed instead of edited. Nothing was applied.');
 if(command.kind==='resize'&&command.relative){
  const fields=layer==='text'?['fontSize']:layer==='video'?['scale']:layer==='image'?['scaleX','scaleY']:['width','height'];
  const grows=command.factor>1;
  if(!fields.every(f=>command.specified?equal(finite(next,f,1),finite(row,f,1)*command.factor):grows?finite(next,f,1)>finite(row,f,1):finite(next,f,1)<finite(row,f,1)))throw Error('Incomplete edit: the requested size change was not made. Nothing was applied.');
  return;
 }
 // Do not enforce shortcut-specific margins, 25% defaults, static geometry or
 // proportional box sizing on provider plans. Those are optimization policies.
 const matches=(field:string,value:unknown)=>equal(effective(next,field),value);
 let satisfied=true;
 if(command.kind==='resize') {
  if(layer==='text'&&command.pixels!==undefined)satisfied=matches('fontSize',command.pixels);
  else if(layer==='video'&&command.pixels===undefined)satisfied=matches('scale',command.factor);
  else if(layer==='image'&&command.pixels===undefined)satisfied=matches('scaleX',command.factor)&&matches('scaleY',command.factor);
 }else if(command.kind==='style'&&layer==='text')satisfied=matches(command.field,command.value);
 else if(command.kind==='mute'&&(layer==='video'||layer==='audio'))satisfied=matches('muted',command.value)&&(layer!=='video'||after.audio.filter(a=>a.clipId===row.id).every(a=>(a.muted??false)===command.value));
 else if(command.kind==='trim'&&layer==='video')satisfied=matches('startTime',command.start)&&matches('endTime',command.end)&&matches('startPosition',row.startPosition);
 else if(command.kind==='color') {
  const field=layer==='text'?'textColor':layer==='shape'?'fill':layer==='brush'?'color':undefined;
  if(field)satisfied=matches(field,command.value)&&(layer!=='text'||matches('fillMode','solid'));
 }
 if(!satisfied)throw Error('The requested properties did not change as intended. Nothing was applied.');
}

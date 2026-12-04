import { createProvider, selection, publicError, ProviderError } from '../../../../src/server/ai/providers';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const SYSTEM = 'Output only compact SVG: xmlns="http://www.w3.org/2000/svg", viewBox="0 0 640 480". Compose one coherent illustration inside that box with margins and consistent proportions; place related parts together and draw back-to-front. Prefer circles, ellipses, rects, lines and short M/L/Q/C paths over many coordinates. Allowed: svg,g,path,rect,circle,ellipse,line,polygon,polyline,text,tspan,animate,animateTransform. Use presentation attributes. No prose, markdown, comments, style, scripts, events, URLs, href/xlink, images or defs. For requested motion nest animate or animateTransform directly INSIDE the specific moving part or subgroup, not the whole subject unless requested. rotate values use angle cx cy around that part; isolate multiple transforms with nested groups. dur 0.1s–60s; repeatCount may be indefinite. Keep the drawing simple and readable, below 400 elements/32 animations. Output all closing tags.';
export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development') return new Response('Local experiment is development-only.', {status:404});
  const url = new URL(request.url), origin = request.headers.get('origin');
  if (!['localhost','127.0.0.1','[::1]'].includes(url.hostname) || (origin && origin !== url.origin)) return new Response('Use localhost.', {status:403});
  const started = performance.now();
  let client: ReturnType<typeof createProvider> | undefined;
  try {
    const body = await request.text();
    if (body.length > 6000) throw new ProviderError('input','Request too large.',413);
    const {prompt,model,provider} = JSON.parse(body);
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 3000 || typeof model !== 'string' || model.length > 200) throw new ProviderError('input','Enter a prompt and select an available model.',400);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(180000)]);
    const chosen=selection(model,provider);
    client=createProvider(chosen.provider,signal);
    await client.validate(chosen.model);
    const response=client.generate({model:chosen.model,messages:[{role:'system',content:SYSTEM},{role:'user',content:prompt}],maxTokens:2048,contextSize:4096});
    let raw = '';
    for await (const chunk of response) {
      if(chunk.type==='delta')raw+=chunk.text;
      if (raw.length > 64000) throw new ProviderError('size','Response exceeded 64 KB.');
      if (chunk.type==='finish') return Response.json({raw, truncated:chunk.truncated,diagnostics:{provider:chosen.provider,model:chosen.model,promptChars:SYSTEM.length+prompt.length,...chunk.usage,totalMs:performance.now()-started,promptTokens:chunk.usage.inputTokens,generatedTokens:chunk.usage.outputTokens}}, {headers:{'Cache-Control':'no-store'}});
    }
    throw new ProviderError('incomplete','Model stream ended without a complete response.');
  } catch(error) {
    const safe=error instanceof SyntaxError?new ProviderError('input','Invalid request JSON.',400):publicError(error);
    return Response.json({error:safe.message,code:safe.code,totalMs:performance.now()-started},{status:safe.status});
  } finally { client?.abort(); }
}

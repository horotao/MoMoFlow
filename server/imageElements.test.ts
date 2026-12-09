import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createImageElementsMiddleware } from './imageElements.ts';

test('element detection sends one JPEG to Luna with a strict schema and validates the returned boxes', async t => {
  const boxes = [{label:'橘子',x_min:10,y_min:20,x_max:500,y_max:700}];
  const input = new Uint8Array([255,216,255,217]);
  let calls = 0;
  const middleware = createImageElementsMiddleware('test-key', async (url, init) => {
    calls++;
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model,'gpt-6-luna');
    assert.equal(body.text.format.strict,true);
    assert.equal(body.input[0].content[1].image_url,'data:image/jpeg;base64,'+Buffer.from(input).toString('base64'));
    return Response.json({status:'completed',model:body.model,output:[{content:[{type:'output_text',text:JSON.stringify({boxes})}]}]});
  });
  const server = createServer((req,res)=>{void middleware(req,res,()=>res.end());});
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const post = (body: Uint8Array<ArrayBuffer>) => fetch('http://127.0.0.1:'+address.port+'/api/image-elements',{method:'POST',headers:{'Content-Type':'image/jpeg'},body});
  assert.equal((await post(new Uint8Array([0,1]))).status,400);
  const ok = await post(input);
  assert.equal(ok.status,200);
  assert.deepEqual((await ok.json()).boxes,boxes);
  boxes[0].x_max=5;
  assert.equal((await post(input)).status,502);
  assert.equal(calls,2);
});

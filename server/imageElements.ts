import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readErrorDiagnostic, trusted } from './providerDiagnostics.ts';
import { providerConnection } from './apiCredentials.ts';
import { textBilling } from '../src/nodes/textPricing.ts';
import { parseDetection } from '../src/components/image-element-editor/detection.ts';

const coordinate = { type: 'integer', minimum: 0, maximum: 1000 };
const properties = { label: { type: 'string' }, x_min: coordinate, y_min: coordinate, x_max: coordinate, y_max: coordinate };
const schema = { type: 'object', additionalProperties: false, required: ['boxes'], properties: {
  boxes: { type: 'array', items: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } },
} };
const prompt = [
  'Inspect the foreground, middle distance, and background. Box recognizable individual objects and distinct scene elements at every depth, including distant objects and fixed features even when unrelated to the main subject. Size or distance alone is not a reason to skip a recognizable object. Skip undifferentiated surfaces or textures that have no distinct boundary.',
  'Include an attached part only when it is visually prominent and makes sense as a separate editing target, such as an individually recognizable leaf. Stop at that level. Omit minor anatomy, fruit cores, segments, thin stems, surface details and shadows.',
  'Use one tight axis-aligned rectangle per visible instance. Keep neighboring objects or prominent leaves separate; omit ambiguous fragments and do not infer hidden items.',
  'Use consistent concise Chinese category names. Coordinates are integers from 0 to 1000 normalized independently by width and height, origin top left. Return empty boxes if no items are identifiable.',
].join(' ');

export function createImageElementsMiddleware(defaultKey: string, providerFetch: typeof fetch = fetch) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      if (req.url?.split('?')[0] !== '/api/image-elements') return next();
      function send(status: number, value: unknown) {
        res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(value));
      }
      if (!trusted(req)) return send(403, { error: 'Host or Origin not allowed' });
      if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
      if (req.headers['content-type'] !== 'image/jpeg') return send(415, { error: '仅支持 JPEG 图片。' });
      let connection;
      try { connection = providerConnection(req,'openai',defaultKey,providerFetch); }
      catch { return send(400, { error: 'OpenAI API 配置无效。' }); }
      const {apiKey:key, baseUrl} = connection;
      if (!key) return send(503, { error: '请配置 OpenAI API Key。' });
      try {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 8 * 1024 * 1024) return send(413, { error: '图片过大。' });
          chunks.push(Buffer.from(chunk));
        }
        const bytes = Buffer.concat(chunks);
        if (bytes[0] !== 255 || bytes[1] !== 216) return send(400, { error: '图片格式无效。' });
        const model = 'gpt-6-luna';
        const response = await connection.fetch(baseUrl+'/responses', {
          redirect: 'error',
          method: 'POST', signal: AbortSignal.timeout(180000),
          headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, store: false,
            input: [{ role: 'user', content: [{ type: 'input_text', text: prompt },
              { type: 'input_image', detail: 'high', image_url: 'data:image/jpeg;base64,' + bytes.toString('base64') }] }],
            text: { format: { type: 'json_schema', name: 'object_boxes', strict: true, schema } } }),
        });
        if (!response.ok) {
          const details = await readErrorDiagnostic(response, key);
          return send(502, { error: details.message ?? 'OpenAI 请求失败（' + response.status + '）。' });
        }
        const data = await response.json();
        const output = data.output?.flatMap((item: { content?: { type: string; text?: string }[] }) => item.content ?? [])
          .find((part: { type: string }) => part.type === 'output_text');
        if (data.status !== 'completed' || !output?.text) return send(502, { error: '模型未返回完整检测结果。' });
        send(200, { ...parseDetection(JSON.parse(output.text)), model: data.model,
          ...textBilling(model, data, false, baseUrl) });
      } catch {
        send(502, { error: '识别未完成，请检查连接后重试。' });
      }
  };
}

export function imageElementsPlugin(key: string): Plugin {
  const middleware = createImageElementsMiddleware(key);
  return { name: 'image-elements', configureServer(server) { server.middlewares.use(middleware); }, configurePreviewServer(server) { server.middlewares.use(middleware); } };
}

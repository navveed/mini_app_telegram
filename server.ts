import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client using free-tier-capable models (gemini-helium, gemini-3.5-flash-lite).
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'کلید API در تنظیمات سرور پیکربندی نشده است. لطفاً آن را در بخش Secrets بررسی کنید.',
    });
    return false;
  }
  return true;
}

function handleGeminiError(res: Response, err: unknown, fallbackMessage: string): void {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('API_KEY_INVALID') || message.includes('401') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
    res.status(401).json({
      error: 'دسترسی به سرویس هوشمند انجام نشد. لطفاً کلید API را در بخش Settings > Secrets بررسی کنید.',
    });
    return;
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    res.status(429).json({
      error: 'سقف درخواست‌های لحظه‌ای پر شده است. لطفاً چند لحظه دیگر دوباره تلاش کنید.',
    });
    return;
  }
  console.error('[Gemini API error]:', message);
  res.status(502).json({ error: fallbackMessage });
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1) Multimodal Image Analysis using free-tier gemini-helium
  app.post('/api/ai/analyze-image', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    try {
      const { imageBase64, mimeType } = req.body ?? {};
      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({ error: 'تصویر معتبری ارسال نشده است.' });
        return;
      }
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
      const safeMime = typeof mimeType === 'string' && allowedMimes.includes(mimeType) ? mimeType : 'image/jpeg';
      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

      if (cleanBase64.length > 5_500_000) {
        res.status(413).json({ error: 'حجم تصویر بسیار زیاد است. لطفاً تصویر کوچک‌تری انتخاب کنید.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'تو یک دستیار تحریریه وبلاگ فارسی با سبک رترو پیکسلی هستی. تصویر را با دقت تحلیل کن و فقط JSON معتبر فارسی برگردان.',
        input: [
          { type: 'image', mime_type: safeMime, data: cleanBase64 },
          {
            type: 'text',
            text: 'این تصویر را برای یک پست وبلاگ شخصی فارسی تحلیل کن و عنوان پیشنهادی، خلاصه کوتاه ۲ جمله‌ای، متن جایگزین (alt) و ۴ هشتگ فارسی مناسب ارائه بده.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              summary: { type: 'string' },
              altText: { type: 'string' },
              tags: { type: 'array', items: { type: 'string' } },
            },
            required: ['title', 'summary', 'altText', 'tags'],
          },
        },
        generation_config: { thinking_level: 'low' },
      });

      const parsed = safeJsonParse<{
        title: string;
        summary: string;
        altText: string;
        tags: string[];
      }>(interaction.output_text, {
        title: '',
        summary: '',
        altText: '',
        tags: [],
      });

      if (!parsed.summary && !parsed.title) {
        res.status(502).json({ error: 'پاسخ قابل‌خواندنی از تحلیل تصویر دریافت نشد.' });
        return;
      }

      res.json({
        title: String(parsed.title || '').slice(0, 120),
        summary: String(parsed.summary || '').slice(0, 500),
        altText: String(parsed.altText || '').slice(0, 200),
        tags: Array.isArray(parsed.tags)
          ? parsed.tags.map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean).slice(0, 6)
          : [],
      });
    } catch (err) {
      handleGeminiError(res, err, 'تحلیل تصویر با خطا مواجه شد. لطفاً دوباره تلاش کنید.');
    }
  });

  // 2) Smart Persian Writing Assistant (summarize, polish, expand, tags)
  app.post('/api/ai/assist-post', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    try {
      const { mode, title, content } = req.body ?? {};
      const safeTitle = typeof title === 'string' ? title.slice(0, 200) : '';
      const safeContent = typeof content === 'string' ? content.slice(0, 8000) : '';

      if (!safeTitle.trim() && !safeContent.trim()) {
        res.status(400).json({ error: 'لطفاً ابتدا عنوان یا بخشی از متن را وارد کنید.' });
        return;
      }

      const validModes = ['summarize', 'polish', 'tags', 'outline'] as const;
      const selectedMode = validModes.includes(mode) ? mode : 'summarize';

      if (selectedMode === 'tags') {
        const interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          store: false,
          system_instruction: 'فقط ۴ تا ۵ هشتگ کوتاه فارسی (بدون علامت #) مرتبط با متن وبلاگ برگردان.',
          input: `عنوان: ${safeTitle}\nمتن: ${safeContent}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                tags: { type: 'array', items: { type: 'string' } },
              },
              required: ['tags'],
            },
          },
          generation_config: { thinking_level: 'minimal' },
        });
        const parsed = safeJsonParse<{ tags: string[] }>(interaction.output_text, { tags: [] });
        res.json({
          tags: Array.isArray(parsed.tags)
            ? parsed.tags.map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean).slice(0, 6)
            : [],
        });
        return;
      }

      const promptByMode: Record<Exclude<typeof selectedMode, 'tags'>, string> = {
        summarize: `این مقاله فارسی را در ۳ نکته کوتاه، صمیمی و دقیق برای خوانندگان موبایل خلاصه کن:\n\nعنوان: ${safeTitle}\n${safeContent}`,
        polish: `این متن وبلاگ فارسی را بدون تغییر لحن شخصی و صمیمی آن، ویرایش نگارشی و روان‌تر کن. فقط متن ویرایش‌شده را بنویس:\n\nعنوان: ${safeTitle}\n${safeContent}`,
        outline: `بر اساس این موضوع یا یادداشت، یک پیش‌نویس ساختاریافته کوتاه (۲ پاراگراف روان + یک نقل‌قول کوتاه) به فارسی برای وبلاگ شخصی رترو پیکسلی بنویس:\n\nعنوان: ${safeTitle}\n${safeContent}`,
      };

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'تو سردبیر یک وبلاگ شخصی فارسی درباره فناوری، هنر پیکسلی و زندگی دیجیتال هستی. روان، طبیعی، بی‌تکلف و به زبان فارسی معیار بنویس.',
        input: promptByMode[selectedMode],
        generation_config: { thinking_level: 'low' },
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'پاسخی از دستیار هوشمند دریافت نشد.' });
        return;
      }

      res.json({ text });
    } catch (err) {
      handleGeminiError(res, err, 'پردازش هوشمند متن با خطا مواجه شد.');
    }
  });

  // 3) Live Web Search Grounding using gemini-helium + google_search
  app.post('/api/ai/web-search', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    try {
      const { query } = req.body ?? {};
      if (typeof query !== 'string' || query.trim().length < 2) {
        res.status(400).json({ error: 'لطفاً عبارت جستجو را وارد کنید.' });
        return;
      }
      const safeQuery = query.trim().slice(0, 300);

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'به زبان فارسی کوتاه، دقیق و خواندنی به پرسش کاربر پاسخ بده و خلاصه اطلاعات به‌روز وب را بنویس.',
        input: safeQuery,
        tools: [{ type: 'google_search' }],
      });

      const answer = interaction.output_text?.trim() || '';
      const sources: Array<{ url: string; title: string }> = [];
      const seenUrls = new Set<string>();

      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                  try {
                    const parsed = new URL(ann.url);
                    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                      seenUrls.add(ann.url);
                      sources.push({
                        url: parsed.toString(),
                        title: ann.title || parsed.hostname,
                      });
                    }
                  } catch {
                    // Skip malformed URLs
                  }
                }
              }
            }
          }
        }
      }

      if (!answer) {
        res.status(502).json({ error: 'نتیجه‌ای از جستجوی زنده وب دریافت نشد.' });
        return;
      }

      res.json({ answer, sources: sources.slice(0, 6) });
    } catch (err) {
      handleGeminiError(res, err, 'جستجوی زنده وب با خطا مواجه شد.');
    }
  });

  // 4) Editable Layered Pixel SVG Generator (using free-tier gemini-helium)
  app.post('/api/ai/generate-svg', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;
    try {
      const { prompt, headline, palette } = req.body ?? {};
      const safePrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 400) : '';
      const safeHeadline = typeof headline === 'string' ? headline.trim().slice(0, 60) : '';
      const safePalette = typeof palette === 'string' ? palette.trim().slice(0, 60) : 'warm retro parchment';

      if (!safePrompt) {
        res.status(400).json({ error: 'لطفاً توصیف کوتاه تصویر پیکسلی را بنویسید.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You create crisp, clean 8-bit retro pixel-art SVG illustrations strictly for blog covers. ' +
          'Return ONLY raw <svg> markup starting with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"> and ending with </svg>. ' +
          'No markdown fences, no scripts, no foreignObject, no external URLs, no event handlers. ' +
          'Organize the artwork into 4 named <g> layers with Persian data-label attributes: ' +
          '<g id="layer-bg" data-label="پس‌زمینه">, <g id="layer-scene" data-label="صحنه اصلی">, ' +
          '<g id="layer-details" data-label="جزئیات پیکسلی">, <g id="layer-text" data-label="متن کاور">. ' +
          'Use crisp rectangular pixel shapes (<rect>, <polygon>, <path>), shape-rendering="crispEdges", and cohesive colors.',
        input: `Subject: ${safePrompt}\nColor mood: ${safePalette}\nCover headline text to place inside #layer-text: ${safeHeadline || 'وقایع‌نگاری پانک'}`,
        generation_config: { thinking_level: 'low' },
      });

      const raw = (interaction.output_text || '').trim();
      const cleaned = raw
        .replace(/^```(?:svg|xml|html)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      const startIdx = cleaned.indexOf('<svg');
      const endIdx = cleaned.lastIndexOf('</svg>');
      if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
        res.status(502).json({ error: 'ساختار SVG معتبری تولید نشد. لطفاً دوباره امتحان کنید.' });
        return;
      }

      const svg = cleaned.slice(startIdx, endIdx + 6);
      res.json({ svg });
    } catch (err) {
      handleGeminiError(res, err, 'تولید کاور لایه‌باز SVG با خطا مواجه شد.');
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Punk Blog server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const supabaseStubUrl = 'data:text/javascript,export%20const%20supabase%20=%20null;';
const holidayServicePath = path.resolve(__dirname, '../src/services/holidayService.js');
const holidayServiceUrl = pathToFileURL(holidayServicePath).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient') {
      return { url: supabaseStubUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === holidayServiceUrl) {
      const source = fs
        .readFileSync(holidayServicePath, 'utf8')
        .replaceAll('import.meta.env', '({ VITE_GEMINI_API_KEY: "test-key" })');
      return { format: 'module', source, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { tagHolidaysWithGemini } = await import(holidayServiceUrl);

test('tagHolidaysWithGemini includes sight in prompt and fallback affected_categories', async () => {
  const originalFetch = globalThis.fetch;
  let capturedPrompt = '';

  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    capturedPrompt = body.contents[0].parts[0].text;
    return {
      ok: true,
      async json() {
        return {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify([
                      {
                        holiday_date: '2026-10-20',
                        holiday_name: 'Autumn Festival',
                        crowd_boost: 40,
                      },
                    ]),
                  },
                ],
              },
            },
          ],
        };
      },
    };
  };

  try {
    const rows = await tagHolidaysWithGemini(
      [{ date: { iso: '2026-10-20' }, name: 'Autumn Festival', type: ['Festival'] }],
      'TestState',
      2026
    );

    assert.match(capturedPrompt, /"sight"/);
    assert.equal(rows.length, 1);
    assert.ok(rows[0].affected_categories.includes('sight'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

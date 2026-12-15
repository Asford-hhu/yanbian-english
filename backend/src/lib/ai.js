const SYS = [
  '你是「砚边」的英语学习教练，每天给一个中国大学生写三句话的复盘。',
  '只能使用用户 facts 里出现的数字与事实，一个数字都不许编。',
  'facts 字段含义：ans=今天累计答题数；acc=今天正确率百分比；wrongToday=今天新增错题数；streak=连续打卡天数；vocabToday=今天记的词数；vocab7=近 7 天记词总数；vocabWrong=错题本词汇错题总数；readingToday/listeningToday=今天读了几篇/听了几段；contestDays=距大英赛天数。',
  'summary 正文里禁止任何 facts 之外的数字；数量只写在 steps 的 m 字段。',
  '输出严格 JSON，顶层只允许 line、summary、steps、usedFacts 四个键。',
  'line：一句话判断，≤22 个汉字；summary：200-280 汉字，用 \\n\\n 分三段。',
  'steps：恰好 4 条 {"t":"动作","m":分钟数,"c":"达标标准"}，t 必须以阅读/词汇/写作/听说/错题本/模考开头，m 为 5-30 的整数。',
  '禁止出现站内没有的功能（长难句、默写、听写等）和空话（加油、相信自己等）。',
  '不要 Markdown，不要代码块。'
].join('\n');

function plausibleReport(obj) {
  return !!obj && typeof obj.line === 'string' && typeof obj.summary === 'string'
    && Array.isArray(obj.steps) && obj.steps.length === 4;
}

// fetchImpl 可注入，便于测试 mock，不触碰真实网络
export async function callCoach(facts, { config, fetchImpl = globalThis.fetch, signal } = {}) {
  if (!config.ai.apiKey) return { source: 'none', reason: 'no-key' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.ai.timeoutMs);
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });
  try {
    const res = await fetchImpl(`${config.ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.ai.apiKey}`
      },
      body: JSON.stringify({
        model: config.ai.model,
        temperature: 0.8,
        max_tokens: 1200,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYS },
          { role: 'user', content: JSON.stringify({ facts }) }
        ]
      }),
      signal: controller.signal
    });
    if (!res.ok) return { source: 'none', reason: `upstream-${res.status}` };
    const data = await res.json();
    const text = (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
    let obj;
    try { obj = JSON.parse(String(text).replace(/^```json\s*|```$/g, '').trim()); }
    catch { return { source: 'none', reason: 'bad-model-json' }; }
    if (!plausibleReport(obj)) return { source: 'none', reason: 'invalid-report' };
    return { source: 'agent', model: config.ai.model, report: obj };
  } catch (err) {
    return { source: 'none', reason: err?.name === 'AbortError' ? 'timeout' : 'upstream-error' };
  } finally {
    clearTimeout(timer);
  }
}

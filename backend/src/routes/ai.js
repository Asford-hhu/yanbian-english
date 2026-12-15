import { Router } from 'express';
import { coachSchema, formatZodError } from '../lib/validate.js';
import { callCoach } from '../lib/ai.js';
import { rateLimit } from '../lib/rateLimit.js';

export function aiRouter({ db, config, fetchImpl, clientIp }) {
  const router = Router();

  router.post('/coach', rateLimit(db, 'ai', config.rateLimits.ai, (req) => req.user?.id || clientIp(req)), async (req, res) => {
    const parsed = coachSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: 'BAD_INPUT', message: formatZodError(parsed.error) } });
    }
    const { facts } = parsed.data;
    const result = await callCoach(facts, { config, fetchImpl });
    db.prepare(`
      INSERT INTO ai_reports (user_id, source, model, facts_json, report_json, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user?.id || null,
      result.source,
      result.model || null,
      JSON.stringify(facts),
      result.report ? JSON.stringify(result.report) : null,
      result.reason || null,
      Date.now()
    );
    if (result.source === 'none') {
      return res.status(200).json({ source: 'none', reason: result.reason });
    }
    return res.json({ source: result.source, model: result.model, report: result.report });
  });

  return router;
}

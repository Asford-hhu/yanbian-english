import { z } from 'zod';

const username = z.string().trim().min(3, '用户名至少 3 个字符').max(64, '用户名最多 64 个字符')
  .regex(/^[\p{L}\p{N}_.-]+$/u, '用户名只能包含中英文、数字、下划线、点、连字符');
const password = z.string().min(8, '密码至少 8 位').max(128, '密码最多 128 位');

export const registerSchema = z.object({
  username,
  password
}).strict();

export const loginSchema = z.object({ username, password }).strict();

// state 是前端 yansbian_study_v1 的原样 JSON，不逐字段白名单化；用体量上限兜住
export const stateUpdateSchema = z.object({
  baseVersion: z.number().int().nonnegative(),
  state: z.record(z.unknown()).refine((v) => !Array.isArray(v), 'state 必须是对象')
}).strict();

// 与 intel-ai.js buildFacts 的 12 个字段对齐；strict 防止夹带提示词注入字段
export const factsSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'day 需为 YYYY-MM-DD'),
  ans: z.number().int().min(0).max(100000),
  acc: z.number().int().min(0).max(100),
  wrongToday: z.number().int().min(0).max(100000),
  streak: z.number().int().min(0).max(100000),
  vocabToday: z.number().int().min(0).max(100000),
  vocab7: z.number().int().min(0).max(100000),
  vocabWrong: z.number().int().min(0).max(100000),
  readingToday: z.number().int().min(0).max(100000),
  listeningToday: z.number().int().min(0).max(100000),
  contestDays: z.number().int().min(0).max(100000)
}).strict();

export const coachSchema = z.object({ facts: factsSchema }).strict();

export function formatZodError(error) {
  return error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
}

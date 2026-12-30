import { draftAction } from './_lib/karlDraft.js';
import { history } from './_lib/karlHistory.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  enforceIpRateLimit,
  getClientIp,
  initFirebaseAdmin,
} from '../src/lib/api-server/sharedApiRuntime.js';
import { identityAction, pilotIdentity, PilotError } from './_lib/karlIdentity.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (
      req.method !== 'POST' ||
      !req.headers['content-type']?.startsWith('application/json') ||
      typeof req.body?.action !== 'string' ||
      JSON.stringify(req.body).length > 16000
    )
      throw new PilotError(400, 'Проверьте запрос.');
    if (!enforceIpRateLimit('karl', getClientIp(req), { windowMs: 60000, max: 60 }))
      throw new PilotError(429, 'Слишком много запросов. Повторите через минуту.');
    if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') throw new PilotError();
    initFirebaseAdmin();
    const p = await pilotIdentity(req);
    const { action, code } = req.body;
    const result =
      action === 'history'
        ? await history(p, req.body.from, req.body.to)
        : ['status', 'context', 'link', 'unlink', 'pair'].includes(action)
          ? await identityAction(p, action, code)
          : await draftAction(p, action, req.body);
    return res.status(200).json(result);
  } catch (e) {
    if (e instanceof PilotError) return res.status(e.status).json({ error: e.message });
    return res.status(503).json({ error: 'Не удалось проверить данные. Повторите позже.' });
  }
}

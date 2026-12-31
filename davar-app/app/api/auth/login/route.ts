import { AuthError, httpStatusForAuthError, loginUser } from '@/lib/server/auth-core';
import { clientIp, isSameOrigin, jsonNoStore, readJsonBody } from '@/lib/server/http';
import { ensureDeviceCookie, readDeviceCookie, setSessionCookie } from '@/lib/server/auth';
import { describeSessionDevice } from '@/lib/server/session-device';
import { openDb } from '@/lib/server/turso';
import { trackApiRequest } from '@/lib/server/quota';
import { passwordAdapter } from '@/lib/server/password-service';
import { protectSensitiveRequest } from '@/lib/server/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  await trackApiRequest();
  if (!isSameOrigin(request)) return jsonNoStore({ error: 'origin_refused' }, 403);
  const body = await readJsonBody(request);
  if (!body) return jsonNoStore({ error: 'invalid_input' }, 400);
  const db = await openDb();
  const security = await protectSensitiveRequest(db, request, body, 'auth.login');
  if (!security.ok) return jsonNoStore({ error: security.error }, security.status);
  try {
    const deviceCookie = await readDeviceCookie();
    const device = deviceCookie ?? (await ensureDeviceCookie());
    const description = describeSessionDevice(request.headers.get('user-agent') ?? '');
    const session = await loginUser(
      db,
      {
        email: body.email as string,
        password: typeof body.password === 'string' ? body.password : undefined,
        verifier: typeof body.verifier === 'string' ? body.verifier : undefined,
        ipHash: clientIp(request),
        deviceKey: device,
        deviceCookieWasPresented: Boolean(deviceCookie),
        deviceName: description.name,
        browserName: description.browser,
        operatingSystem: description.operatingSystem,
        contextKind: description.kind,
      },
      passwordAdapter()
    );
    await setSessionCookie(session.token, session.expiresAtMs);
    return jsonNoStore({ ok: true, displayName: session.user.displayName, role: session.user.role });
  } catch (error) {
    if (error instanceof AuthError)
      return jsonNoStore(
        { error: error.code, retryAfterSeconds: error.retryAfterSeconds },
        httpStatusForAuthError(error.code)
      );
    return jsonNoStore({ error: 'unavailable' }, 503);
  }
}

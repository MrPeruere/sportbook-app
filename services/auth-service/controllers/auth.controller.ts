import http from 'http';
import { extractBearerToken } from '../../../shared/auth-crypto';
import { HttpError, readJsonBody, sendJson } from '../../../shared/http-utils';
import { UserRole } from '../../../shared/types';
import { AuthService } from '../services/auth.service';

export class AuthController {
  constructor(private readonly service: AuthService) {}

  async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const method = req.method || 'GET';
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    if (method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }

    try {
      if (method === 'GET' && pathname === '/health') {
        sendJson(res, 200, { service: 'auth-service', status: 'ok' });
        return;
      }

      if (method === 'POST' && pathname === '/internal/auth/register') {
        const body = await readJsonBody<{
          email: string;
          password: string;
          fullName: string;
          phone?: string;
          role?: UserRole;
        }>(req);
        const result = await this.service.register(body);
        sendJson(res, 201, result);
        return;
      }

      if (method === 'POST' && pathname === '/internal/auth/login') {
        const body = await readJsonBody<{ email: string; password: string }>(req);
        const result = await this.service.login(body.email, body.password);
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && pathname === '/internal/auth/me') {
        const claims = extractBearerToken(req.headers.authorization);
        if (!claims) {
          throw new HttpError(401, 'Требуется авторизация (Bearer JWT)');
        }
        const profile = await this.service.getProfile(claims.sub);
        sendJson(res, 200, profile);
        return;
      }

      if (method === 'GET' && pathname === '/internal/auth/users') {
        const claims = extractBearerToken(req.headers.authorization);
        if (!claims || !['manager', 'admin'].includes(claims.role)) {
          throw new HttpError(403, 'Доступ к списку пользователей разрешён менеджеру или администратору');
        }
        const users = await this.service.listUsers();
        sendJson(res, 200, users);
        return;
      }

      sendJson(res, 404, { error: `Маршрут не найден: ${method} ${pathname}` });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { error: err.message });
      } else {
        sendJson(res, 500, { error: (err as Error).message || 'Внутренняя ошибка auth-service' });
      }
    }
  }
}

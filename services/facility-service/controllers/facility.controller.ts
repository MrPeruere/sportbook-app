import http from 'http';
import { extractBearerToken } from '../../../shared/auth-crypto';
import { HttpError, readJsonBody, sendJson } from '../../../shared/http-utils';
import { FacilityStatus } from '../../../shared/types';
import { FacilityService } from '../services/facility.service';

export class FacilityController {
  constructor(private readonly service: FacilityService) {}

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
        sendJson(res, 200, { service: 'facility-service', status: 'ok' });
        return;
      }

      if (method === 'GET' && pathname === '/internal/facilities/cache-stats') {
        sendJson(res, 200, this.service.getCacheStats());
        return;
      }

      if (method === 'GET' && pathname === '/internal/sport-types') {
        const types = await this.service.listSportTypes();
        sendJson(res, 200, types);
        return;
      }

      if (method === 'GET' && pathname === '/internal/facilities') {
        const items = await this.service.listFacilities({
          sportType: url.searchParams.get('sportType') || undefined,
          surface: url.searchParams.get('surface') || undefined,
          search: url.searchParams.get('search') || undefined,
          status: (url.searchParams.get('status') as FacilityStatus) || undefined,
          maxRate: url.searchParams.get('maxRate') ? Number(url.searchParams.get('maxRate')) : undefined,
        });
        sendJson(res, 200, items);
        return;
      }

      const revMatch = pathname.match(/^\/internal\/facilities\/([^/]+)\/revisions$/);
      if (method === 'GET' && revMatch) {
        const revisions = await this.service.listRevisions(decodeURIComponent(revMatch[1]));
        sendJson(res, 200, revisions);
        return;
      }

      const singleMatch = pathname.match(/^\/internal\/facilities\/([^/]+)$/);
      if (method === 'GET' && singleMatch) {
        const fac = await this.service.getFacility(decodeURIComponent(singleMatch[1]));
        sendJson(res, 200, fac);
        return;
      }

      if (method === 'POST' && pathname === '/internal/facilities') {
        const actor = extractBearerToken(req.headers.authorization);
        if (!actor) throw new HttpError(401, 'Требуется авторизация (Bearer JWT)');
        const body = await readJsonBody<{
          name: string;
          sportType: string;
          surface: string;
          address: string;
          description: string;
          capacity: number;
          hourlyRate: number;
          openHour?: number;
          closeHour?: number;
          amenities?: string[];
        }>(req);
        const created = await this.service.createFacility(actor, body);
        sendJson(res, 201, created);
        return;
      }

      if (method === 'PATCH' && singleMatch) {
        const actor = extractBearerToken(req.headers.authorization);
        if (!actor) throw new HttpError(401, 'Требуется авторизация (Bearer JWT)');
        const body = await readJsonBody<{
          name?: string;
          hourlyRate?: number;
          openHour?: number;
          closeHour?: number;
          status?: FacilityStatus;
          description?: string;
          changeNote?: string;
        }>(req);
        const updated = await this.service.updateFacility(actor, decodeURIComponent(singleMatch[1]), body);
        sendJson(res, 200, updated);
        return;
      }

      sendJson(res, 404, { error: `Маршрут не найден: ${method} ${pathname}` });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { error: err.message });
      } else {
        sendJson(res, 500, { error: (err as Error).message || 'Внутренняя ошибка facility-service' });
      }
    }
  }
}

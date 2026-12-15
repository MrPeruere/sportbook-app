import http from 'http';
import { extractBearerToken } from '../../../shared/auth-crypto';
import { HttpError, readJsonBody, sendJson } from '../../../shared/http-utils';
import { BookingStatus } from '../../../shared/types';
import { BookingService } from '../services/booking.service';

export class BookingController {
  constructor(private readonly service: BookingService) {}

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
        sendJson(res, 200, { service: 'booking-service', status: 'ok' });
        return;
      }

      if (method === 'GET' && pathname === '/internal/bookings') {
        const items = await this.service.listBookings({
          facilityId: url.searchParams.get('facilityId') || undefined,
          userId: url.searchParams.get('userId') || undefined,
          date: url.searchParams.get('date') || undefined,
          status: (url.searchParams.get('status') as BookingStatus) || undefined,
        });
        sendJson(res, 200, items);
        return;
      }

      if (method === 'GET' && pathname === '/internal/availability') {
        const facilityId = url.searchParams.get('facilityId') || '';
        const date = url.searchParams.get('date') || '';
        const openHour = Number(url.searchParams.get('openHour') || 8);
        const closeHour = Number(url.searchParams.get('closeHour') || 22);
        const slots = await this.service.getAvailability(facilityId, date, openHour, closeHour);
        sendJson(res, 200, slots);
        return;
      }

      if (method === 'POST' && pathname === '/internal/bookings') {
        const actor = extractBearerToken(req.headers.authorization);
        if (!actor) throw new HttpError(401, 'Требуется авторизация (Bearer JWT)');
        const body = await readJsonBody<{
          facilityId: string;
          facilityName: string;
          hourlyRate: number;
          openHour: number;
          closeHour: number;
          capacity: number;
          date: string;
          startHour: number;
          endHour: number;
          participants?: number;
          equipmentNote?: string;
        }>(req);
        const created = await this.service.createBooking(actor, body);
        sendJson(res, 201, created);
        return;
      }

      const statusMatch = pathname.match(/^\/internal\/bookings\/([^/]+)\/status$/);
      if (method === 'PATCH' && statusMatch) {
        const actor = extractBearerToken(req.headers.authorization);
        if (!actor) throw new HttpError(401, 'Требуется авторизация (Bearer JWT)');
        const body = await readJsonBody<{ status: BookingStatus }>(req);
        const updated = await this.service.transitionBookingStatus(
          actor,
          decodeURIComponent(statusMatch[1]),
          body.status
        );
        sendJson(res, 200, updated);
        return;
      }

      if (method === 'GET' && pathname === '/internal/reviews') {
        const reviews = await this.service.listReviews({
          facilityId: url.searchParams.get('facilityId') || undefined,
          status: (url.searchParams.get('status') as 'pending' | 'approved' | 'rejected') || undefined,
        });
        sendJson(res, 200, reviews);
        return;
      }

      if (method === 'POST' && pathname === '/internal/reviews') {
        const actor = extractBearerToken(req.headers.authorization);
        if (!actor) throw new HttpError(401, 'Требуется авторизация (Bearer JWT)');
        const body = await readJsonBody<{ facilityId: string; rating: number; comment: string }>(req);
        const created = await this.service.addReview(actor, body);
        sendJson(res, 201, created);
        return;
      }

      const modMatch = pathname.match(/^\/internal\/reviews\/([^/]+)\/moderate$/);
      if (method === 'PATCH' && modMatch) {
        const actor = extractBearerToken(req.headers.authorization);
        if (!actor) throw new HttpError(401, 'Требуется авторизация (Bearer JWT)');
        const body = await readJsonBody<{ status: 'approved' | 'rejected' }>(req);
        const updated = await this.service.moderateReview(actor, decodeURIComponent(modMatch[1]), body.status);
        sendJson(res, 200, updated);
        return;
      }

      if (method === 'GET' && pathname === '/internal/metrics') {
        const metrics = await this.service.listMetrics();
        sendJson(res, 200, metrics);
        return;
      }

      sendJson(res, 404, { error: `Маршрут не найден: ${method} ${pathname}` });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { error: err.message });
      } else {
        sendJson(res, 500, { error: (err as Error).message || 'Внутренняя ошибка booking-service' });
      }
    }
  }
}

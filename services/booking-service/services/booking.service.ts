import crypto from 'crypto';
import { DuplicateKeyError } from '../../../shared/document-store';
import { HttpError } from '../../../shared/http-utils';
import { BookingDoc, BookingStatus, FacilityMetricsDoc, JwtClaims, ReviewDoc } from '../../../shared/types';
import { BookingModel } from '../models/booking.model';

/**
 * Конечный автомат жизненного цикла бронирования (паттерн State Machine).
 */
export const ALLOWED_BOOKING_TRANSITIONS: Record<BookingStatus, Set<BookingStatus>> = {
  pending: new Set(['confirmed', 'cancelled']),
  confirmed: new Set(['completed', 'cancelled']),
  completed: new Set([]),
  cancelled: new Set([]),
};

export interface TimeSlot {
  hour: number;
  label: string;
  available: boolean;
  bookingId: string | null;
  status: BookingStatus | null;
}

export class BookingService {
  constructor(private readonly model: BookingModel) {}

  async init(): Promise<void> {
    await this.model.seedIfEmpty();
  }

  async listBookings(filter: {
    facilityId?: string;
    userId?: string;
    date?: string;
    status?: BookingStatus;
  }): Promise<BookingDoc[]> {
    let items = await this.model.findAllBookings();
    if (filter.facilityId) items = items.filter((b) => b.facilityId === filter.facilityId);
    if (filter.userId) items = items.filter((b) => b.userId === filter.userId);
    if (filter.date) items = items.filter((b) => b.date === filter.date);
    if (filter.status) items = items.filter((b) => b.status === filter.status);
    return items.sort((a, b) => `${b.date}T${String(b.startHour).padStart(2, '0')}`.localeCompare(`${a.date}T${String(a.startHour).padStart(2, '0')}`));
  }

  async getAvailability(
    facilityId: string,
    date: string,
    openHour: number,
    closeHour: number
  ): Promise<TimeSlot[]> {
    const activeBookings = (await this.model.findAllBookings()).filter(
      (b) => b.facilityId === facilityId && b.date === date && b.status !== 'cancelled'
    );

    const slots: TimeSlot[] = [];
    for (let hour = openHour; hour < closeHour; hour += 1) {
      const match = activeBookings.find((b) => hour >= b.startHour && hour < b.endHour);
      const hh = String(hour).padStart(2, '0');
      const nextHh = String(hour + 1).padStart(2, '0');
      slots.push({
        hour,
        label: `${hh}:00–${nextHh}:00`,
        available: !match,
        bookingId: match ? match._id : null,
        status: match ? match.status : null,
      });
    }
    return slots;
  }

  async createBooking(
    actor: JwtClaims,
    input: {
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
    }
  ): Promise<BookingDoc> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date || '')) {
      throw new HttpError(400, 'Дата бронирования должна быть в формате YYYY-MM-DD');
    }
    const startHour = Number(input.startHour);
    const endHour = Number(input.endHour);
    if (!Number.isInteger(startHour) || !Number.isInteger(endHour) || startHour >= endHour) {
      throw new HttpError(400, 'Некорректный временной интервал бронирования');
    }
    if (startHour < input.openHour || endHour > input.closeHour) {
      throw new HttpError(
        400,
        `Выбранный интервал выходит за часы работы площадки (${input.openHour}:00–${input.closeHour}:00)`
      );
    }

    const participants = Math.max(1, Number(input.participants) || 2);
    if (participants > input.capacity) {
      throw new HttpError(400, `Превышена вместимость площадки (максимум ${input.capacity} чел.)`);
    }

    // Проверка конфликтов пересечения временных слотов (Double-Booking Prevention)
    const sameDayBookings = (await this.model.findAllBookings()).filter(
      (b) => b.facilityId === input.facilityId && b.date === input.date && b.status !== 'cancelled'
    );
    const conflict = sameDayBookings.find((b) => startHour < b.endHour && endHour > b.startHour);
    if (conflict) {
      throw new HttpError(
        409,
        `Конфликт расписания: слот ${String(conflict.startHour).padStart(2, '0')}:00–${String(conflict.endHour).padStart(2, '0')}:00 уже занят`
      );
    }

    const durationHours = endHour - startHour;
    const totalPrice = durationHours * input.hourlyRate;
    const now = new Date().toISOString();
    const bookingId = `bkg-${crypto.randomUUID().slice(0, 8)}`;

    // Атомарный захват почасовых слот-блокировок {facilityId, date, hour} (защита от гонки параллельных запросов)
    try {
      await this.model.acquireSlotLocks(input.facilityId, input.date, startHour, endHour, bookingId);
    } catch (err) {
      if (err instanceof DuplicateKeyError) {
        throw new HttpError(
          409,
          `Конфликт расписания: слоты ${String(startHour).padStart(2, '0')}:00–${String(endHour).padStart(2, '0')}:00 уже заняты параллельным запросом`
        );
      }
      throw err;
    }

    let doc: BookingDoc;
    try {
      doc = await this.model.createBooking({
        _id: bookingId,
        facilityId: input.facilityId,
        facilityName: input.facilityName,
        userId: actor.sub,
        userName: actor.fullName,
        userRole: actor.role,
        date: input.date,
        startHour,
        endHour,
        participants,
        equipmentNote: (input.equipmentNote || '').trim() || 'Стандартная комплектация',
        totalPrice,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      await this.model.releaseSlotLocks(bookingId);
      throw err;
    }

    await this.recalculateFacilityMetrics(doc.facilityId);
    return doc;
  }

  async transitionBookingStatus(
    actor: JwtClaims,
    id: string,
    targetStatus: BookingStatus
  ): Promise<BookingDoc> {
    const existing = await this.model.findBookingById(id);
    if (!existing) {
      throw new HttpError(404, 'Бронирование не найдено');
    }

    if (!ALLOWED_BOOKING_TRANSITIONS[existing.status]?.has(targetStatus)) {
      throw new HttpError(400, `Недопустимый переход статуса бронирования: ${existing.status} -> ${targetStatus}`);
    }

    const isStaff = ['manager', 'admin'].includes(actor.role);
    if ((targetStatus === 'confirmed' || targetStatus === 'completed') && !isStaff) {
      throw new HttpError(403, 'Подтверждение и завершение бронирования доступны только менеджеру или администратору');
    }
    if (targetStatus === 'cancelled' && !isStaff && existing.userId !== actor.sub) {
      throw new HttpError(403, 'Нельзя отменить чужое бронирование');
    }

    const updated = await this.model.updateBooking(id, {
      status: targetStatus,
      updatedAt: new Date().toISOString(),
    });
    if (!updated) {
      throw new HttpError(500, 'Не удалось обновить статус бронирования');
    }

    if (targetStatus === 'cancelled') {
      await this.model.releaseSlotLocks(id);
    }

    await this.recalculateFacilityMetrics(updated.facilityId);
    return updated;
  }

  async listReviews(filter: { facilityId?: string; status?: 'pending' | 'approved' | 'rejected' }): Promise<ReviewDoc[]> {
    let items = await this.model.findAllReviews();
    if (filter.facilityId) items = items.filter((r) => r.facilityId === filter.facilityId);
    if (filter.status) items = items.filter((r) => r.status === filter.status);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addReview(
    actor: JwtClaims,
    input: { facilityId: string; rating: number; comment: string }
  ): Promise<ReviewDoc> {
    const rating = Math.round(Number(input.rating));
    if (rating < 1 || rating > 5) {
      throw new HttpError(400, 'Оценка площадки должна быть от 1 до 5');
    }
    const comment = (input.comment || '').trim();
    if (comment.length < 5) {
      throw new HttpError(400, 'Текст отзыва должен содержать не менее 5 символов');
    }

    const doc = await this.model.createReview({
      _id: `revw-${crypto.randomUUID().slice(0, 8)}`,
      facilityId: input.facilityId,
      userId: actor.sub,
      userName: actor.fullName,
      rating,
      comment,
      status: 'pending',
      createdAt: new Date().toISOString(),
      moderatedAt: null,
    });
    return doc;
  }

  async moderateReview(
    actor: JwtClaims,
    id: string,
    status: 'approved' | 'rejected'
  ): Promise<ReviewDoc> {
    if (!['manager', 'admin'].includes(actor.role)) {
      throw new HttpError(403, 'Модерация отзывов доступна только менеджеру или администратору');
    }
    const existing = await this.model.findReviewById(id);
    if (!existing) {
      throw new HttpError(404, 'Отзыв не найден');
    }
    const updated = await this.model.updateReview(id, {
      status,
      moderatedAt: new Date().toISOString(),
    });
    if (!updated) {
      throw new HttpError(500, 'Не удалось обновить отзыв');
    }
    await this.recalculateFacilityMetrics(updated.facilityId);
    return updated;
  }

  async recalculateFacilityMetrics(facilityId: string): Promise<FacilityMetricsDoc> {
    const bookings = (await this.model.findAllBookings()).filter((b) => b.facilityId === facilityId);
    const activeOrCompleted = bookings.filter((b) => b.status === 'confirmed' || b.status === 'completed');
    const confirmedHours = activeOrCompleted.reduce((acc, b) => acc + (b.endHour - b.startHour), 0);

    const approvedReviews = (await this.model.findAllReviews()).filter(
      (r) => r.facilityId === facilityId && r.status === 'approved'
    );
    const avgRating =
      approvedReviews.length > 0
        ? Number(
            (approvedReviews.reduce((acc, r) => acc + r.rating, 0) / approvedReviews.length).toFixed(2)
          )
        : 4.7;

    return this.model.upsertMetrics(facilityId, {
      totalBookings: bookings.filter((b) => b.status !== 'cancelled').length,
      confirmedHours,
      averageRating: avgRating,
      reviewsCount: approvedReviews.length,
      updatedAt: new Date().toISOString(),
    });
  }

  async listMetrics(): Promise<FacilityMetricsDoc[]> {
    return this.model.findAllMetrics();
  }
}

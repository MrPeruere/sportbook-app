import { DocumentStore } from '../../../shared/document-store';
import { BookingDoc, BookingSlotDoc, FacilityMetricsDoc, ReviewDoc } from '../../../shared/types';

export class BookingModel {
  private readonly bookingsStore = new DocumentStore<BookingDoc>('sportbook_bookings', 'bookings');
  private readonly slotLocksStore = new DocumentStore<BookingSlotDoc>('sportbook_bookings', 'booking_slots', {
    uniqueIndexes: [['facilityId', 'date', 'hour']],
  });
  private readonly reviewsStore = new DocumentStore<ReviewDoc>('sportbook_bookings', 'reviews');
  private readonly metricsStore = new DocumentStore<FacilityMetricsDoc>('sportbook_bookings', 'facility_metrics');

  async seedIfEmpty(): Promise<void> {
    if ((await this.bookingsStore.count()) === 0) {
      const bookings: BookingDoc[] = [
        {
          _id: 'bkg-201',
          facilityId: 'fac-101',
          facilityName: 'Манеж «Арена Юг» (Мини-футбол 5×5)',
          userId: 'usr-client-1',
          userName: 'Алексей Морозов',
          userRole: 'client',
          date: '2026-12-03',
          startHour: 18,
          endHour: 20,
          participants: 10,
          equipmentNote: '2 мяча Select, манишки (2 комплекта)',
          totalPrice: 7600,
          status: 'confirmed',
          createdAt: '2026-11-28T10:15:00.000Z',
          updatedAt: '2026-11-28T11:00:00.000Z',
        },
        {
          _id: 'bkg-202',
          facilityId: 'fac-101',
          facilityName: 'Манеж «Арена Юг» (Мини-футбол 5×5)',
          userId: 'usr-trainer-1',
          userName: 'Дмитрий Соколов',
          userRole: 'trainer',
          date: '2026-12-03',
          startHour: 10,
          endHour: 12,
          participants: 12,
          equipmentNote: 'Фишки, барьеры, 4 мяча',
          totalPrice: 7600,
          status: 'confirmed',
          createdAt: '2026-11-27T14:00:00.000Z',
          updatedAt: '2026-11-27T14:40:00.000Z',
        },
        {
          _id: 'bkg-203',
          facilityId: 'fac-102',
          facilityName: 'Зал «Олимп Паркет» (Баскетбол)',
          userId: 'usr-client-1',
          userName: 'Алексей Морозов',
          userRole: 'client',
          date: '2026-12-04',
          startHour: 19,
          endHour: 21,
          participants: 10,
          equipmentNote: 'Табло 24 сек, 2 мяча Molten',
          totalPrice: 8400,
          status: 'pending',
          createdAt: '2026-11-30T16:20:00.000Z',
          updatedAt: '2026-11-30T16:20:00.000Z',
        },
        {
          _id: 'bkg-204',
          facilityId: 'fac-103',
          facilityName: 'Корт № 1 «ПроХард» (Большой теннис)',
          userId: 'usr-trainer-1',
          userName: 'Дмитрий Соколов',
          userRole: 'trainer',
          date: '2026-12-05',
          startHour: 9,
          endHour: 11,
          participants: 4,
          equipmentNote: 'Корзина с мячами (60 шт.)',
          totalPrice: 5800,
          status: 'pending',
          createdAt: '2026-12-01T08:10:00.000Z',
          updatedAt: '2026-12-01T08:10:00.000Z',
        },
        {
          _id: 'bkg-205',
          facilityId: 'fac-101',
          facilityName: 'Манеж «Арена Юг» (Мини-футбол 5×5)',
          userId: 'usr-client-1',
          userName: 'Алексей Морозов',
          userRole: 'client',
          date: '2026-11-25',
          startHour: 19,
          endHour: 21,
          participants: 10,
          equipmentNote: 'Без дополнительного инвентаря',
          totalPrice: 7600,
          status: 'completed',
          createdAt: '2026-11-20T12:00:00.000Z',
          updatedAt: '2026-11-25T21:05:00.000Z',
        },
      ];
      for (const b of bookings) {
        await this.bookingsStore.insert(b);
        if (b.status !== 'cancelled') {
          await this.acquireSlotLocks(b.facilityId, b.date, b.startHour, b.endHour, b._id);
        }
      }
    }

    if ((await this.reviewsStore.count()) === 0) {
      const reviews: ReviewDoc[] = [
        {
          _id: 'revw-301',
          facilityId: 'fac-101',
          userId: 'usr-client-1',
          userName: 'Алексей Морозов',
          rating: 5,
          comment: 'Отличный ровный газон и яркий свет без бликов, душевые всегда чистые.',
          status: 'approved',
          createdAt: '2026-11-26T09:15:00.000Z',
          moderatedAt: '2026-11-26T10:00:00.000Z',
        },
        {
          _id: 'revw-302',
          facilityId: 'fac-101',
          userId: 'usr-trainer-1',
          userName: 'Дмитрий Соколов',
          rating: 5,
          comment: 'Удобная сетка бронирования, ни разу не было накладок со смежными группами.',
          status: 'approved',
          createdAt: '2026-11-27T18:20:00.000Z',
          moderatedAt: '2026-11-27T19:00:00.000Z',
        },
        {
          _id: 'revw-303',
          facilityId: 'fac-102',
          userId: 'usr-trainer-1',
          userName: 'Дмитрий Соколов',
          rating: 4,
          comment: 'Хороший кленовый паркет и табло, но на вечерние слоты стоит бронировать заранее.',
          status: 'pending',
          createdAt: '2026-11-30T20:10:00.000Z',
          moderatedAt: null,
        },
      ];
      for (const r of reviews) {
        await this.reviewsStore.insert(r);
      }
    }

    if ((await this.metricsStore.count()) === 0) {
      const now = '2026-12-01T10:00:00.000Z';
      const initialMetrics: FacilityMetricsDoc[] = [
        { _id: 'met-fac-101', facilityId: 'fac-101', totalBookings: 3, confirmedHours: 6, averageRating: 5.0, reviewsCount: 2, updatedAt: now },
        { _id: 'met-fac-102', facilityId: 'fac-102', totalBookings: 1, confirmedHours: 0, averageRating: 4.8, reviewsCount: 0, updatedAt: now },
        { _id: 'met-fac-103', facilityId: 'fac-103', totalBookings: 1, confirmedHours: 0, averageRating: 4.9, reviewsCount: 0, updatedAt: now },
        { _id: 'met-fac-104', facilityId: 'fac-104', totalBookings: 0, confirmedHours: 0, averageRating: 4.7, reviewsCount: 0, updatedAt: now },
        { _id: 'met-fac-105', facilityId: 'fac-105', totalBookings: 0, confirmedHours: 0, averageRating: 4.6, reviewsCount: 0, updatedAt: now },
      ];
      for (const m of initialMetrics) {
        await this.metricsStore.insert(m);
      }
    }
  }

  async findAllBookings(): Promise<BookingDoc[]> {
    return this.bookingsStore.findAll();
  }

  async findBookingById(id: string): Promise<BookingDoc | null> {
    return this.bookingsStore.findById(id);
  }

  async createBooking(doc: BookingDoc): Promise<BookingDoc> {
    return this.bookingsStore.insert(doc);
  }

  async acquireSlotLocks(
    facilityId: string,
    date: string,
    startHour: number,
    endHour: number,
    bookingId: string
  ): Promise<void> {
    const now = new Date().toISOString();
    const locks: BookingSlotDoc[] = [];
    for (let hour = startHour; hour < endHour; hour += 1) {
      locks.push({
        _id: `${facilityId}:${date}:${hour}`,
        facilityId,
        date,
        hour,
        bookingId,
        createdAt: now,
      });
    }
    try {
      await this.slotLocksStore.insertManyAtomic(locks);
    } catch (err) {
      // Удаляем только слоты, принадлежащие текущей отклонённой заявке
      await this.releaseSlotLocks(bookingId);
      throw err;
    }
  }

  async releaseSlotLocks(bookingId: string): Promise<number> {
    return this.slotLocksStore.deleteWhere('bookingId', bookingId);
  }

  async updateBooking(id: string, patch: Partial<BookingDoc>): Promise<BookingDoc | null> {
    return this.bookingsStore.updateById(id, patch);
  }

  async findAllReviews(): Promise<ReviewDoc[]> {
    return this.reviewsStore.findAll();
  }

  async findReviewById(id: string): Promise<ReviewDoc | null> {
    return this.reviewsStore.findById(id);
  }

  async createReview(doc: ReviewDoc): Promise<ReviewDoc> {
    return this.reviewsStore.insert(doc);
  }

  async updateReview(id: string, patch: Partial<ReviewDoc>): Promise<ReviewDoc | null> {
    return this.reviewsStore.updateById(id, patch);
  }

  async findAllMetrics(): Promise<FacilityMetricsDoc[]> {
    return this.metricsStore.findAll();
  }

  async upsertMetrics(facilityId: string, patch: Omit<FacilityMetricsDoc, '_id' | 'facilityId'>): Promise<FacilityMetricsDoc> {
    const id = `met-${facilityId}`;
    const existing = await this.metricsStore.findById(id);
    if (existing) {
      const updated = await this.metricsStore.updateById(id, patch);
      return updated!;
    }
    return this.metricsStore.insert({
      _id: id,
      facilityId,
      ...patch,
    });
  }
}

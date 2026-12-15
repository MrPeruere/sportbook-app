import { extractBearerToken } from '../../shared/auth-crypto';
import {
  BookingDoc,
  CacheStats,
  FacilityDoc,
  FacilityMetricsDoc,
  ReviewDoc,
  ScheduleRevisionDoc,
  SportTypeDoc,
} from '../../shared/types';

export interface GatewayContext {
  authHeader?: string;
}

const getAuthUrl = () => process.env.AUTH_SERVICE_URL || 'http://127.0.0.1:4001';
const getFacilityUrl = () => process.env.FACILITY_SERVICE_URL || 'http://127.0.0.1:4002';
const getBookingUrl = () => process.env.BOOKING_SERVICE_URL || 'http://127.0.0.1:4003';

async function callService<T>(
  baseUrl: string,
  pathname: string,
  options: { method?: string; body?: unknown; authHeader?: string } = {}
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.authHeader) {
    headers.Authorization = options.authHeader;
  }
  const resp = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await resp.text();
  const data = text ? JSON.parse(text) : null;
  if (!resp.ok) {
    const msg = data?.error || `Ошибка микросервиса (${resp.status})`;
    const err = new Error(msg) as Error & { statusCode?: number };
    err.statusCode = resp.status;
    throw err;
  }
  return data as T;
}

function mapFacility(doc: FacilityDoc, metrics?: FacilityMetricsDoc) {
  return {
    id: doc._id,
    slug: doc.slug,
    name: doc.name,
    sportType: doc.sportType,
    surface: doc.surface,
    address: doc.address,
    description: doc.description,
    capacity: doc.capacity,
    hourlyRate: doc.hourlyRate,
    openHour: doc.openHour,
    closeHour: doc.closeHour,
    amenities: doc.amenities,
    status: doc.status,
    managerId: doc.managerId,
    managerName: doc.managerName,
    currentRevision: doc.currentRevision,
    averageRating: metrics?.averageRating ?? 4.7,
    totalBookings: metrics?.totalBookings ?? 0,
    confirmedHours: metrics?.confirmedHours ?? 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapBooking(doc: BookingDoc) {
  return {
    id: doc._id,
    facilityId: doc.facilityId,
    facilityName: doc.facilityName,
    userId: doc.userId,
    userName: doc.userName,
    userRole: doc.userRole,
    date: doc.date,
    startHour: doc.startHour,
    endHour: doc.endHour,
    participants: doc.participants,
    equipmentNote: doc.equipmentNote,
    totalPrice: doc.totalPrice,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapReview(doc: ReviewDoc) {
  return {
    id: doc._id,
    facilityId: doc.facilityId,
    userId: doc.userId,
    userName: doc.userName,
    rating: doc.rating,
    comment: doc.comment,
    status: doc.status,
    createdAt: doc.createdAt,
    moderatedAt: doc.moderatedAt,
  };
}

export const rootResolvers = {
  // === Queries ===
  me: async (_args: Record<string, unknown>, ctx: GatewayContext) => {
    if (!ctx.authHeader) return null;
    try {
      return await callService(getAuthUrl(), '/internal/auth/me', { authHeader: ctx.authHeader });
    } catch {
      return null;
    }
  },

  sportTypes: async () => {
    const list = await callService<SportTypeDoc[]>(getFacilityUrl(), '/internal/sport-types');
    return list.map((s) => ({ id: s._id, slug: s.slug, name: s.name, description: s.description }));
  },

  facilities: async (args: {
    sportType?: string;
    surface?: string;
    search?: string;
    status?: string;
    maxRate?: number;
  }) => {
    const qs = new URLSearchParams();
    if (args.sportType) qs.set('sportType', args.sportType);
    if (args.surface) qs.set('surface', args.surface);
    if (args.search) qs.set('search', args.search);
    if (args.status) qs.set('status', args.status);
    if (args.maxRate) qs.set('maxRate', String(args.maxRate));
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';

    const [facilities, metrics] = await Promise.all([
      callService<FacilityDoc[]>(getFacilityUrl(), `/internal/facilities${queryStr}`),
      callService<FacilityMetricsDoc[]>(getBookingUrl(), '/internal/metrics'),
    ]);
    const metricsMap = new Map(metrics.map((m) => [m.facilityId, m]));
    return facilities.map((f) => mapFacility(f, metricsMap.get(f._id)));
  },

  facility: async (args: { idOrSlug: string }) => {
    const [doc, metrics] = await Promise.all([
      callService<FacilityDoc>(getFacilityUrl(), `/internal/facilities/${encodeURIComponent(args.idOrSlug)}`),
      callService<FacilityMetricsDoc[]>(getBookingUrl(), '/internal/metrics'),
    ]);
    const m = metrics.find((x) => x.facilityId === doc._id);
    return mapFacility(doc, m);
  },

  facilityRevisions: async (args: { facilityId: string }) => {
    const revs = await callService<ScheduleRevisionDoc[]>(
      getFacilityUrl(),
      `/internal/facilities/${encodeURIComponent(args.facilityId)}/revisions`
    );
    return revs.map((r) => ({
      id: r._id,
      facilityId: r.facilityId,
      version: r.version,
      hourlyRate: r.hourlyRate,
      openHour: r.openHour,
      closeHour: r.closeHour,
      status: r.status,
      editorId: r.editorId,
      editorName: r.editorName,
      changeNote: r.changeNote,
      createdAt: r.createdAt,
    }));
  },

  availability: async (args: { facilityId: string; date: string }) => {
    const fac = await callService<FacilityDoc>(
      getFacilityUrl(),
      `/internal/facilities/${encodeURIComponent(args.facilityId)}`
    );
    const qs = new URLSearchParams({
      facilityId: fac._id,
      date: args.date,
      openHour: String(fac.openHour),
      closeHour: String(fac.closeHour),
    });
    return callService(getBookingUrl(), `/internal/availability?${qs.toString()}`);
  },

  bookings: async (
    args: { facilityId?: string; date?: string; status?: string; mineOnly?: boolean },
    ctx: GatewayContext
  ) => {
    const qs = new URLSearchParams();
    if (args.facilityId) qs.set('facilityId', args.facilityId);
    if (args.date) qs.set('date', args.date);
    if (args.status) qs.set('status', args.status);
    if (args.mineOnly) {
      const claims = extractBearerToken(ctx.authHeader);
      if (!claims) throw new Error('Требуется авторизация для просмотра личных бронирований');
      qs.set('userId', claims.sub);
    }
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    const list = await callService<BookingDoc[]>(getBookingUrl(), `/internal/bookings${queryStr}`);
    return list.map(mapBooking);
  },

  reviews: async (args: { facilityId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (args.facilityId) qs.set('facilityId', args.facilityId);
    if (args.status) qs.set('status', args.status);
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    const list = await callService<ReviewDoc[]>(getBookingUrl(), `/internal/reviews${queryStr}`);
    return list.map(mapReview);
  },

  platformStats: async () => {
    const [facilities, bookings, reviews, cache] = await Promise.all([
      callService<FacilityDoc[]>(getFacilityUrl(), '/internal/facilities'),
      callService<BookingDoc[]>(getBookingUrl(), '/internal/bookings'),
      callService<ReviewDoc[]>(getBookingUrl(), '/internal/reviews'),
      callService<CacheStats>(getFacilityUrl(), '/internal/facilities/cache-stats'),
    ]);

    const confirmedOrCompleted = bookings.filter(
      (b) => b.status === 'confirmed' || b.status === 'completed'
    );
    const totalRevenue = confirmedOrCompleted.reduce((acc, b) => acc + b.totalPrice, 0);

    return {
      totalFacilities: facilities.length,
      activeFacilities: facilities.filter((f) => f.status === 'active').length,
      totalBookings: bookings.length,
      pendingBookings: bookings.filter((b) => b.status === 'pending').length,
      confirmedBookings: bookings.filter((b) => b.status === 'confirmed').length,
      completedBookings: bookings.filter((b) => b.status === 'completed').length,
      totalRevenue,
      pendingReviews: reviews.filter((r) => r.status === 'pending').length,
      cache,
    };
  },

  // === Mutations ===
  register: async (args: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    role?: string;
  }) => {
    return callService(getAuthUrl(), '/internal/auth/register', { method: 'POST', body: args });
  },

  login: async (args: { email: string; password: string }) => {
    return callService(getAuthUrl(), '/internal/auth/login', { method: 'POST', body: args });
  },

  createFacility: async (args: Record<string, unknown>, ctx: GatewayContext) => {
    const created = await callService<FacilityDoc>(getFacilityUrl(), '/internal/facilities', {
      method: 'POST',
      body: args,
      authHeader: ctx.authHeader,
    });
    return mapFacility(created);
  },

  updateFacility: async (args: { id: string } & Record<string, unknown>, ctx: GatewayContext) => {
    const { id, ...patch } = args;
    const updated = await callService<FacilityDoc>(
      getFacilityUrl(),
      `/internal/facilities/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: patch, authHeader: ctx.authHeader }
    );
    return mapFacility(updated);
  },

  createBooking: async (
    args: {
      facilityId: string;
      date: string;
      startHour: number;
      endHour: number;
      participants?: number;
      equipmentNote?: string;
    },
    ctx: GatewayContext
  ) => {
    const fac = await callService<FacilityDoc>(
      getFacilityUrl(),
      `/internal/facilities/${encodeURIComponent(args.facilityId)}`
    );
    if (fac.status !== 'active') {
      throw new Error('Площадка временно недоступна для бронирования');
    }
    const created = await callService<BookingDoc>(getBookingUrl(), '/internal/bookings', {
      method: 'POST',
      authHeader: ctx.authHeader,
      body: {
        facilityId: fac._id,
        facilityName: fac.name,
        hourlyRate: fac.hourlyRate,
        openHour: fac.openHour,
        closeHour: fac.closeHour,
        capacity: fac.capacity,
        date: args.date,
        startHour: args.startHour,
        endHour: args.endHour,
        participants: args.participants,
        equipmentNote: args.equipmentNote,
      },
    });
    return mapBooking(created);
  },

  transitionBookingStatus: async (args: { id: string; status: string }, ctx: GatewayContext) => {
    const updated = await callService<BookingDoc>(
      getBookingUrl(),
      `/internal/bookings/${encodeURIComponent(args.id)}/status`,
      { method: 'PATCH', body: { status: args.status }, authHeader: ctx.authHeader }
    );
    return mapBooking(updated);
  },

  addReview: async (
    args: { facilityId: string; rating: number; comment: string },
    ctx: GatewayContext
  ) => {
    const created = await callService<ReviewDoc>(getBookingUrl(), '/internal/reviews', {
      method: 'POST',
      body: args,
      authHeader: ctx.authHeader,
    });
    return mapReview(created);
  },

  moderateReview: async (args: { id: string; status: string }, ctx: GatewayContext) => {
    const updated = await callService<ReviewDoc>(
      getBookingUrl(),
      `/internal/reviews/${encodeURIComponent(args.id)}/moderate`,
      { method: 'PATCH', body: { status: args.status }, authHeader: ctx.authHeader }
    );
    return mapReview(updated);
  },
};

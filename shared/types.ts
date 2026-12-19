export type UserRole = 'client' | 'trainer' | 'manager' | 'admin';

export type FacilityStatus = 'active' | 'maintenance' | 'archived';

export type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled';

export interface JwtClaims {
  sub: string;
  email: string;
  fullName: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export interface UserDoc {
  _id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  createdAt: string;
}

export interface SportTypeDoc {
  _id: string;
  slug: string;
  name: string;
  description: string;
}

export interface FacilityDoc {
  _id: string;
  slug: string;
  name: string;
  sportType: string;
  surface: string;
  address: string;
  description: string;
  capacity: number;
  hourlyRate: number;
  openHour: number;
  closeHour: number;
  amenities: string[];
  status: FacilityStatus;
  managerId: string;
  managerName: string;
  currentRevision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleRevisionDoc {
  _id: string;
  facilityId: string;
  version: number;
  hourlyRate: number;
  openHour: number;
  closeHour: number;
  status: FacilityStatus;
  editorId: string;
  editorName: string;
  changeNote: string;
  createdAt: string;
}

export interface BookingDoc {
  _id: string;
  facilityId: string;
  facilityName: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  date: string; // YYYY-MM-DD
  startHour: number; // e.g. 10
  endHour: number; // e.g. 12
  participants: number;
  equipmentNote: string;
  totalPrice: number;
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BookingSlotDoc {
  _id: string; // `${facilityId}:${date}:${hour}`
  facilityId: string;
  date: string;
  hour: number;
  bookingId: string;
  createdAt: string;
}

export interface ReviewDoc {
  _id: string;
  facilityId: string;
  userId: string;
  userName: string;
  rating: number; // 1..5
  comment: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  moderatedAt: string | null;
}

export interface FacilityMetricsDoc {
  _id: string;
  facilityId: string;
  totalBookings: number;
  confirmedHours: number;
  averageRating: number;
  reviewsCount: number;
  updatedAt: string;
}

export interface CacheStats {
  backend: 'redis' | 'memory-fallback';
  hits: number;
  misses: number;
  invalidations: number;
}

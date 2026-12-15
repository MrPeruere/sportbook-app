export type Role = 'client' | 'trainer' | 'manager' | 'admin';
export type FacilityStatus = 'active' | 'maintenance' | 'archived';
export type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: Role;
  createdAt: string;
}

export interface Facility {
  id: string;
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
  managerName: string;
  currentRevision: number;
  averageRating: number;
  totalBookings: number;
  confirmedHours: number;
}

export interface ScheduleRevision {
  id: string;
  facilityId: string;
  version: number;
  hourlyRate: number;
  openHour: number;
  closeHour: number;
  status: FacilityStatus;
  editorName: string;
  changeNote: string;
  createdAt: string;
}

export interface TimeSlot {
  hour: number;
  label: string;
  available: boolean;
  bookingId: string | null;
  status: BookingStatus | null;
}

export interface Booking {
  id: string;
  facilityId: string;
  facilityName: string;
  userId: string;
  userName: string;
  userRole: Role;
  date: string;
  startHour: number;
  endHour: number;
  participants: number;
  equipmentNote: string;
  totalPrice: number;
  status: BookingStatus;
  createdAt: string;
}

export interface Review {
  id: string;
  facilityId: string;
  userName: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  createdAt: string;
}

export interface PlatformStats {
  totalFacilities: number;
  activeFacilities: number;
  totalBookings: number;
  pendingBookings: number;
  confirmedBookings: number;
  completedBookings: number;
  totalRevenue: number;
  pendingReviews: number;
  cache: {
    backend: string;
    hits: number;
    misses: number;
    invalidations: number;
  };
}

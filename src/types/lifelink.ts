import type { BloodGroupCode } from '../shared/bloodCompatibility.ts';

export type UserRole = 'donor' | 'seeker' | 'admin';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  roleSelected: boolean;
  accountStatus: 'active' | 'suspended';
  createdAt: string;
}

export interface DonorProfile {
  id: number;
  bloodGroupId: number;
  bloodGroup: BloodGroupCode;
  dateOfBirth: string | null;
  gender: string;
  city: string;
  state: string;
  address: string;
  availabilityStatus: 'available' | 'unavailable' | 'deferred';
  isVerified: boolean;
  verifiedAt: string | null;
  visibilityConsent: boolean;
  lastDonationDate: string | null;
  medicalNotes: string;
}

export interface SeekerProfile {
  id: number;
  organizationName: string;
  city: string;
  state: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
}

export interface PublicStats {
  registeredDonors: number;
  verifiedDonors: number;
  registeredSeekers: number;
  activeRequests: number;
  fulfilledRequests: number;
  verifiedDonations: number;
  verifiedUnitsDonated: number;
  upcomingCamps: number;
  availableInventoryUnits: number;
  includesSampleData: boolean;
  sampleDonorCount: number;
}

export interface CampItem {
  id: number;
  title: string;
  description: string;
  organizer: string;
  venue: string;
  city: string;
  address: string;
  campDate: string;
  startTime: string;
  endTime: string;
  capacity: number;
  status: 'upcoming' | 'ongoing' | 'completed' | 'archived';
  registeredCount: number;
  isSampleData?: boolean;
  myRegistration?: { id: number; status: string } | null;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  body: string;
  audience: 'all' | 'donors' | 'seekers' | 'admins';
  status?: 'draft' | 'published' | 'archived';
  publishedAt: string | null;
  isSampleData?: boolean;
  createdByName?: string;
  createdAt?: string;
}

export interface NotificationItem {
  id: number;
  category: string;
  title: string;
  message: string;
  linkPath: string;
  isRead: boolean;
  createdAt: string;
}

export interface BloodRequestItem {
  id: number;
  requesterName?: string;
  requesterEmail?: string;
  bloodGroup: BloodGroupCode;
  unitsRequired: number;
  hospitalName: string;
  hospitalCity: string;
  hospitalAddress?: string;
  patientReference: string;
  urgency: 'routine' | 'urgent' | 'critical';
  contactPhone?: string;
  neededByDate: string;
  notes: string;
  status: 'pending' | 'searching' | 'donor_responded' | 'fulfilled' | 'cancelled' | 'expired';
  isSampleData?: boolean;
  createdAt: string;
  responseCount?: number;
  myResponseId?: number | null;
  myResponseStatus?: string | null;
  myResponseMessage?: string | null;
}

export interface DonorSearchItem {
  id: number;
  displayName: string;
  email?: string;
  phone?: string;
  bloodGroup: BloodGroupCode;
  city: string;
  state: string;
  availabilityStatus: 'available' | 'unavailable' | 'deferred';
  isVerified: boolean;
  visibilityConsent?: boolean;
  lastDonationDate: string | null;
  verifiedDonations?: number;
  isSampleData?: boolean;
}

export interface DonationItem {
  id: number;
  donorProfileId?: number;
  donorName?: string;
  donorEmail?: string;
  bloodGroup: BloodGroupCode;
  campTitle?: string | null;
  unitsDonated: number;
  donationDate: string;
  location: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  verifiedAt?: string | null;
  notes: string;
  isSampleData?: boolean;
}

export interface InventorySummaryItem {
  bloodGroup: BloodGroupCode;
  availableUnits: number;
  expiringSoonUnits: number;
  isLowStock: boolean;
}

export interface InventoryBatchItem {
  id: number;
  bloodGroup: BloodGroupCode;
  componentType: 'whole_blood' | 'packed_rbc' | 'platelets' | 'plasma';
  unitsAvailable: number;
  collectionDate: string;
  expiryDate: string;
  storageLocation: string;
  status: 'available' | 'reserved' | 'expired' | 'depleted';
  isSampleData?: boolean;
  updatedAt: string;
}

export function formatLabel(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function extractApiError(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    typeof (error as { response?: { data?: { error?: string } } }).response?.data?.error === 'string'
  ) {
    return (error as { response: { data: { error: string } } }).response.data.error;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

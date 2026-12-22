/** Complaints raised by customers and vendors (Phase 7). Admins handle them at `/admin/complaints`. */
import { ComplaintStatus } from './admin.models';

export const COMPLAINT_SUBJECT_MAX = 120;
export const COMPLAINT_DESCRIPTION_MIN = 10;
export const COMPLAINT_DESCRIPTION_MAX = 2000;
export const COMPLAINTS_PAGE_SIZE = 10;

/** One of the signed-in user's own complaints. */
export interface MyComplaint {
  id: number;
  subject: string;
  description: string;
  status: ComplaintStatus;
  bookingId: number | null;
  bookingRef: string | null;
  /** The other side of the booking: the vendor for a customer, the customer for a vendor. */
  otherPartyName: string | null;
  /** What the admin wrote when resolving or closing it. */
  resolution: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `bookingId` is null for a complaint that isn't about one booking. */
export interface RaiseComplaintRequest {
  bookingId: number | null;
  subject: string;
  description: string;
}

import { PriceUnit } from '../api/api.models';
import { minutesOf } from './dates';

export interface EstimateInput {
  price: number;
  priceUnit: PriceUnit;
  /** The guest count the request will use (the event's when left empty). */
  guests: number | null;
  /** The booked times; no start means the whole day, no end means until midnight. */
  startTime: string | null;
  endTime: string | null;
}

/**
 * A preview of the estimate the backend works out when a package is requested: fixed and per-day
 * prices as they are, per-guest price × guests, per-hour price × whole hours started (only when
 * both times are known). Null when it can't be worked out. The vendor still has to accept or
 * send a quotation; this is never shown as a final price.
 */
export function estimatePackage(input: EstimateInput): number | null {
  switch (input.priceUnit) {
    case 'FIXED':
    case 'PER_DAY':
      return input.price;
    case 'PER_GUEST':
      return input.guests ? Math.round(input.price * input.guests * 100) / 100 : null;
    case 'PER_HOUR': {
      const start = minutesOf(input.startTime);
      const end = minutesOf(input.endTime);
      if (start === null || end === null || end <= start) {
        return null;
      }
      return Math.round(input.price * Math.ceil((end - start) / 60) * 100) / 100;
    }
    default:
      return null;
  }
}

package com.eventora.vendor;

/** How a package price is applied: once, per guest, per hour or per day. */
public enum PriceUnit {
    FIXED,
    PER_GUEST,
    PER_HOUR,
    PER_DAY
}

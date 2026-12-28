package com.eventora.vendor;

/** How a vendor's location is shown on maps. */
public enum LocationPrecision {
    /** The point itself: only when the vendor chooses it, such as a venue or a studio. */
    EXACT,
    /** Rounded to 0.01 degree (about 1 km): the neighbourhood, never the street. The default. */
    AREA
}

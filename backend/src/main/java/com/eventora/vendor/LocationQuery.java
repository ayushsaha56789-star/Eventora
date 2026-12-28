package com.eventora.vendor;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * The address a vendor's location is looked up from, and its fingerprint.
 *
 * <p>The fingerprint is SHA-256 (lower-case hex) of {@code address + "\n" + city}, the stored text
 * exactly as it is. V15__vendor_location.sql works it out the same way in SQL
 * ({@code encode(sha256(convert_to(address || chr(10) || city, 'UTF8')), 'hex')}), so the database
 * can find the vendors whose address changed since it was last looked up.
 */
public final class LocationQuery {

    private LocationQuery() {}

    /** Whether there is an address to look up. Blank means only spaces, as {@code btrim} sees it in SQL. */
    public static boolean hasAddress(String address) {
        return address != null && !address.chars().allMatch(c -> c == ' ');
    }

    /** The text sent to the geocoder: "address, city". Null when there is no address. */
    public static String text(String address, String city) {
        if (!hasAddress(address)) {
            return null;
        }
        String cleanCity = city == null ? "" : city.strip();
        String cleanAddress = address.strip();
        return cleanCity.isEmpty() ? cleanAddress : cleanAddress + ", " + cleanCity;
    }

    /** The fingerprint of this address and city, or null when there is no address. */
    public static String hash(String address, String city) {
        if (!hasAddress(address)) {
            return null;
        }
        String value = address + "\n" + (city == null ? "" : city);
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }

    /** Whether the stored location belongs to the vendor's current address and city. */
    public static boolean isCurrent(VendorProfile v) {
        String hash = hash(v.getAddress(), v.getCity());
        return hash != null && hash.equals(v.getGeocodeQueryHash());
    }
}

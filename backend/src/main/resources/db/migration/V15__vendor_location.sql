-- Where a vendor's business is, for the maps (B5, product phase 8).
--
-- latitude and longitude exist since V3. The server fills them from the vendor's saved address with
-- OpenStreetMap Nominatim (geocoding/GeocodingQueue), once per address change; nothing else writes
-- them. Only the address and city are sent to the geocoder, nothing else about the vendor.
-- (V12 to V14 belong to other backend phases; Flyway runs with out-of-order, so the order they land
-- in does not matter.)

ALTER TABLE vendor_profiles
    -- How the location is shown. AREA: rounded to 0.01 degree (about 1 km), so a home business never
    -- shows its street. EXACT: the point itself, only when the vendor chooses it.
    ADD COLUMN location_precision VARCHAR(10) NOT NULL DEFAULT 'AREA',
    -- When the address was last looked up (found or not).
    ADD COLUMN geocoded_at        TIMESTAMPTZ,
    -- SHA-256 (hex) of the address and city that were looked up: address || chr(10) || city.
    -- The location belongs to the address only while this matches; after an address change it is
    -- not shown until the new address has been looked up.
    ADD COLUMN geocode_query_hash VARCHAR(64),
    ADD CONSTRAINT ck_vendor_profiles_location_precision CHECK (location_precision IN ('EXACT', 'AREA')),
    ADD CONSTRAINT ck_vendor_profiles_geocode_query_hash
        CHECK (geocode_query_hash IS NULL OR geocode_query_hash ~ '^[0-9a-f]{64}$'),
    -- A looked-up address always has its time; coordinates come in pairs.
    ADD CONSTRAINT ck_vendor_profiles_geocoded
        CHECK ((geocode_query_hash IS NULL) = (geocoded_at IS NULL)),
    ADD CONSTRAINT ck_vendor_profiles_coordinates
        CHECK ((latitude IS NULL) = (longitude IS NULL));

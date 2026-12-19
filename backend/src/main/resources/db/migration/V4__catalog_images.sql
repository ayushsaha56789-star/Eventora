-- Cover images for the catalogue entries that had none in V2.
-- The files are free-licence photos (Pexels License) shipped with the frontend under
-- frontend/public/images/; see frontend/public/images/CREDITS.md. Categories that still
-- have no image fall back to their Lucide icon in the UI.
-- V2 is not edited, because Flyway checksums would then fail on databases that already ran it.

UPDATE event_categories SET image_url = '/images/events/' || code || '.webp', updated_at = now()
WHERE image_url IS NULL
  AND code IN ('graduation', 'private-party', 'retirement', 'rakhi', 'business-meeting', 'custom');

UPDATE vendor_categories SET image_url = '/images/services/' || code || '.webp', updated_at = now()
WHERE image_url IS NULL
  AND code IN ('salons', 'gifts', 'transport', 'furniture', 'other');

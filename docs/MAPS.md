# Maps and vendor locations

Eventora's maps use [Leaflet](https://leafletjs.com/) with [OpenStreetMap](https://www.openstreetmap.org/) tiles. Both are free and need no API key. This page explains where a vendor's pin comes from and how to turn that on. It is optional: without it, every map still works and shows approximate city areas.

## What visitors see

- **Search results, Map view** (`/vendors?view=map`): each city on the current page is an approximate area with a count. Vendors whose location is known also get their own pin, and choosing one opens their page.
- **A vendor's page, "Where they work"**: the base city and service areas as approximate areas, plus the vendor's own pin when their location is known.
- Nothing from OpenStreetMap loads until the visitor presses **Show map**, because their internet address then goes to OpenStreetMap. The map credit "© OpenStreetMap contributors" is always shown.

## Where a location comes from

The server looks up the address saved in the vendor's profile with [Nominatim](https://nominatim.org/), OpenStreetMap's search. The browser never calls Nominatim, and customers never type coordinates.

- **Off by default.** Turn it on with `EVENTORA_GEOCODING_ENABLED=true`. While it is off, no request is made and no location is shown: the vendor page has none and the map has no pins, also for vendors looked up while it was on. Their points stay in the database and show again when it is turned back on, unless the address has changed since.
- **Who is looked up:** approved vendors with an address. Demo vendors never are (they have no address).
- **What is sent:** only the address and city text, such as `12 MG Road, Pune`, and the countries to search. Never the vendor's name, phone, email or account.
- **How often:** once per address change. At most 5 lookups for one vendor in any 24 hours, however often the address changes. After that, the newest address waits until the oldest of those lookups is a day old. The count is kept in memory, so it starts again when the backend restarts. The result is kept in the database, and so is "not found", so an address is asked for once while it stays the same (failed requests are retried, below). A fingerprint of the address and city (SHA-256) records which address the point belongs to.
- **How fast:** at most one request a second, from one queue. Every 30 seconds the server checks for addresses to look up. A failed lookup is tried again after 10 minutes, then 20, and so on up to once a day. After a failure the whole queue pauses for a minute, or for 15 minutes when Nominatim answers 403 or 429 (refused or too many requests).

## Privacy

- **`AREA` (the default)** is rounded on the server to 0.01°, about 1 km, before it is sent. The point as looked up never leaves the server. The map search compares the map area with the rounded point too, so a small area can't find the stored one.
- **`EXACT`** is the point as looked up, for venues and studios that want customers to find them. It is shown only when the vendor picks it, under "On the map" in their studio profile (`locationPrecision` on `PUT /api/vendors/me/profile`). The form recommends `AREA` and says to pick `EXACT` only for a place customers visit, never a home.
- When the address or city changes, the old location is hidden at once, until the new address is looked up. When the address is removed, the point is forgotten.
- The server's log names vendors by number only, never by address.

## Turn it on

In `.env` or the environment:

```properties
EVENTORA_GEOCODING_ENABLED=true
# Name your installation and how to reach whoever runs it (a web address).
EVENTORA_GEOCODING_USER_AGENT=Eventora at example.com (https://example.com/contact)
```

Restart the backend. Within a minute, approved vendors with an address start getting a location (or are marked as not found), one a second. The log shows failures only, such as `Vendor 12: geocoding failed (The geocoding service answered HTTP 503); pausing 1 min`. For each lookup, set `logging.level.com.eventora.geocoding=DEBUG`.

| Setting | Default | What it does |
|---|---|---|
| `EVENTORA_GEOCODING_ENABLED` | `false` | Looks up addresses when `true`. |
| `EVENTORA_GEOCODING_USER_AGENT` | `Eventora/1.0 (self-hosted event planning app)` | Sent with every request. Nominatim asks each application to identify itself, so set your own: left at the default with the public server, the backend logs a warning when it starts. |
| `EVENTORA_GEOCODING_URL` | `https://nominatim.openstreetmap.org/search` | Another Nominatim server, such as your own. `http` or `https` only. |
| `EVENTORA_GEOCODING_COUNTRIES` | `in` | Countries to search, as ISO 3166-1 codes separated by commas (`in,np`). Empty: anywhere. |

The time between requests is never under one second, whatever is set in `application.yml`.

## Nominatim's usage policy

The public Nominatim server is free, but run by volunteers. Its [usage policy](https://operations.osmfoundation.org/policies/nominatim/) asks for at most one request a second, an identifying User-Agent, cached results and no bulk lookups. Eventora keeps to the first three by design, but the User-Agent has to come from you: the default is the same for every installation, so with the public server and no `EVENTORA_GEOCODING_USER_AGENT` the backend logs a warning when it starts. For a large site, or to import many vendors at once, run your own Nominatim server and point `EVENTORA_GEOCODING_URL` at it.

**Run the lookup on one backend only.** Each backend that has it turned on runs its own queue, so two backends would together send two requests a second. Turn it on for one of them.

The results are OpenStreetMap data, © OpenStreetMap contributors, under the [Open Database License](https://www.openstreetmap.org/copyright).

## Try it on your own machine

Turning it on sends real addresses to the public Nominatim server, so use a made-up business at a public address (a landmark), not anyone's home.

1. Turn it on as above and start the backend.
2. Register a vendor in the app.
3. Give them a public address and approve them. Until the vendor studio's profile form (B2) and the admin approval page (B3) exist, that is one SQL line:
   `update vendor_profiles set address = 'Shaniwar Wada', city = 'Pune', verification_status = 'APPROVED' where slug = '…';`
4. Within a minute their page shows a pin (a rough area), and so does the results map around their city.

## The API and the database

- `GET /api/vendors/{slug}` has `location: {latitude, longitude, precision}` when it is shown, and `GET /api/vendors/map?bbox=west,south,east,north` returns the pins inside an area. See [API.md, "Vendor location"](API.md).
- Migration `V15__vendor_location.sql` adds to `vendor_profiles`:
  - `location_precision`: `AREA` (default) or `EXACT`;
  - `geocoded_at`: when the address was last looked up;
  - `geocode_query_hash`: the fingerprint of the address and city that were looked up.

  Latitude and longitude already existed. Checks keep the fingerprint and the time set together, and latitude and longitude set together.

## Limits

- Vendors save their address and choose `AREA` or `EXACT` in the studio profile. With geocoding off (the default), a saved address is never looked up, so the choice changes nothing on the map until geocoding is turned on.
- One result per address, the one Nominatim ranks first. A vague address gives a vague point, which is one reason `AREA` is the default.
- A vendor waiting to retry after a failed lookup waits for it even if they change their address in the meantime (at most a day).
- A vendor who changes their address more than 5 times in a day waits up to a day for the newest one to be looked up.
- The results map pins only the vendors on the current page of results, around up to six groups of nearby cities.

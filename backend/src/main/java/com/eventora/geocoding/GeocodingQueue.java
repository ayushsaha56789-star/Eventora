package com.eventora.geocoding;

import com.eventora.config.GeocodingProperties;
import com.eventora.geocoding.Geocoder.Coordinates;
import com.eventora.geocoding.Geocoder.GeocodingException;
import com.eventora.geocoding.VendorGeocodingRepository.Address;
import com.eventora.vendor.LocationQuery;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Looks vendor addresses up, one at a time, when {@code eventora.geocoding.enabled} is on (B5).
 *
 * <ul>
 *   <li>At most one request every {@code interval} (never under one second), from this one queue,
 *       as Nominatim's usage policy asks.</li>
 *   <li>Each address once: the result, or the fact that nothing was found, is kept in the database
 *       with the address's fingerprint ({@link LocationQuery#hash}), and is asked again only when the
 *       address or city changes.</li>
 *   <li>At most {@value #LOOKUPS_PER_VENDOR} lookups for one vendor in any 24 hours, however often
 *       its address changes, so one account can't use up the service's goodwill for everyone. After
 *       that, its newest address waits until the oldest of those lookups is a day old. The count is
 *       kept in memory, like the waits below, so a restart starts it again.</li>
 *   <li>Only approved vendors, never demo ones. Only the address text is sent; the log names the
 *       vendor by id and never shows the address.</li>
 *   <li>When the service fails, the queue waits ({@value #PAUSE_MINUTES} minute, or
 *       {@value #BLOCKED_PAUSE_MINUTES} when it refuses or asks to slow down) and that address waits
 *       longer each time, from 10 minutes up to a day.</li>
 * </ul>
 *
 * With more than one backend running, each has its own queue; run geocoding on one of them only.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GeocodingQueue {

    static final int SCAN_BATCH = 50;
    static final long PAUSE_MINUTES = 1;
    static final long BLOCKED_PAUSE_MINUTES = 15;
    static final Duration RETRY_STEP = Duration.ofMinutes(10);
    static final Duration RETRY_MAX = Duration.ofDays(1);
    /** Lookups one vendor may have in {@link #BUDGET_WINDOW}. */
    static final int LOOKUPS_PER_VENDOR = 5;
    static final Duration BUDGET_WINDOW = Duration.ofDays(1);

    private final VendorGeocodingRepository vendors;
    private final GeocodingProperties properties;
    private final Geocoder geocoder;
    private final Clock clock;

    /** Vendor ids found by the last scan, still to be looked at. */
    private final Deque<Long> waiting = new ArrayDeque<>();
    /** Vendors left out for a while: this address failed, or must not be asked again. */
    private final Map<Long, Hold> holds = new HashMap<>();
    /** When each vendor's lookups of the last day were sent, oldest first. */
    private final Map<Long, Deque<Instant>> sent = new HashMap<>();
    private Instant nextRequestAt = Instant.MIN;
    private Instant nextScanAt = Instant.MIN;
    private Instant pausedUntil = Instant.MIN;

    /** What one step did. */
    public enum Step {
        /** Too soon after the last request, or paused after a failure. */
        WAIT,
        /** Nothing to look up. */
        IDLE,
        FOUND,
        NOT_FOUND,
        /** The service did not answer; tried again later. */
        FAILED,
        /** Answered, but the address changed meanwhile, so the answer was dropped. */
        CHANGED
    }

    /** An address left out until {@code until}; {@code failures} in a row so far. */
    private record Hold(String hash, Instant until, int failures) {}

    @Scheduled(initialDelayString = "${eventora.geocoding.tick:PT1S}", fixedDelayString = "${eventora.geocoding.tick:PT1S}")
    public void run() {
        if (properties.enabled()) {
            tick();
        }
    }

    /** One step: at most one request, and only when the last one was at least {@code interval} ago. */
    public synchronized Step tick() {
        Instant now = clock.instant();
        if (now.isBefore(nextRequestAt) || now.isBefore(pausedUntil)) {
            return Step.WAIT;
        }
        if (waiting.isEmpty() && !now.isBefore(nextScanAt)) {
            scan(now);
        }
        while (!waiting.isEmpty()) {
            Optional<Address> next = vendors.findAddress(waiting.poll());
            if (next.isEmpty() || !LocationQuery.hasAddress(next.get().getAddress())) {
                continue;
            }
            Address address = next.get();
            String hash = LocationQuery.hash(address.getAddress(), address.getCity());
            if (hash.equals(address.getHash())) {
                // The database said this address changed, but it has not: the SQL and Java
                // fingerprints differ. Leave it for a day rather than read it again every scan.
                log.warn("Vendor {}: address fingerprints disagree; geocoding skipped for a day", address.getId());
                holds.put(address.getId(), new Hold(hash, now.plus(RETRY_MAX), 0));
                continue;
            }
            Hold hold = holds.get(address.getId());
            if (hold != null && hold.hash().equals(hash) && now.isBefore(hold.until())) {
                continue;
            }
            if (budgetSpent(address.getId(), now)) {
                continue;
            }
            nextRequestAt = now.plus(properties.interval());
            return lookUp(address, hash, hold, now);
        }
        return Step.IDLE;
    }

    private Step lookUp(Address address, String hash, Hold hold, Instant now) {
        Long id = address.getId();
        Deque<Instant> times = sent.computeIfAbsent(id, k -> new ArrayDeque<>());
        times.addLast(now);
        if (times.size() == LOOKUPS_PER_VENDOR) {
            log.info("Vendor {}: {} lookups within a day; the next waits until {}", id, LOOKUPS_PER_VENDOR,
                    times.peekFirst().plus(BUDGET_WINDOW));
        }
        Optional<Coordinates> found;
        try {
            found = geocoder.find(LocationQuery.text(address.getAddress(), address.getCity()));
        } catch (GeocodingException e) {
            int failures = hold != null && hold.hash().equals(hash) ? hold.failures() + 1 : 1;
            holds.put(id, new Hold(hash, now.plus(retryAfter(failures)), failures));
            long pause = e.status() == 403 || e.status() == 429 ? BLOCKED_PAUSE_MINUTES : PAUSE_MINUTES;
            pausedUntil = now.plus(Duration.ofMinutes(pause));
            log.warn("Vendor {}: geocoding failed ({}); pausing {} min", id, e.getMessage(), pause);
            return Step.FAILED;
        }
        holds.remove(id);
        int saved = found
                .map(c -> vendors.saveFound(id, address.getAddress(), address.getCity(), c.latitude(), c.longitude(),
                        hash, now))
                .orElseGet(() -> vendors.saveNotFound(id, address.getAddress(), address.getCity(), hash, now));
        if (saved == 0) {
            log.debug("Vendor {}: address changed while it was looked up", id);
            return Step.CHANGED;
        }
        log.debug("Vendor {}: {}", id, found.isPresent() ? "location found" : "no location found");
        return found.isPresent() ? Step.FOUND : Step.NOT_FOUND;
    }

    /** True while this vendor has had {@value #LOOKUPS_PER_VENDOR} lookups in the last day. */
    private boolean budgetSpent(Long id, Instant now) {
        Deque<Instant> times = sent.get(id);
        if (times == null) {
            return false;
        }
        forgetOld(times, now);
        if (times.isEmpty()) {
            sent.remove(id);
            return false;
        }
        return times.size() >= LOOKUPS_PER_VENDOR;
    }

    /** Drops the lookups that are a day old or more. */
    private static void forgetOld(Deque<Instant> times, Instant now) {
        Instant dayAgo = now.minus(BUDGET_WINDOW);
        while (!times.isEmpty() && !times.peekFirst().isAfter(dayAgo)) {
            times.pollFirst();
        }
    }

    /** 10 minutes, then 20, 40 ... up to a day. */
    static Duration retryAfter(int failures) {
        int doublings = Math.min(Math.max(failures - 1, 0), 20);
        Duration wait = RETRY_STEP.multipliedBy(1L << doublings);
        return wait.compareTo(RETRY_MAX) > 0 ? RETRY_MAX : wait;
    }

    /** Reads the next addresses to look up, leaving out those on hold or out of lookups for the day. */
    private void scan(Instant now) {
        nextScanAt = now.plus(properties.scan());
        int cleared = vendors.clearRemoved();
        if (cleared > 0) {
            log.debug("Forgot the location of {} vendors whose address was taken away", cleared);
        }
        holds.entrySet().removeIf(e -> !now.isBefore(e.getValue().until()));
        sent.entrySet().removeIf(e -> {
            forgetOld(e.getValue(), now);
            return e.getValue().isEmpty();
        });
        List<Long> excluded = new ArrayList<>(holds.keySet());
        sent.forEach((id, times) -> {
            if (times.size() >= LOOKUPS_PER_VENDOR) {
                excluded.add(id);
            }
        });
        excluded.add(-1L);
        waiting.addAll(vendors.findStale(excluded, SCAN_BATCH));
    }
}

package com.eventora.guest;

import com.eventora.common.validation.PlainText;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;

/** Request and response shapes for the guest list, the invitation and the public RSVP page. */
public final class GuestDtos {

    private GuestDtos() {
    }

    // ---- Host side -------------------------------------------------------------------------

    /**
     * A guest (one person or a family). {@code phone} may be typed as people write it; it is
     * stored as digits with the country code (see {@link Phones}). {@code partySize} defaults to 1.
     */
    public record GuestRequest(
            @NotBlank(message = "Enter the guest's name.") @Size(max = 120) @PlainText(lines = false) String name,
            @Size(max = 25) String phone,
            @Email(message = "Enter a valid email address.") @Size(max = 254) @PlainText(lines = false) String email,
            @Size(max = 60) @PlainText(lines = false) String groupLabel,
            @Min(value = 1, message = "A party has 1 to 50 people.")
            @Max(value = 50, message = "A party has 1 to 50 people.") Integer partySize) {
    }

    /** Up to 200 guests at once, for example pasted from a contact list. All or none are added. */
    public record BulkGuestsRequest(
            @NotNull @Size(min = 1, max = 200, message = "Add 1 to 200 guests at a time.")
            List<@Valid @NotNull GuestRequest> guests) {
    }

    /** The host records a reply, for example after a phone call. PENDING clears the reply. */
    public record HostReplyRequest(
            @NotNull(message = "Choose a reply.") RsvpResponse response,
            @Min(1) @Max(50) Integer attendeeCount,
            Dietary dietary,
            @Size(max = 500) @PlainText String note) {
    }

    public record InvitedRequest(@NotNull Boolean invited) {
    }

    /**
     * {@code rsvpToken} is the guest's private link code; it is shown only to members who can
     * edit the event. The link itself is {@code <site>/rsvp/<rsvpToken>}.
     */
    public record GuestDto(Long id, String name, String phone, String email, String groupLabel, int partySize,
                           RsvpResponse response, Integer attendeeCount, Dietary dietary, String rsvpNote,
                           Instant respondedAt, Instant invitedAt, String rsvpToken, Instant createdAt,
                           Instant updatedAt) {
    }

    /**
     * Counts for the guest list. Parties are guest entries; people add up party sizes.
     * {@code expectedPeople} is the sum of attendee counts of those attending; {@code awaitingPeople}
     * the people in parties that have not replied. {@code dietary} counts attending people by choice.
     */
    public record RsvpSummaryDto(int parties, int invitedParties, int pending, int attending, int declined,
                                 int invitedPeople, int expectedPeople, int awaitingPeople,
                                 Map<Dietary, Integer> dietary) {
    }

    /** Guests by name. {@code canEdit} is false for viewers and once the event is cancelled or completed. */
    public record GuestListDto(Long eventId, boolean canEdit, RsvpSummaryDto summary, List<GuestDto> guests) {
    }

    public record InvitationRequest(
            @NotBlank(message = "Enter a title for the invitation.") @Size(max = 120) @PlainText(lines = false)
            String title,
            @Pattern(regexp = "^(classic|floral|festive|minimal)$", message = "Choose classic, floral, festive or minimal.")
            String templateCode,
            @Size(max = 120) @PlainText(lines = false) String hostNames,
            @Size(max = 1000) @PlainText String message,
            @Size(max = 300) @PlainText String venueText,
            @Size(max = 120) @PlainText(lines = false) String dressCode,
            LocalDate rsvpDeadline,
            Boolean collectDietary) {
    }

    /** {@code saved} is false until the host saves one; the fields are then the defaults from the event. */
    public record InvitationDto(Long eventId, boolean saved, String templateCode, String title, String hostNames,
                                String message, String venueText, String dressCode, LocalDate rsvpDeadline,
                                boolean collectDietary, Instant updatedAt) {
    }

    // ---- Public RSVP page ------------------------------------------------------------------

    /** A guest's reply. {@code attendeeCount} defaults to the party size when attending. */
    public record RsvpRequest(
            @NotNull(message = "Choose whether you will come.") RsvpResponse response,
            @Min(value = 1, message = "Enter how many people will come.") @Max(50) Integer attendeeCount,
            Dietary dietary,
            @Size(max = 500, message = "Use at most 500 characters.") @PlainText String note) {
    }

    /** Why replies are no longer taken through the link. */
    public enum ClosedReason {
        EVENT_CANCELLED,
        EVENT_COMPLETED,
        EVENT_PAST,
        DEADLINE_PASSED
    }

    /**
     * Only what a guest needs: no ids, budget, bookings, other guests or the host's contact details.
     * {@code eventTypeCode} is the listed type's code (the page names it in the guest's language), or
     * null for a type the host wrote in themselves; {@code eventType} is the English or written name.
     */
    public record RsvpEventDto(String eventType, String eventTypeCode, LocalDate date, LocalTime startTime, LocalTime endTime, String city,
                               boolean demo) {
    }

    public record RsvpInvitationDto(String templateCode, String title, String hostNames, String message,
                                    String venueText, String dressCode, LocalDate rsvpDeadline,
                                    boolean collectDietary) {
    }

    /** The RSVP page. {@code open} is false once replies are closed, with {@code closedReason}. */
    public record RsvpPageDto(String guestName, int partySize, RsvpResponse response, Integer attendeeCount,
                              Dietary dietary, String note, Instant respondedAt, boolean open,
                              ClosedReason closedReason, RsvpInvitationDto invitation, RsvpEventDto event) {
    }
}

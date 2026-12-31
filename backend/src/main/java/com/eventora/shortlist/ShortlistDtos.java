package com.eventora.shortlist;

import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import com.eventora.common.validation.PlainText;
import com.eventora.vendor.PriceUnit;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public final class ShortlistDtos {

    private ShortlistDtos() {
    }

    /** {@code canAdd}: owner and editors; {@code canVote}: every member. Both only while the event is being planned. */
    public record ShortlistDto(Long eventId, boolean canAdd, boolean canVote, int limit, List<ItemDto> items) {
    }

    /**
     * One option. {@code available} turns false once the vendor or the package is no longer
     * offered; {@code canRemove} is true for the owner, editors and whoever added it, while the
     * event is being planned.
     */
    public record ItemDto(Long id, VendorDto vendor, @JsonProperty("package") PackageDto servicePackage, String note,
                          AddedByDto addedBy, Instant addedAt, int up, int down, Vote myVote, List<VoteDto> votes,
                          boolean available, boolean canRemove) {
    }

    public record VendorDto(String slug, String businessName, String city, VendorCategoryDto primaryCategory,
                            BigDecimal ratingAvg, int reviewCount, String coverImageUrl, boolean demo) {
    }

    public record PackageDto(Long id, String name, BigDecimal price, PriceUnit priceUnit, boolean demo) {
    }

    public record AddedByDto(Long memberId, String name) {
    }

    public record VoteDto(Long memberId, String name, Vote vote, boolean you) {
    }

    /** {@code packageId} null: the vendor in general. */
    public record AddRequest(
            @NotBlank @Size(max = 160) String vendorSlug,
            @Positive Long packageId,
            @Size(max = 300) @PlainText String note) {
    }

    /** {@code vote} null takes the member's vote back. */
    public record VoteRequest(Vote vote) {
    }
}

package com.eventora.shortlist;

import com.eventora.catalog.CatalogDtos.VendorCategoryDto;
import com.eventora.common.exception.ApiException;
import com.eventora.event.EventAccess;
import com.eventora.event.EventMember;
import com.eventora.shortlist.ShortlistDtos.AddRequest;
import com.eventora.shortlist.ShortlistDtos.AddedByDto;
import com.eventora.shortlist.ShortlistDtos.ItemDto;
import com.eventora.shortlist.ShortlistDtos.PackageDto;
import com.eventora.shortlist.ShortlistDtos.ShortlistDto;
import com.eventora.shortlist.ShortlistDtos.VendorDto;
import com.eventora.shortlist.ShortlistDtos.VoteDto;
import com.eventora.shortlist.ShortlistDtos.VoteRequest;
import com.eventora.vendor.ServicePackage;
import com.eventora.vendor.ServicePackageRepository;
import com.eventora.vendor.VendorProfile;
import com.eventora.vendor.VendorService;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The event's shared shortlist. Every member sees it and votes; the owner and editors add
 * options; whoever added an option, the owner and editors remove it. Nothing changes once the
 * event is cancelled or completed. Adding takes the event's row lock, so the limit and the
 * one-row-per-option rule hold when two people add at once; votes and removals lock the option.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class ShortlistService {

    public static final int MAX_ITEMS = 50;

    private final EventAccess access;
    private final ShortlistItemRepository items;
    private final ShortlistVoteRepository votes;
    private final VendorService vendors;
    private final ServicePackageRepository packages;

    @Transactional(readOnly = true)
    public ShortlistDto list(Long userId, Long eventId) {
        EventMember me = access.member(userId, eventId);
        Map<Long, List<ShortlistVote>> byItem = votes.findAllOfEvent(eventId).stream()
                .collect(Collectors.groupingBy(v -> v.getItem().getId()));
        List<ItemDto> options = items.findAllOfEvent(eventId).stream()
                .map(i -> item(i, byItem.getOrDefault(i.getId(), List.of()), me))
                .toList();
        return new ShortlistDto(eventId, EventAccess.canEdit(me), EventAccess.isOpen(me.getEvent()), MAX_ITEMS,
                options);
    }

    /** Adds an approved vendor, or one of its packages on offer. Each option is on the list once. */
    public ItemDto add(Long userId, Long eventId, AddRequest request) {
        EventMember me = access.editor(userId, eventId);
        access.lock(me.getEvent());
        EventAccess.requireOpen(me.getEvent());
        VendorProfile vendor = vendors.findApproved(request.vendorSlug());
        ServicePackage pkg = request.packageId() == null ? null : packageOf(vendor, request.packageId());
        boolean listed = pkg == null
                ? items.existsByEventIdAndVendorProfileIdAndServicePackageIsNull(eventId, vendor.getId())
                : items.existsByEventIdAndVendorProfileIdAndServicePackageId(eventId, vendor.getId(), pkg.getId());
        if (listed) {
            throw ApiException.conflict("SHORTLIST_DUPLICATE", "That option is already on the shortlist.");
        }
        if (items.countByEventId(eventId) >= MAX_ITEMS) {
            throw ApiException.conflict("SHORTLIST_LIMIT",
                    "The shortlist can have up to " + MAX_ITEMS + " options. Remove one to add another.");
        }
        ShortlistItem item = items.saveAndFlush(new ShortlistItem(me.getEvent(), vendor, pkg, blankToNull(request.note()),
                me.getId(), me.getUser().getFullName()));
        return item(item, List.of(), me);
    }

    public void remove(Long userId, Long eventId, Long itemId) {
        EventMember me = access.member(userId, eventId);
        EventAccess.requireOpen(me.getEvent());
        ShortlistItem item = lockItem(eventId, itemId);
        if (!canRemove(item, me)) {
            throw ApiException.forbidden("EVENT_READ_ONLY", "Only the organiser, editors and whoever added an option can remove it.");
        }
        items.delete(item);
        items.flush();
    }

    /** Sets the member's vote; the same vote again changes nothing, and null takes it back. */
    public ItemDto vote(Long userId, Long eventId, Long itemId, VoteRequest request) {
        EventMember me = access.member(userId, eventId);
        EventAccess.requireOpen(me.getEvent());
        ShortlistItem item = lockItem(eventId, itemId);
        if (!item.isAvailable()) {
            throw ApiException.conflict("SHORTLIST_UNAVAILABLE", "This option is no longer offered, so it can't get votes.");
        }
        Optional<ShortlistVote> mine = votes.findByItemIdAndMemberId(itemId, me.getId());
        if (request.vote() == null) {
            mine.ifPresent(votes::delete);
        } else if (mine.isPresent()) {
            mine.get().setVote(request.vote());
        } else {
            votes.save(new ShortlistVote(item, me, request.vote()));
        }
        votes.flush();
        return item(item, votes.findAllOfItem(itemId), me);
    }

    // ------------------------------------------------------------------ helpers

    private ShortlistItem lockItem(Long eventId, Long itemId) {
        return items.lockByIdAndEventId(itemId, eventId).orElseThrow(() -> ApiException.notFound("Shortlist option"));
    }

    /** A package on offer from this vendor. */
    private ServicePackage packageOf(VendorProfile vendor, Long packageId) {
        ServicePackage pkg = packages.findById(packageId)
                .filter(p -> p.isActive() && p.getService().isActive())
                .orElseThrow(() -> ApiException.notFound("Package"));
        if (!pkg.getService().getVendorProfile().getId().equals(vendor.getId())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "PACKAGE_NOT_OF_VENDOR", "That package doesn't belong to this vendor.");
        }
        return pkg;
    }

    private static boolean canRemove(ShortlistItem item, EventMember me) {
        return EventAccess.isOpen(me.getEvent())
                && (me.getRole().canEdit() || item.getAddedByMemberId().equals(me.getId()));
    }

    private static String blankToNull(String text) {
        return text == null || text.isBlank() ? null : text.strip();
    }

    private static ItemDto item(ShortlistItem i, List<ShortlistVote> itemVotes, EventMember me) {
        VendorProfile v = i.getVendorProfile();
        ServicePackage p = i.getServicePackage();
        List<VoteDto> voteList = itemVotes.stream()
                .map(x -> new VoteDto(x.getMember().getId(), voterName(x.getMember()), x.getVote(),
                        x.getMember().getId().equals(me.getId())))
                .toList();
        int up = (int) voteList.stream().filter(x -> x.vote() == Vote.UP).count();
        Vote myVote = voteList.stream().filter(VoteDto::you).map(VoteDto::vote).findFirst().orElse(null);
        VendorDto vendor = new VendorDto(v.getSlug(), v.getBusinessName(), v.getCity(),
                VendorCategoryDto.from(v.getPrimaryCategory()), v.getRatingAvg(), v.getReviewCount(),
                v.getCoverImageUrl(), v.isDemo());
        PackageDto pkg = p == null ? null : new PackageDto(p.getId(), p.getName(), p.getPrice(), p.getPriceUnit(), p.isDemo());
        return new ItemDto(i.getId(), vendor, pkg, i.getNote(), new AddedByDto(i.getAddedByMemberId(), i.getAddedByName()),
                i.getCreatedAt(), up, voteList.size() - up, myVote, voteList, i.isAvailable(), canRemove(i, me));
    }

    /** Voters have joined the event, so they have an account. */
    private static String voterName(EventMember member) {
        return member.getUser() != null ? member.getUser().getFullName() : "Member";
    }
}

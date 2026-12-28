package com.eventora.vendor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eventora.common.exception.ApiException;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.util.ReflectionTestUtils;

/** B5: how a location is shown, the address fingerprint, and the map area parameter. */
class VendorLocationTest {

    private static BigDecimal d(String value) {
        return new BigDecimal(value);
    }

    @Test
    void areaIsRoundedToTwoPlacesHalfAwayFromZero() {
        VendorLocationDto shown = VendorLocationDto.of(d("18.524612"), d("73.856700"), LocationPrecision.AREA);
        assertThat(shown.latitude()).isEqualByComparingTo("18.52");
        assertThat(shown.longitude()).isEqualByComparingTo("73.86");
        assertThat(shown.latitude().scale()).isEqualTo(2);
        assertThat(shown.precision()).isEqualTo(LocationPrecision.AREA);

        // Ties go away from zero, as PostgreSQL's round(numeric, 2) does (the map area is compared in SQL).
        assertThat(VendorLocationDto.round(d("12.345000"))).isEqualByComparingTo("12.35");
        assertThat(VendorLocationDto.round(d("-12.345000"))).isEqualByComparingTo("-12.35");
        assertThat(VendorLocationDto.round(d("12.344999"))).isEqualByComparingTo("12.34");
    }

    @Test
    void exactIsTheStoredPoint() {
        VendorLocationDto shown = VendorLocationDto.of(d("18.524612"), d("73.856700"), LocationPrecision.EXACT);
        assertThat(shown.latitude()).isEqualTo(d("18.524612"));
        assertThat(shown.longitude()).isEqualTo(d("73.856700"));
        assertThat(shown.precision()).isEqualTo(LocationPrecision.EXACT);
    }

    @Test
    void nothingIsShownWithoutEveryPart() {
        assertThat(VendorLocationDto.of(null, d("73.8567"), LocationPrecision.AREA)).isNull();
        assertThat(VendorLocationDto.of(d("18.5246"), null, LocationPrecision.EXACT)).isNull();
        // Without a precision not even a rounded point is shown.
        assertThat(VendorLocationDto.of(d("18.5246"), d("73.8567"), null)).isNull();
    }

    @Test
    void aLocationIsShownOnlyForTheAddressItWasLookedUpFor() {
        VendorProfile v = new VendorProfile();
        v.setAddress("12 MG Road");
        v.setCity("Pune");
        ReflectionTestUtils.setField(v, "latitude", d("18.524612"));
        ReflectionTestUtils.setField(v, "longitude", d("73.856700"));
        assertThat(VendorLocationDto.shownFor(v)).as("never looked up").isNull();

        ReflectionTestUtils.setField(v, "geocodeQueryHash", LocationQuery.hash("12 MG Road", "Pune"));
        assertThat(VendorLocationDto.shownFor(v).latitude()).isEqualByComparingTo("18.52");

        v.setAddress("40 FC Road");
        assertThat(VendorLocationDto.shownFor(v)).as("address changed since").isNull();
        v.setAddress("12 MG Road");
        v.setCity("Mumbai");
        assertThat(VendorLocationDto.shownFor(v)).as("city changed since").isNull();
        v.setCity("Pune");
        v.setAddress(null);
        assertThat(VendorLocationDto.shownFor(v)).as("address taken away").isNull();
    }

    @Test
    void theFingerprintIsSha256OfAddressLineBreakCity() {
        // printf '12 MG Road\nPune' | sha256sum
        assertThat(LocationQuery.hash("12 MG Road", "Pune"))
                .isEqualTo("5391903f22e324f151be375a25052f4cddc45defe4e8274c0741f22503da29b1");
        assertThat(LocationQuery.hash("12 MG Road", "Pune")).isNotEqualTo(LocationQuery.hash("12 MG Road ", "Pune"));
        assertThat(LocationQuery.hash(null, "Pune")).isNull();
        assertThat(LocationQuery.hash("   ", "Pune")).isNull();
        assertThat(LocationQuery.text("  12 MG Road ", " Pune ")).isEqualTo("12 MG Road, Pune");
        assertThat(LocationQuery.text(" ", "Pune")).isNull();
    }

    @Test
    void aMapAreaIsFourNumbers() {
        BoundingBox box = BoundingBox.parse(" 73.7, 18.4 ,74.0,18.7 ");
        assertThat(box.west()).isEqualByComparingTo("73.7");
        assertThat(box.south()).isEqualByComparingTo("18.4");
        assertThat(box.east()).isEqualByComparingTo("74.0");
        assertThat(box.north()).isEqualByComparingTo("18.7");
        assertThat(BoundingBox.parse("70,15,75,20")).isNotNull();
        assertThat(BoundingBox.parse("-180,-90,-175,-85")).isNotNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "", " ", "73.7,18.4,74.0", "73.7,18.4,74.0,18.7,1", "73.7,,74.0,18.7", "a,18.4,74.0,18.7",
            "NaN,18.4,74.0,18.7", "73.7,18.4,Infinity,18.7", "7e1,18.4,74.0,18.7", "1e-999999999,18.4,1,18.7",
            "0x10,18.4,74.0,18.7", "73.7,91,74.0,92", "181,18.4,182,18.7", "74.0,18.4,73.7,18.7",
            "73.7,18.4,73.7,18.7", "73.7,18.7,74.0,18.4", "70,15,75.01,20", "70,15,75,20.5", "+73.7,18.4,74.0,18.7",
            "73.1234567890123456,18.4,74.0,18.7"})
    void otherMapAreasAreRefused(String bbox) {
        assertThatThrownBy(() -> BoundingBox.parse(bbox))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("VALIDATION_FAILED");
                    assertThat(e.getFields()).containsKey("bbox");
                });
    }

    @Test
    void aMissingMapAreaIsRefused() {
        assertThatThrownBy(() -> BoundingBox.parse(null)).isInstanceOf(ApiException.class);
    }
}

package com.eventora.common.web;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class SlugsTest {

    @Test
    void makesUrlSafeSlugs() {
        assertThat(Slugs.slugify("Blush & Brush Studio Hyderabad")).isEqualTo("blush-and-brush-studio-hyderabad");
        assertThat(Slugs.slugify("  Café Décor!! Pune ")).isEqualTo("cafe-decor-pune");
        assertThat(Slugs.slugify("गुलाब डेकोर")).isEmpty();
        assertThat(Slugs.slugify("a".repeat(200))).hasSizeLessThanOrEqualTo(120);
    }
}

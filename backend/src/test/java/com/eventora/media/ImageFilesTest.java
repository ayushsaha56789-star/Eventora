package com.eventora.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.zip.CRC32;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

class ImageFilesTest {

    private static final String GPS = "GPS-SECRET-18.5204N-73.8567E";

    @Test
    void readsTheTypeFromTheBytesNotTheName() throws IOException {
        assertThat(ImageFiles.sniff(jpeg(40, 20))).isEqualTo(ImageFiles.JPEG);
        assertThat(ImageFiles.sniff(png(40, 20))).isEqualTo(ImageFiles.PNG);
        assertThat(ImageFiles.sniff(webp(40, 20, false))).isEqualTo(ImageFiles.WEBP);
        // A program renamed to photo.jpg starts with "MZ".
        assertThat(ImageFiles.sniff("MZ\u0090\u0000program".getBytes(StandardCharsets.ISO_8859_1))).isNull();
        assertThat(ImageFiles.sniff("GIF89a".getBytes(StandardCharsets.US_ASCII))).isNull();
        assertThat(ImageFiles.sniff(new byte[0])).isNull();
    }

    @Test
    void dropsJpegMetadataButKeepsTheOrientation() throws IOException {
        ImageFiles.Cleaned cleaned = ImageFiles.clean(jpegWithMetadata(40, 20, GPS));

        assertThat(cleaned.contentType()).isEqualTo(ImageFiles.JPEG);
        String text = new String(cleaned.bytes(), StandardCharsets.ISO_8859_1);
        assertThat(text).doesNotContain("GPS-SECRET").doesNotContain("COMMENT-SECRET").doesNotContain("MOTION-VIDEO");
        // Orientation 6 means the phone was held upright: the photo shows 20 wide and 40 high.
        assertThat(cleaned.width()).isEqualTo(20);
        assertThat(cleaned.height()).isEqualTo(40);
        assertThat(indexOf(cleaned.bytes(), new byte[] {0x01, 0x12, 0x00, 0x03})).isPositive();
        assertThat(u8(cleaned.bytes(), cleaned.bytes().length - 2)).isEqualTo(0xFF);
        assertThat(u8(cleaned.bytes(), cleaned.bytes().length - 1)).isEqualTo(0xD9);
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(cleaned.bytes()));
        assertThat(decoded).isNotNull();
        assertThat(decoded.getWidth()).isEqualTo(40);
    }

    @Test
    void aJpegWithoutMetadataComesBackTheSameSize() throws IOException {
        ImageFiles.Cleaned cleaned = ImageFiles.clean(jpeg(64, 48));
        assertThat(cleaned.width()).isEqualTo(64);
        assertThat(cleaned.height()).isEqualTo(48);
        assertThat(ImageIO.read(new ByteArrayInputStream(cleaned.bytes()))).isNotNull();
    }

    @Test
    void dropsPngTextChunksAndAnythingAfterTheEnd() throws IOException {
        byte[] plain = png(30, 10);
        ByteArrayOutputStream withMeta = new ByteArrayOutputStream();
        withMeta.write(plain, 0, 8 + 25); // signature and IHDR
        withMeta.writeBytes(pngChunk("tEXt", ("Comment\0" + GPS).getBytes(StandardCharsets.ISO_8859_1)));
        withMeta.writeBytes(pngChunk("eXIf", GPS.getBytes(StandardCharsets.ISO_8859_1)));
        withMeta.write(plain, 33, plain.length - 33);
        withMeta.writeBytes("TRAILING".getBytes(StandardCharsets.US_ASCII));

        ImageFiles.Cleaned cleaned = ImageFiles.clean(withMeta.toByteArray());

        assertThat(cleaned.contentType()).isEqualTo(ImageFiles.PNG);
        assertThat(cleaned.width()).isEqualTo(30);
        assertThat(cleaned.height()).isEqualTo(10);
        assertThat(new String(cleaned.bytes(), StandardCharsets.ISO_8859_1))
                .doesNotContain("GPS-SECRET").doesNotContain("TRAILING");
        assertThat(cleaned.bytes()).isEqualTo(plain);
        assertThat(ImageIO.read(new ByteArrayInputStream(cleaned.bytes()))).isNotNull();
    }

    @Test
    void dropsWebpExifAndClearsItsFlag() {
        byte[] file = webp(300, 200, true);
        assertThat(new String(file, StandardCharsets.ISO_8859_1)).contains("GPS-SECRET");

        ImageFiles.Cleaned cleaned = ImageFiles.clean(file);

        byte[] out = cleaned.bytes();
        assertThat(cleaned.contentType()).isEqualTo(ImageFiles.WEBP);
        assertThat(cleaned.width()).isEqualTo(300);
        assertThat(cleaned.height()).isEqualTo(200);
        assertThat(new String(out, StandardCharsets.ISO_8859_1)).doesNotContain("GPS-SECRET").doesNotContain("EXIF");
        assertThat(u8(out, 20) & 0x0C).isZero();
        long riffSize = u8(out, 4) | (u8(out, 5) << 8) | (u8(out, 6) << 16) | ((long) u8(out, 7) << 24);
        assertThat(riffSize).isEqualTo(out.length - 8);
    }

    @Test
    void refusesFilesThatAreNotReallyImages() throws IOException {
        byte[] jpeg = jpeg(40, 20);
        assertThatThrownBy(() -> ImageFiles.clean(Arrays.copyOf(jpeg, 30)))
                .isInstanceOf(ImageFiles.MalformedImageException.class);
        byte[] fakePng = Arrays.copyOf(png(10, 10), 20);
        assertThatThrownBy(() -> ImageFiles.clean(fakePng)).isInstanceOf(ImageFiles.MalformedImageException.class);
        byte[] badWebp = webp(10, 10, false);
        badWebp[4] = (byte) 0xFF; // the RIFF size says the file is longer than it is
        assertThatThrownBy(() -> ImageFiles.clean(badWebp)).isInstanceOf(ImageFiles.MalformedImageException.class);
        assertThatThrownBy(() -> ImageFiles.clean("not an image".getBytes(StandardCharsets.US_ASCII)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void limitsPixelsBySideAndInTotal() {
        assertThat(ImageFiles.withinPixelLimits(size(8000, 8000))).isTrue();
        assertThat(ImageFiles.withinPixelLimits(size(12_000, 5000))).isTrue();
        assertThat(ImageFiles.withinPixelLimits(size(12_001, 10))).isFalse();
        assertThat(ImageFiles.withinPixelLimits(size(10, 12_001))).isFalse();
        assertThat(ImageFiles.withinPixelLimits(size(12_000, 5334))).isFalse();
    }

    // ---- building test files ----

    static byte[] jpeg(int width, int height) throws IOException {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        for (int x = 0; x < width; x++) {
            for (int y = 0; y < height; y++) {
                image.setRGB(x, y, (x * 6) << 16 | (y * 6) << 8 | 0x40);
            }
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", out);
        return out.toByteArray();
    }

    /**
     * A JPEG as a phone saves it: EXIF with orientation 6 and the given location text, a comment,
     * and a motion clip after the end of the image.
     */
    static byte[] jpegWithMetadata(int width, int height, String location) throws IOException {
        byte[] plain = jpeg(width, height);
        ByteArrayOutputStream withMeta = new ByteArrayOutputStream();
        withMeta.write(plain, 0, 2); // SOI
        withMeta.writeBytes(exifWithOrientation(6, location));
        withMeta.writeBytes(segment(0xFE, "COMMENT-SECRET".getBytes(StandardCharsets.US_ASCII)));
        withMeta.write(plain, 2, plain.length - 2);
        withMeta.writeBytes("MOTION-VIDEO-AFTER-THE-IMAGE".getBytes(StandardCharsets.US_ASCII));
        return withMeta.toByteArray();
    }

    static byte[] png(int width, int height) throws IOException {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        image.setRGB(0, 0, 0xFF336699);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    /** A small WebP: a VP8X header, a lossless image header and, if asked, an EXIF chunk with GPS. */
    static byte[] webp(int width, int height, boolean withExif) {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        byte[] vp8x = new byte[10];
        vp8x[0] = (byte) (withExif ? 0x08 : 0x00);
        le24(vp8x, 4, width - 1);
        le24(vp8x, 7, height - 1);
        body.writeBytes(riffChunk("VP8X", vp8x));
        long bits = (width - 1) | ((long) (height - 1) << 14);
        body.writeBytes(riffChunk("VP8L", new byte[] {0x2F, (byte) bits, (byte) (bits >> 8), (byte) (bits >> 16),
                (byte) (bits >> 24), 0x00}));
        if (withExif) {
            body.writeBytes(riffChunk("EXIF", GPS.getBytes(StandardCharsets.ISO_8859_1)));
        }
        byte[] chunks = body.toByteArray();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes("RIFF".getBytes(StandardCharsets.US_ASCII));
        out.writeBytes(le32(4 + chunks.length));
        out.writeBytes("WEBP".getBytes(StandardCharsets.US_ASCII));
        out.writeBytes(chunks);
        return out.toByteArray();
    }

    private static byte[] exifWithOrientation(int orientation, String extra) {
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        data.writeBytes(new byte[] {'E', 'x', 'i', 'f', 0, 0, 'M', 'M', 0, 0x2A, 0, 0, 0, 8, 0, 1,
                0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, (byte) orientation, 0, 0, 0, 0, 0, 0});
        data.writeBytes(extra.getBytes(StandardCharsets.US_ASCII));
        return segment(0xE1, data.toByteArray());
    }

    private static byte[] segment(int marker, byte[] data) {
        int length = data.length + 2;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(new byte[] {(byte) 0xFF, (byte) marker, (byte) (length >> 8), (byte) length});
        out.writeBytes(data);
        return out.toByteArray();
    }

    private static byte[] pngChunk(String type, byte[] data) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(new byte[] {(byte) (data.length >> 24), (byte) (data.length >> 16), (byte) (data.length >> 8),
                (byte) data.length});
        byte[] typeBytes = type.getBytes(StandardCharsets.US_ASCII);
        out.writeBytes(typeBytes);
        out.writeBytes(data);
        CRC32 crc = new CRC32();
        crc.update(typeBytes);
        crc.update(data);
        long value = crc.getValue();
        out.writeBytes(new byte[] {(byte) (value >> 24), (byte) (value >> 16), (byte) (value >> 8), (byte) value});
        return out.toByteArray();
    }

    private static byte[] riffChunk(String fourCc, byte[] data) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes(fourCc.getBytes(StandardCharsets.US_ASCII));
        out.writeBytes(le32(data.length));
        out.writeBytes(data);
        if ((data.length & 1) == 1) {
            out.write(0);
        }
        return out.toByteArray();
    }

    private static byte[] le32(int value) {
        return new byte[] {(byte) value, (byte) (value >> 8), (byte) (value >> 16), (byte) (value >> 24)};
    }

    private static void le24(byte[] b, int at, int value) {
        b[at] = (byte) value;
        b[at + 1] = (byte) (value >> 8);
        b[at + 2] = (byte) (value >> 16);
    }

    private static ImageFiles.Cleaned size(int width, int height) {
        return new ImageFiles.Cleaned(ImageFiles.PNG, new byte[0], width, height);
    }

    private static int u8(byte[] b, int i) {
        return b[i] & 0xFF;
    }

    private static int indexOf(byte[] haystack, byte[] needle) {
        outer:
        for (int i = 0; i + needle.length <= haystack.length; i++) {
            for (int j = 0; j < needle.length; j++) {
                if (haystack[i + j] != needle[j]) {
                    continue outer;
                }
            }
            return i;
        }
        return -1;
    }
}

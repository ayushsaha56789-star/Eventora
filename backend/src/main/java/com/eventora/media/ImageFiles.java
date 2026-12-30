package com.eventora.media;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Reads an uploaded photo's type from its first bytes (never its name) and rewrites it without its
 * metadata, without decoding any pixels:
 * <ul>
 *   <li>JPEG: keeps the image segments, JFIF (APP0, without its thumbnail), the colour profile (APP2
 *       {@code ICC_PROFILE}) and Adobe (APP14). Drops EXIF, GPS, XMP, comments, thumbnails and anything after the end of
 *       the image (such as a motion-photo video). The EXIF orientation alone is written back, in a
 *       minimal EXIF block, so portrait phone photos still show upright.</li>
 *   <li>PNG: drops the {@code eXIf}, {@code tEXt}, {@code zTXt}, {@code iTXt} and {@code tIME}
 *       chunks and anything after {@code IEND}.</li>
 *   <li>WebP: drops the {@code EXIF} and {@code XMP } chunks, clears their flags and fixes the
 *       RIFF size.</li>
 * </ul>
 * A file that doesn't parse as its type is refused rather than stored.
 */
final class ImageFiles {

    static final String JPEG = "image/jpeg";
    static final String PNG = "image/png";
    static final String WEBP = "image/webp";

    /** Larger images can't be shown safely in a browser, whatever their file size. */
    static final int MAX_SIDE = 12_000;
    static final long MAX_PIXELS = 64_000_000L;

    private static final byte[] PNG_SIGNATURE = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    private static final byte[] ICC_PROFILE = "ICC_PROFILE\0".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] EXIF_HEADER = {'E', 'x', 'i', 'f', 0, 0};
    private static final byte[] JFIF = {'J', 'F', 'I', 'F', 0};
    private static final byte[] ADOBE = {'A', 'd', 'o', 'b', 'e'};
    private static final int ORIENTATION_TAG = 0x0112;

    private ImageFiles() {
    }

    /** The cleaned file. {@code width} and {@code height} are as displayed (after the EXIF rotation). */
    record Cleaned(String contentType, byte[] bytes, int width, int height) {
    }

    /** The file claims to be a supported type but its structure is broken. */
    static final class MalformedImageException extends RuntimeException {
        MalformedImageException(String message) {
            super(message, null, false, false);
        }
    }

    /** JPEG, PNG or WebP from the first bytes, or null for anything else. */
    static String sniff(byte[] b) {
        if (b.length >= 3 && u8(b, 0) == 0xFF && u8(b, 1) == 0xD8 && u8(b, 2) == 0xFF) {
            return JPEG;
        }
        if (b.length >= 8 && Arrays.equals(b, 0, 8, PNG_SIGNATURE, 0, 8)) {
            return PNG;
        }
        if (b.length >= 12 && ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) {
            return WEBP;
        }
        return null;
    }

    /**
     * The file without its metadata.
     *
     * @throws IllegalArgumentException if the type is not supported
     * @throws MalformedImageException if the file is damaged or not really of its type
     */
    static Cleaned clean(byte[] b) {
        String type = sniff(b);
        if (type == null) {
            throw new IllegalArgumentException("Not a JPEG, PNG or WebP file.");
        }
        try {
            return switch (type) {
                case JPEG -> cleanJpeg(b);
                case PNG -> cleanPng(b);
                default -> cleanWebp(b);
            };
        } catch (ArrayIndexOutOfBoundsException e) {
            throw new MalformedImageException("The file ends too early.");
        }
    }

    /** True when the image is small enough in pixels to show. */
    static boolean withinPixelLimits(Cleaned image) {
        return image.width() <= MAX_SIDE && image.height() <= MAX_SIDE
                && (long) image.width() * image.height() <= MAX_PIXELS;
    }

    // ---- JPEG ----

    private static Cleaned cleanJpeg(byte[] b) {
        ByteArrayOutputStream body = new ByteArrayOutputStream(b.length);
        int pos = 2;
        int width = 0;
        int height = 0;
        int orientation = 1;
        boolean sawScan = false;
        while (pos < b.length) {
            if (u8(b, pos) != 0xFF) {
                throw new MalformedImageException("Expected a JPEG marker at byte " + pos + ".");
            }
            while (pos < b.length && u8(b, pos) == 0xFF) {
                pos++; // fill bytes
            }
            int marker = u8(b, pos);
            pos++;
            if (marker == 0xD9) {
                break; // end of image: anything after it (a second image, a video) is dropped
            }
            if (marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
                body.write(0xFF);
                body.write(marker);
                continue;
            }
            if (marker == 0x00 || marker == 0xD8) {
                throw new MalformedImageException("Unexpected JPEG marker.");
            }
            int length = u16be(b, pos);
            if (length < 2 || pos + length > b.length) {
                throw new MalformedImageException("A JPEG segment runs past the end of the file.");
            }
            int dataStart = pos + 2;
            int dataLength = length - 2;
            int segmentEnd = pos + length;
            boolean keep = true;
            if (marker >= 0xE0 && marker <= 0xEF) {
                if (marker == 0xE1 && startsWith(b, dataStart, dataLength, EXIF_HEADER)) {
                    orientation = exifOrientation(b, dataStart + EXIF_HEADER.length, dataLength - EXIF_HEADER.length, orientation);
                }
                if (marker == 0xE0 && startsWith(b, dataStart, dataLength, JFIF) && dataLength >= 14) {
                    // JFIF without its optional thumbnail, which can show the photo before it was cropped.
                    body.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xE0, 0x00, 0x10});
                    body.write(b, dataStart, 12);
                    body.writeBytes(new byte[] {0x00, 0x00});
                }
                keep = (marker == 0xE2 && startsWith(b, dataStart, dataLength, ICC_PROFILE))
                        || (marker == 0xEE && startsWith(b, dataStart, dataLength, ADOBE));
            } else if (marker == 0xFE) {
                keep = false;
            } else if (isStartOfFrame(marker)) {
                if (dataLength < 5) {
                    throw new MalformedImageException("The JPEG frame header is too short.");
                }
                height = u16be(b, dataStart + 1);
                width = u16be(b, dataStart + 3);
            }
            if (keep) {
                body.write(0xFF);
                body.write(marker);
                body.write(b, pos, length);
            }
            pos = segmentEnd;
            if (marker == 0xDA) {
                sawScan = true;
                int scanEnd = endOfEntropyData(b, pos);
                body.write(b, pos, scanEnd - pos);
                pos = scanEnd;
            }
        }
        if (!sawScan || width <= 0 || height <= 0) {
            throw new MalformedImageException("The JPEG has no image data.");
        }
        // Ends at the end-of-image marker; a file cut short after its image data is closed properly.
        body.write(0xFF);
        body.write(0xD9);

        byte[] segments = body.toByteArray();
        ByteArrayOutputStream out = new ByteArrayOutputStream(segments.length + 40);
        out.write(0xFF);
        out.write(0xD8);
        // JFIF must come first, so the orientation goes after it.
        int afterJfif = segments.length >= 4 && u8(segments, 0) == 0xFF && u8(segments, 1) == 0xE0
                ? 2 + u16be(segments, 2) : 0;
        out.write(segments, 0, afterJfif);
        if (orientation >= 2 && orientation <= 8) {
            out.writeBytes(orientationSegment(orientation));
        }
        out.write(segments, afterJfif, segments.length - afterJfif);
        boolean turned = orientation >= 5 && orientation <= 8;
        return new Cleaned(JPEG, out.toByteArray(), turned ? height : width, turned ? width : height);
    }

    /** SOF0 to SOF15, except DHT (C4), JPG (C8) and DAC (CC). */
    private static boolean isStartOfFrame(int marker) {
        return marker >= 0xC0 && marker <= 0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC;
    }

    /** Where the entropy-coded data after a scan header ends: the next marker that isn't a stuffed 00 or a restart. */
    private static int endOfEntropyData(byte[] b, int from) {
        int i = from;
        while (i + 1 < b.length) {
            if (u8(b, i) == 0xFF) {
                int next = u8(b, i + 1);
                if (next == 0x00 || (next >= 0xD0 && next <= 0xD7)) {
                    i += 2;
                    continue;
                }
                if (next == 0xFF) {
                    i++;
                    continue;
                }
                return i;
            }
            i++;
        }
        return b.length;
    }

    /** The orientation (1 to 8) from an EXIF block's first image directory, or {@code fallback}. */
    private static int exifOrientation(byte[] b, int tiff, int length, int fallback) {
        if (length < 8) {
            return fallback;
        }
        boolean little;
        if (u8(b, tiff) == 'I' && u8(b, tiff + 1) == 'I') {
            little = true;
        } else if (u8(b, tiff) == 'M' && u8(b, tiff + 1) == 'M') {
            little = false;
        } else {
            return fallback;
        }
        long ifd = u32(b, tiff + 4, little);
        if (ifd < 8 || ifd + 2 > length) {
            return fallback;
        }
        int count = u16(b, tiff + (int) ifd, little);
        for (int n = 0; n < count; n++) {
            int entry = tiff + (int) ifd + 2 + n * 12;
            if (entry + 12 > tiff + length) {
                return fallback;
            }
            if (u16(b, entry, little) == ORIENTATION_TAG && u16(b, entry + 2, little) == 3) {
                int value = u16(b, entry + 8, little);
                return value >= 1 && value <= 8 ? value : fallback;
            }
        }
        return fallback;
    }

    /** APP1 with "Exif", a big-endian TIFF header and one directory holding only the orientation. */
    private static byte[] orientationSegment(int orientation) {
        return new byte[] {
                (byte) 0xFF, (byte) 0xE1, 0x00, 0x22,
                'E', 'x', 'i', 'f', 0x00, 0x00,
                'M', 'M', 0x00, 0x2A, 0x00, 0x00, 0x00, 0x08,
                0x00, 0x01,
                0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, (byte) orientation, 0x00, 0x00,
                0x00, 0x00, 0x00, 0x00};
    }

    // ---- PNG ----

    private static Cleaned cleanPng(byte[] b) {
        ByteArrayOutputStream out = new ByteArrayOutputStream(b.length);
        out.write(b, 0, 8);
        int pos = 8;
        int width = 0;
        int height = 0;
        boolean first = true;
        boolean ended = false;
        while (pos + 12 <= b.length) {
            long length = u32(b, pos, false);
            if (length > b.length - pos - 12L) {
                throw new MalformedImageException("A PNG chunk runs past the end of the file.");
            }
            String type = new String(b, pos + 4, 4, StandardCharsets.ISO_8859_1);
            int total = 12 + (int) length;
            if (first) {
                if (!type.equals("IHDR") || length != 13) {
                    throw new MalformedImageException("The PNG does not start with its header.");
                }
                width = (int) Math.min(u32(b, pos + 8, false), Integer.MAX_VALUE);
                height = (int) Math.min(u32(b, pos + 12, false), Integer.MAX_VALUE);
                first = false;
            }
            boolean drop = switch (type) {
                case "eXIf", "tEXt", "zTXt", "iTXt", "tIME" -> true;
                default -> false;
            };
            if (!drop) {
                out.write(b, pos, total);
            }
            pos += total;
            if (type.equals("IEND")) {
                ended = true;
                break;
            }
        }
        if (first || !ended || width <= 0 || height <= 0) {
            throw new MalformedImageException("The PNG is incomplete.");
        }
        return new Cleaned(PNG, out.toByteArray(), width, height);
    }

    // ---- WebP ----

    private static Cleaned cleanWebp(byte[] b) {
        long riffSize = u32(b, 4, true);
        if (riffSize < 4 || riffSize > b.length - 8L) {
            throw new MalformedImageException("The WebP file size field is wrong.");
        }
        int end = 8 + (int) riffSize;
        ByteArrayOutputStream chunks = new ByteArrayOutputStream(b.length);
        int pos = 12;
        int width = 0;
        int height = 0;
        boolean first = true;
        while (pos + 8 <= end) {
            String fourCc = new String(b, pos, 4, StandardCharsets.ISO_8859_1);
            long size = u32(b, pos + 4, true);
            long padded = size + (size & 1);
            if (padded > end - pos - 8L && size > end - pos - 8L) {
                throw new MalformedImageException("A WebP chunk runs past the end of the file.");
            }
            int data = pos + 8;
            int total = (int) Math.min(8 + padded, end - pos);
            if (first) {
                switch (fourCc) {
                    case "VP8X" -> {
                        if (size < 10) {
                            throw new MalformedImageException("The WebP header is too short.");
                        }
                        width = u24le(b, data + 4) + 1;
                        height = u24le(b, data + 7) + 1;
                    }
                    case "VP8 " -> {
                        if (size < 10 || u8(b, data + 3) != 0x9D || u8(b, data + 4) != 0x01 || u8(b, data + 5) != 0x2A) {
                            throw new MalformedImageException("The WebP image data is not valid.");
                        }
                        width = u16le(b, data + 6) & 0x3FFF;
                        height = u16le(b, data + 8) & 0x3FFF;
                    }
                    case "VP8L" -> {
                        if (size < 5 || u8(b, data) != 0x2F) {
                            throw new MalformedImageException("The WebP image data is not valid.");
                        }
                        long bits = u32(b, data + 1, true);
                        width = (int) (bits & 0x3FFF) + 1;
                        height = (int) ((bits >> 14) & 0x3FFF) + 1;
                    }
                    default -> throw new MalformedImageException("The WebP has no image header.");
                }
                first = false;
            }
            if (fourCc.equals("VP8X")) {
                byte[] chunk = Arrays.copyOfRange(b, pos, pos + total);
                chunk[8] = (byte) (chunk[8] & ~0x0C); // the EXIF and XMP flags
                chunks.writeBytes(chunk);
            } else if (!fourCc.equals("EXIF") && !fourCc.equals("XMP ")) {
                chunks.write(b, pos, total);
            }
            pos += total;
        }
        if (first || width <= 0 || height <= 0) {
            throw new MalformedImageException("The WebP has no image.");
        }
        byte[] body = chunks.toByteArray();
        ByteArrayOutputStream out = new ByteArrayOutputStream(body.length + 12);
        out.writeBytes(new byte[] {'R', 'I', 'F', 'F'});
        int size = 4 + body.length;
        out.writeBytes(new byte[] {(byte) size, (byte) (size >> 8), (byte) (size >> 16), (byte) (size >> 24)});
        out.writeBytes(new byte[] {'W', 'E', 'B', 'P'});
        out.writeBytes(body);
        return new Cleaned(WEBP, out.toByteArray(), width, height);
    }

    // ---- bytes ----

    private static int u8(byte[] b, int i) {
        return b[i] & 0xFF;
    }

    private static int u16be(byte[] b, int i) {
        return (u8(b, i) << 8) | u8(b, i + 1);
    }

    private static int u16le(byte[] b, int i) {
        return u8(b, i) | (u8(b, i + 1) << 8);
    }

    private static int u16(byte[] b, int i, boolean little) {
        return little ? u16le(b, i) : u16be(b, i);
    }

    private static int u24le(byte[] b, int i) {
        return u8(b, i) | (u8(b, i + 1) << 8) | (u8(b, i + 2) << 16);
    }

    private static long u32(byte[] b, int i, boolean little) {
        if (little) {
            return (long) u8(b, i) | ((long) u8(b, i + 1) << 8) | ((long) u8(b, i + 2) << 16) | ((long) u8(b, i + 3) << 24);
        }
        return ((long) u8(b, i) << 24) | ((long) u8(b, i + 1) << 16) | ((long) u8(b, i + 2) << 8) | (long) u8(b, i + 3);
    }

    private static boolean ascii(byte[] b, int at, String text) {
        for (int i = 0; i < text.length(); i++) {
            if (b[at + i] != (byte) text.charAt(i)) {
                return false;
            }
        }
        return true;
    }

    private static boolean startsWith(byte[] b, int at, int length, byte[] prefix) {
        return length >= prefix.length && Arrays.equals(b, at, at + prefix.length, prefix, 0, prefix.length);
    }
}

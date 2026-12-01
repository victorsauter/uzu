# ADR 0032 — Photo cleaning: server-side decoding and re-encoding, HEIC refused, private cache

- **Status:** Proposed
- **Date:** 18/11/2026
- **Refines:** [ADR 0010](0010-stockage-des-photos.md) ("no image transformation is done" and "long cache" are no longer true).
- **Refined by:** [ADR 0046](0046-multiple-photos-and-object-storage.md) (a 640 px thumbnail is produced in the same cleaning pass).

## Context

Profile and dog photos are served without authentication (ADR 0010). A review found three flaws:

1. The server only checked the first bytes of the file and then saved it as is. A phone photo keeps its metadata, including the GPS position of the place it was taken (often the home), and an arbitrary file can hide behind a valid header. The mobile app already re-encodes to JPEG, but any client can send the original.
2. Files were served with `Cache-Control: public, max-age=31536000, immutable`: a deleted photo (deleted account, replaced photo) could stay served for a year by a shared cache. No header limited how a browser interprets the file.
3. Deleting a file after the database commit could throw an exception: the client received a 500 error although the operation had succeeded, and, for an account deletion, the cancellation notifications were not sent.

Constraints: personal project that may become commercial (license), API deployed later in a Linux container (the CI runs on `ubuntu-latest`, no Dockerfile yet), stable and recent versions.

## Decision

**Cleaning.** On receipt, the server decodes the image then rewrites it from its pixels alone: no metadata survives (EXIF including GPS, XMP, IPTC, comments, original color profile) and no hidden content. The original profile is removed; SkiaSharp writes a standard sRGB profile in the served file (about 470 bytes, no personal data). A file that does not decode, that is truncated or whose real format does not match its header is refused (415 `photo.unsupported_type`, the existing format error). The format stays that of the file: JPEG (quality 90), PNG (lossless), WebP (quality 85). Colors are converted to sRGB. Animated images (WebP, APNG) keep only their first frame. The same processing applies to the photos downloaded for the demo data (`DemoPhotoFetcher`).

**Orientation.** The EXIF orientation (values 1 to 8) is applied to the pixels before the metadata is removed: a phone photo rotated by EXIF stays the right way up.

**Dimensions and memory.** At most 25 megapixels (width × height, read from the header before any allocation; 5,000 × 5,000, above the 12 to 24 MP of common devices), otherwise 413 `photo.too_large` (the existing code is reused so as not to change the contract with the app). Beyond 2,048 pixels on the long side, the image is reduced keeping its proportions (the app displays much smaller photos and sends 1,280-pixel ones). The 5 MB limit and the request limit are unchanged. The pilot API will run on a small server (512 MB to 1 GB): the memory of an upload is therefore bounded.
- **One cleaning at a time** per process; the other uploads wait.
- **Reduced-size decoding** for JPEG (steps of 1/8: 1/2, 3/8, 1/4…) and WebP, through `SKCodec.GetScaledDimensions`: the smallest size the codec produces whose long side stays at least 2,048 px is kept, and the full resolution is then never allocated. PNG cannot be decoded at scale: it is decoded in full (RGBA, 4 bytes per pixel), hence the 25 MP limit.
- **No copy**: the decoded bitmap is made immutable; with no rotation or reduction to do, it is encoded as is; otherwise a second bitmap of at most 2,048 × 2,048 (16 MB) is drawn from the first without copying it.
- **Expected peak per upload, with the default values** (measured on Linux arm64, image `mcr.microsoft.com/dotnet/aspnet:10.0`, container limited to 512 MB, cgroup memory peak, .NET runtime included, for 5,000 × 5,000 px images): JPEG 66 MB, WebP 51 MB, PNG 157 MB, against 7 MB at rest. The worst case is therefore the 25 MP PNG: 100 MB of decoded pixels, 16 MB of reduced bitmap, plus the input (5 MB at most), the output and the codec buffers, about 160 MB, counted only once thanks to the one-cleaning-at-a-time limit. Pending multipart forms keep only their file (5 MB). Before this fix, 40 MP and two simultaneous decodings exceeded 600 MB.
- Settings: `Photos:MaxPixels` (25,000,000), `Photos:MaxSide` (2048), `Photos:JpegQuality`, `Photos:WebpQuality`; nothing to configure. Raising `MaxPixels` to 40,000,000 would bring the PNG worst case to about 250 MB.

**Library: SkiaSharp 4.157.0** (package `SkiaSharp`) with `SkiaSharp.NativeAssets.Linux.NoDependencies` 4.157.0.

| | SkiaSharp 4.157.0 | SixLabors.ImageSharp 4.1.3 | Magick.NET-Q8-AnyCPU 15.1.0 |
| --- | --- | --- | --- |
| License | MIT | Six Labors Split License 1.0: Apache 2.0 for open source and transitive use; direct use in closed-source, for-profit software above 1 M USD annual revenue: commercial license (from 799 USD per year); below that, free "Community" license on request | Apache 2.0 (ImageMagick has its own permissive license) |
| Native dependencies on Linux | One native library (`libSkiaSharp.so`, 12 MB); the `NoDependencies` variant requires only libc (glibc: libpthread, libdl, libm, libc; musl variants for Alpine and arm64 in the same package), no fontconfig | None (managed code) | One embedded native ImageMagick library; 97 MB package |
| Formats | JPEG, PNG, WebP for reading and writing; no HEIC | JPEG, PNG, WebP, GIF, BMP, TIFF, TGA…; no HEIC | About a hundred, including HEIC through libheif |
| Metadata | Re-encoding without metadata by default; orientation to apply yourself | Kept by default: must be erased explicitly | To erase explicitly (`Strip`) |
| Security tracking | Chromium decoders (libjpeg-turbo, libpng, libwebp), updated with SkiaSharp versions | Managed code, no memory corruption possible; fixes through versions | Very wide attack surface (many formats), history of frequent flaws, security policy to set |

SkiaSharp is chosen: unconditional MIT license (no risk if the project becomes commercial), the three useful formats, no system dependency on Linux, and fast. ImageSharp was the safest on memory and without native dependency, but its license would require tracking revenue and a "Community" license request or a purchase if the project becomes commercial. Magick.NET is oversized for three formats, and its only real advantage, HEIC, is ruled out below. The price of SkiaSharp is native code (C++) that reads files from strangers: this is what the size, pixel and concurrency limits compensate for (above), and the SkiaSharp versions will have to be followed and updated.

**HEIC refused.** None of the three libraries is a safe choice for reliably decoding HEIC on Linux: SkiaSharp and ImageSharp do not read it at all; Magick.NET reads it through libheif, but HEVC decoding raises patent questions and the behavior on Linux was not verified here. An uncleaned HEIC must not pass: it is refused (415 `photo.unsupported_type`). **Deviation from ADR 0010**, which accepted HEIC without converting it. The mobile app always sends JPEG (`mobile/src/lib/photoPicker.ts` re-encodes to JPEG before sending), so no app user is affected. To fix on the mobile side, which this ADR does not change: the `photo.unsupported_type` message in `mobile/src/strings/fr.ts` still mentions HEIC, and the comment in `schema.d.ts` will be regenerated with `api/openapi.json`.

**Delivery.** The responses of `/photos/{fichier}` carry `Cache-Control: private, max-age=86400` (one day, private cache: browser or app, never a shared cache), `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. Since a file name is never reused, a short duration costs little, and a deleted photo does not stay served for long. Photos stay accessible without authentication (ADR 0010).

**File deletion.** `IPhotoStorage.DeleteAsync` no longer throws when the file cannot be deleted (permissions, disk): `LocalPhotoStorage` logs a warning (file name, random, and error type; no personal data) and continues. The file stays on the disk; the callers, which delete after the database commit, do not change.

## Consequences

- No more GPS position or metadata in the served files; a photo can no longer be used to hide other content.
- A photo is re-encoded: slight quality loss for a JPEG or a WebP (quality 90 and 85), none for a PNG. The processor and memory cost is bounded by the limits above (about 160 MB at most per upload).
- A HEIC sent directly to the API is refused. If one day we want to accept it (another client, a web app), it will have to be converted on the server with a library that decodes it, which requires a new ADR.
- Docker image and CI: with `NoDependencies`, the native library requires only libc; the `mcr.microsoft.com/dotnet/aspnet` image (Debian) is enough, with no package to install. Verified on 18/11/2026 by running the cleaning (JPEG with EXIF and orientation, PNG, WebP, oversized image, broken file) in `mcr.microsoft.com/dotnet/aspnet:10.0` (Ubuntu 24.04) and `10.0-alpine`, on arm64, without installing anything; x64 was not run (same package, `linux-x64` binary included). On Alpine, the package also contains the musl binaries. If `SkiaSharp.NativeAssets.Linux` were chosen instead, `libfontconfig1` would have to be installed. The development system (macOS) gets its own native library through the `SkiaSharp` package.
- Files already stored before this change (development only) are not reprocessed.
- The cleaning reads its settings from `IConfiguration` on every request (no options class registered in `Program.cs`); registering them properly with `AddOptions` remains possible without changing the behavior.
- An account or dog deletion, or a photo replacement, succeeds even if the disk refuses to delete the file; any orphan files can be spotted in the log.

## Rejected alternatives

- **ImageSharp.** See the table: good technique, but a license to watch if the project becomes commercial.
- **Magick.NET.** Too heavy and too wide for three formats; its asset, HEIC, does not compensate (HEVC patents, reliability on Linux not verified).
- **Only remove the file's metadata, without re-encoding** (editing JPEG segments, PNG chunks). Lets arbitrary content through behind a valid header and does not cover all formats; full decoding is safer.
- **Trust the mobile app**, which already re-encodes. The API is public: any client can send the original.
- **Accept HEIC without cleaning it.** Would keep precisely the targeted metadata.
- **Keep the one-year public cache** (ADR 0010). A deleted photo would stay served.
- **Make `DeleteAsync` reliable by retrying or deferring the deletion** (deletion queue, orphan cleanup task). More complex than the problem; a warning in the log is enough at this scale.

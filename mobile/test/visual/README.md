# Mobile screen comparisons

Run from `mobile/` with the Flutter SDK pinned by `.fvmrc`. The widget captures use Android controls, a 390 × 844 logical viewport with 47/34 insets, and a 320 × 568 compact confirmation. The venue uses UTC. The device clock determines the second time in each calendar row, so run the comparisons with the same time zone as the reference captures.

```sh
TZ=Europe/Ljubljana fvm flutter test test/visual/design_capture.dart
```

To refresh the images after a visual review, append `--update-goldens` and inspect the resulting diff. The captures use simulated HTTP responses and placeholder images. Stripe and the security check use stub platform views. These tests run separately from the functional tests to keep host font rendering and time zones out of the default suite.

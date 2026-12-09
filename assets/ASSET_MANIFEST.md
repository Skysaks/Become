# Asset manifest

Every asset shipped in the app has documented provenance. No competitor imagery, stock photography or downloaded images are bundled. 

| Asset | Category | Provenance / license | Dimensions | Focal point | Alt text |
|---|---|---|---|---|---|
| `assets/icon.png` | App icon | Original, generated procedurally by `scripts/assets/make_icons.py` (topographic contours + ascending steps), 9 Dec 2026 | 1024×1024 | centre-right summit | "BECOME app icon" |
| `assets/android-icon-foreground.png` / `-background.png` / `-monochrome.png` | Adaptive icon | Original, same generator | 1024×1024 | centre | — |
| `assets/splash-icon.png` | Splash | Original, same generator | 1024×1024 | centre | — |
| `assets/favicon.png` | Web favicon | Original, same generator | 48×48 | centre | — |
| `HeroBackdrop` (`src/ui/art.tsx`) | Hero background | Original vector drawn in code, deterministic per campaign id | responsive | glow centre | decorative (hidden from screen readers) |
| `Emblem` (`src/ui/art.tsx`) | Achievement medals (12 motifs) | Original vector drawn in code | 64×64 viewBox | centre | achievement name + criterion via accessibility label |
| `Icon`, `DimensionGlyph` (`src/ui/art.tsx`) | UI icons | Original vector paths drawn in code | 24×24 viewBox | — | decorative; parent control carries the label |

Future photography (G2): documentary-style photos of real everyday activities, diverse ages/genders/backgrounds, each with license file, photographer/source, model release where needed, focal point and alt text added to this table before bundling.

---
version: alpha
name: Atlas Visa
description: "A field-log iOS style: a full-bleed satellite-terrain canopy (muted teal sea, olive land, tiny white place labels, frosted map controls) fills the top ~42% of every screen; a pure-white 22pt-cornered sheet rises over it carrying a heavy large title, grey pill chips, one iOS-blue text action, and deep-ink 'passport' data cards set in condensed, letter-spaced caps with big condensed numerals. A floating grey capsule tab bar with a detached round search button closes every root screen."
colors:
  primary: "#0A84FF"
  passport-navy: "#1A1F6E"
  passport-indigo: "#2A1E8C"
  passport-crimson: "#B3122E"
  passport-crimson-deep: "#7E0C22"
  passport-teal: "#0E6B6B"
  passport-teal-deep: "#0A4C57"
  live: "#30B45A"
  light:
    sheet: "#FFFFFF"
    well: "#F5F5F8"
    chip: "#F1F1F4"
    hairline: "#E6E6EB"
    ink: "#0B0B0F"
    text: "#1C1C22"
    secondary: "#6E6E76"
    tertiary: "#A2A2AA"
    map-sea: "#2B5868"
    map-sea-deep: "#1E4251"
    map-shelf: "#4F8C8E"
    map-land: "#5C7A3C"
    map-control: "#FFFFFF8C"
    tab-capsule: "#F2F2F5D9"
  dark:
    sheet: "#111114"
    well: "#1C1C21"
    chip: "#222228"
    hairline: "#2C2C33"
    ink: "#F5F5F7"
    text: "#E4E4E9"
    secondary: "#9A9AA3"
    tertiary: "#62626B"
    map-sea: "#183A47"
    map-sea-deep: "#0F2731"
    map-shelf: "#2F6668"
    map-land: "#3E5629"
    map-control: "#2A2A30B3"
    tab-capsule: "#1E1E24D9"
typography:
  large-title: { fontFamily: SF Pro Display, fontSize: 34px, fontWeight: 700, lineHeight: 1.1, letterSpacing: -0.4px }
  detail-title: { fontFamily: SF Pro Display, fontSize: 32px, fontWeight: 700, lineHeight: 1.1, letterSpacing: -0.4px }
  board-figure: { fontFamily: SF Pro Condensed, fontSize: 38px, fontWeight: 700, lineHeight: 1.0, letterSpacing: 0px }
  passport-figure: { fontFamily: SF Pro Condensed, fontSize: 36px, fontWeight: 700, lineHeight: 1.0, letterSpacing: 0px }
  passport-title: { fontFamily: SF Pro Condensed, fontSize: 23px, fontWeight: 500, lineHeight: 1.1, letterSpacing: 1.1px }
  section-head: { fontFamily: SF Pro, fontSize: 20px, fontWeight: 700, lineHeight: 1.2 }
  row-title: { fontFamily: SF Pro, fontSize: 17px, fontWeight: 600, lineHeight: 1.25 }
  chip: { fontFamily: SF Pro, fontSize: 16px, fontWeight: 400, lineHeight: 1.2 }
  row-meta: { fontFamily: SF Pro, fontSize: 14.5px, fontWeight: 400, lineHeight: 1.3 }
  cond-value: { fontFamily: SF Pro Condensed, fontSize: 16px, fontWeight: 700, lineHeight: 1.1 }
  micro-caps: { fontFamily: SF Pro Condensed, fontSize: 13px, fontWeight: 500, lineHeight: 1.2, letterSpacing: 1.3px }
  map-label: { fontFamily: SF Pro, fontSize: 12.5px, fontWeight: 600, lineHeight: 1.0 }
  map-region: { fontFamily: SF Pro, fontSize: 10px, fontWeight: 600, lineHeight: 1.0, letterSpacing: 2px }
  tab-label: { fontFamily: SF Pro, fontSize: 11.5px, fontWeight: 500, lineHeight: 1.0 }
rounded:
  chip: 12px
  inset-row: 12px
  tile: 14px
  map-control: 16px
  card: 16px
  passport: 18px
  sheet: 22px
  full: 9999px
spacing:
  gutter: 16px
  text-inset: 20px
  canopy-height: 372px
  sheet-overlap: 62px
  card-padding: 16px
  passport-padding: 20px
  row-vertical: 11px
  section-gap: 24px
  tab-bar-height: 62px
---

# Design System: Atlas Visa (iOS)

All dimensions are iOS points (front matter writes `px`; 1px = 1pt). Reference device: iPhone 17 Pro, 402pt wide. The example product is **Tidewalk**, a coastal walking and tide-pool field log — but everything here describes the *style*; carry it to any product with places, trips and tallies.

## 1. Visual Theme & Atmosphere

Every root screen is split into two physical layers. Behind: a **satellite-terrain canopy** — a full-bleed, photographic-feeling map of land and sea filling the top ~42% of the screen and running under the status bar. It is muted and natural: teal-slate sea (`#2B5868 → #1E4251`), olive land (`#5C7A3C`) grained with thousands of tiny ochre/moss specks, a pale shelf stroke where land meets water, thin dark river lines, and small white place labels with a hollow ring dot. Region names are set in tiny wide-tracked caps. Nothing on the map is loud; it is atmosphere and context.

In front: a **pure-white sheet** with 22pt continuous top corners rises over the map, overlapping it by ~62pt, casting a faint upward shadow. The sheet holds the actual product: a heavy 34pt bold large title on the left, a share glyph and a grey avatar circle on the right, then grey pill chips, one iOS-blue text action, and content.

The signature object is the **passport card**: a deep ink-navy card (`#1A1F6E → #2A1E8C`) whose header is set in **condensed, letter-spaced uppercase** — like the data page of a travel document — with a tiny trilingual micro-label beneath ("LOGBOOK • JOURNAL • BITÁCORA") and a document glyph. Under it sits a 2×3 grid of small caps labels over **big white condensed numerals** with grey sub-captions, closed by a translucent inset row button with a chevron. Cards stack like documents in a wallet: the next one (crimson `#B3122E`, then teal `#0E6B6B`) peeks below.

Navigation floats: a light-grey frosted **capsule tab bar** of three icon+label tabs (the active tab gets an inset pale pill and blue tint) plus a **detached circular search button** to its right. Map controls float top-right as a vertical stack of frosted-white rounded squares.

The mood is precise, calm, quietly premium — an instrument for people who log where they've been.

**Key Characteristics:**
- Satellite canopy top ~42%, white sheet with 22pt top corners over it — on every root screen
- 34pt SF Pro Display Bold large title + share glyph + 46pt grey avatar circle
- Light-grey pill chips (12pt radius) + exactly one iOS-blue (`#0A84FF`) text action with a filled-circle plus
- Condensed (`.width(.condensed)`) numerals for every figure: times, distances, tide heights, counts
- Passport cards: deep gradient fills, condensed tracked caps headers, trilingual micro-label, translucent inset row button
- Floating grey capsule tab bar + detached round search button; frosted map controls top-right
- 16pt gutters, airy whitespace, no dividers except in plain species/item lists

## 2. Color Palette & Roles

### Accent
- **System Blue** (`#0A84FF`): the only UI accent — the text action and its filled-circle plus, active tab tint, live map markers, tide curves, and *one* key value per card (e.g. tide height). Never a background band, never a header bar.
- **Live Green** (`#30B45A`): a 7pt dot only, marking live/real-time data.

### Passport Fills (content colour, gradients top-leading → bottom-trailing)
| Card | From | To | Use |
|---|---|---|---|
| Navy | `#1A1F6E` | `#2A1E8C` | All-time / primary record |
| Crimson | `#B3122E` | `#7E0C22` | Season / year record |
| Teal | `#0E6B6B` | `#0A4C57` | Rarities, special collections |

Text on passport cards: labels white 72%, figures white 100%, sub-captions white 62%, micro-label white 62%.

### Surfaces (Light / Dark)
- **Sheet** `#FFFFFF` / `#111114` — the only content background.
- **Well** `#F5F5F8` / `#1C1C21` — live data cards, stat tiles, departure board.
- **Chip** `#F1F1F4` / `#222228` — filter pills.
- **Hairline** `#E6E6EB` / `#2C2C33` — plain list separators only, inset past the thumbnail.

### Text (Light / Dark)
- **Ink** `#0B0B0F` / `#F5F5F7` — large titles, row titles, figures.
- **Text** `#1C1C22` / `#E4E4E9` — body.
- **Secondary** `#6E6E76` / `#9A9AA3` — subtitles, places, micro caps labels on wells.
- **Tertiary** `#A2A2AA` / `#62626B` — ages, "updated" stamps, counts.

### Map
Sea `#2B5868 → #1E4251`, shelf `#4F8C8E` (14pt soft stroke) + `#6FA6A0` (5pt), land `#5C7A3C` grained with `#6E8B47 #4B6532 #7F8A52 #3F5A2E #8C8A5E #9A9168`, rivers `#2F5F73`, labels white with a 1.5pt black-60% shadow. Dark mode deepens sea and land ~35%; labels stay white.

## 3. Typography Rules

- **Display / UI**: SF Pro (Display at ≥20pt).
- **Data**: SF Pro **Condensed** (`.system(size:weight:).width(.condensed)`) for every number and every uppercase micro-label. This is what gives the "departure board / document page" feel.

| Role | Size | Weight | Colour | Notes |
|---|---|---|---|---|
| Large Title | 34 | 700 | Ink | −0.4 tracking, left, on sheet |
| Detail Title | 32 | 700 | Ink | Pushed-screen title |
| Board Figure | 36–38 | 700 cond | Ink | Times ("4:12 PM"); unit 17–22 cond semibold beside it |
| Passport Figure | 36 | 700 cond | White | Grid values ("128 mi") |
| Passport Title | 23 | 500 cond | White | Uppercase, +1.1 tracking, single line |
| Section Head | 20 | 700 | Ink | "Planned", "Species Spotted" |
| Row Title | 17 | 600 | Ink | Names, places |
| Chip | 16 | 400 | Ink | |
| Row Meta | 14–14.5 | 400 | Secondary | Place · find |
| Cond Value | 16 | 700 cond | Ink / Blue | Inline distance & tide in rows |
| Micro Caps | 12–14 | 500–600 cond | Secondary / white 72% | Uppercase, +0.8–1.4 tracking |
| Map Label | 12.5 | 600 | White | With ring dot |
| Map Region | 10 | 600 | White | Uppercase, +2 tracking |
| Tab Label | 11.5 | 500 | Ink / Blue | |

Principles: uppercase only in condensed micro-caps and passport headers; everything else sentence/title case. Numbers are always condensed and bold; units are a size smaller and secondary.

## 4. Component Stylings

**Satellite Canopy** — `Canvas`: sea gradient → sea specks → land path with double shelf stroke → land grain (60 soft patches at 22% + ~2,200 specks 1.5–6.5pt at 50%) → rivers → route (6pt black-25% under 3.5pt white, round caps). Start marker: 12pt white dot with 6pt blue core; end: 16pt blue dot with 3pt white ring + shadow. Friend pins: 26pt coloured initials circle, 2pt white ring. Find markers: 24pt white circle with blue glyph.

**Map Controls** — 48×48 frosted rounded squares (16pt radius, `.ultraThinMaterial` over white 55%), 19pt semibold Ink glyphs; grouped pairs share one capsule split by a 28pt hairline; 10pt gap to a standalone control. Top-right, 18pt from edge, 12pt below the safe area. A pushed screen adds a 44pt frosted circular back button top-left.

**Sheet Header** — title left; trailing: optional `ellipsis` (20 bold), `square.and.arrow.up` (21 regular), 46pt avatar circle (grey gradient `#C9CDD3 → #9EA4AC`, white initials). 22pt top padding, 20pt side insets.

**Chip** — 38pt tall, 16pt horizontal padding, 12pt continuous radius, Chip fill, 16pt regular Ink. Selection is implied by order; no blue fill.

**Blue Text Action** — 24pt blue filled circle with white bold plus + 16.5pt regular blue label. One per screen.

**Live Well Card** — Well fill, 16pt radius, 16pt padding: live dot + micro-caps header + trailing "Updated 2m ago"; board figure + blue condensed unit; one secondary line; 34pt tide curve (2pt blue stroke, blue 18%→0 fill, dashed "now" line, 10pt blue dot with white ring).

**Planned Row** — 44pt rounded-square (12pt) passport-coloured tile with white walk glyph; title / when / blue micro-caps window line; trailing 22pt condensed distance over tertiary "ROUND TRIP".

**Feed Row** — 46pt species circle (vertical gradient, white glyph at 42%); name 17/600 + trailing age; place · find 14.5 secondary (1 line); inline condensed distance (Ink) and tide (Blue) with tiny tertiary glyphs. 11pt vertical padding; no separators.

**Passport Card** — 18pt radius, 20pt padding, gradient fill, 16pt from screen edges; header + share glyph; trilingual micro-label with `person.text.rectangle.fill`; grid in two columns (third column nested for paired small stats); footer inset row 48pt, white 10% fill + white 16% 1pt stroke, 12pt radius, 17pt medium label + chevron. Stack cards with 12pt gaps.

**Departure Board** — Well card: START / END micro-caps over 36pt condensed times with smaller "AM", tertiary place below; centre duration in blue condensed over a dot–line–walker glyph; tide curve below.

**Stat Tile** — Well, 14pt radius, 12/14 padding, micro-caps label over 28pt condensed value + 15pt unit; the one hero value tinted blue.

**Plain List** — 40pt species circle, 17 regular name, 13.5 italic secondary scientific name, trailing condensed tertiary time; hairline inset 54pt.

**Tab Bar** — capsule of three 54pt tabs in a 4pt-padded frosted capsule (`#F2F2F5` 85% + material, 8% shadow r12); active tab: black-6% inset capsule + blue icon/label; 62pt detached circular search on the right, 12pt gap, 16pt side insets.

## 5. Layout Principles

- Canopy height 372pt (330 on pushed detail screens); sheet overlaps by 62pt and scrolls over the canopy.
- 16pt gutters for cards/chips, 20pt insets for text rows and headers.
- Vertical rhythm: header → 14pt → chips → 16pt → cards; 24pt before section heads.
- Content leaves 130pt bottom clearance for the floating tab bar.
- Exactly one primary data object per screen (live card, passport, board).

## 6. Depth & Elevation

| Level | Treatment | Use |
|---|---|---|
| 0 | Map canvas | Canopy |
| 1 | White sheet, black 12% r10 y−2 | Content layer |
| 2 | Flat fills (Well / passport gradients) | Cards — no shadows |
| 3 | Frosted material + 8% r12 shadow | Tab bar, search, map controls |
Markers on the map get a small 30–35% r3 shadow so they read over terrain.

## 7. Do's and Don'ts

**Do**
- Keep the map muted and grainy — specks, not cartoon blobs.
- Set every number in condensed bold; units smaller and grey.
- Use blue once per element group; let passport colours carry the drama.
- Let the next passport card peek under the tab bar.

**Don't**
- No coloured header bars, no purple gradients, no promo banners inside the sheet.
- Don't put chips in blue; don't add dividers to feeds.
- Don't truncate row titles — move secondary data to a new line instead.
- Don't fade white over the tab bar region; the frosted capsule is enough.

## 8. Responsive Behavior

- Small phones (≤375pt): canopy 320pt, large title 31pt, passport figures 32pt.
- Max phones (440pt): canopy 400pt; passport grid stays two columns.
- Dynamic Type: rows grow vertically; passport title may scale to 80% before wrapping.
- Dark mode: sheet `#111114`, wells `#1C1C21`; passport gradients unchanged; map deepened.

## 9. Agent Prompt Guide

- "Top 42% is a Canvas-drawn satellite map: teal sea gradient, olive land with fine speck grain, pale shelf stroke, white ring-dot labels, frosted map controls top-right."
- "White sheet, 22pt top corners, overlapping the map by 62pt; 34pt bold title, share glyph, 46pt grey avatar."
- "Grey 12pt-radius chips, then one blue '+ Action' with a filled blue circle plus."
- "Navy gradient passport card: condensed tracked caps title, trilingual micro-label, 2×3 grid of caps labels over 36pt white condensed numerals, translucent inset footer row with chevron; a crimson card peeks below."
- "Floating grey frosted capsule tab bar with three icon+label tabs, active pale pill + blue; detached circular search button."

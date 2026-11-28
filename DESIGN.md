---
name: Tax freeze calculator
description: A sourced news graphic about you - one figure, one sentence, a direct-labelled chart, and a "Source:" line under everything.
colors:
  ground: "#eef0f3"
  paper: "#f9fafb"
  ink: "#1d1224"
  ink-2: "#4f4458"
  rule: "#cfd2d9"
  rule-strong: "#1d1224"
  plum: "#2b1438"
  plum-2: "#43275a"
  on-plum: "#f6f0f9"
  on-plum-2: "#cdbfd8"
  marker: "#d6f25c"
  marker-ink: "#22102c"
  bad: "#a3221a"
  good: "#1f6337"
typography:
  stat:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "clamp(4.25rem, 2.6rem + 9vw, 8rem)"
    fontWeight: 900
    lineHeight: 0.9
    letterSpacing: "-0.02em"
    fontFeature: "\"lnum\", \"tnum\""
    fontVariation: "\"wdth\" 62"
  display:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "clamp(1.9rem, 1.4rem + 2.6vw, 3.4rem)"
    fontWeight: 850
    lineHeight: 1.05
    letterSpacing: "-0.01em"
    fontVariation: "\"wdth\" 70"
  headline:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "clamp(1.75rem, 1.3rem + 2vw, 2.5rem)"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.01em"
    fontVariation: "\"wdth\" 75"
  title:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.05
    fontVariation: "\"wdth\" 75"
  figure:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 800
    fontFeature: "\"tnum\""
    fontVariation: "\"wdth\" 70"
  body:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.5
    fontVariation: "\"wdth\" 100"
  label:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 600
    lineHeight: 1.5
  source:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  focus: "2px"
  control: "4px"
  card: "6px"
spacing:
  gutter: "clamp(16px, 4vw, 40px)"
  tap: "48px"
  block: "40px"
  column-gap: "48px"
  container: "1240px"
components:
  button-share:
    backgroundColor: "{colors.marker}"
    textColor: "{colors.marker-ink}"
    rounded: "{rounded.control}"
    padding: "0 20px"
    height: "48px"
  button-share-hover:
    backgroundColor: "#e4fb7e"
  button-ghost:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 20px"
    height: "48px"
  button-ghost-hover:
    backgroundColor: "{colors.marker}"
  input-text:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "48px"
  input-pay:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.figure}"
    rounded: "{rounded.control}"
    padding: "4px 10px"
    height: "64px"
  segmented-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    height: "60px"
  segmented-unselected:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    height: "60px"
  stat-card:
    backgroundColor: "{colors.plum}"
    textColor: "{colors.on-plum}"
    rounded: "{rounded.card}"
    padding: "22px 20px 18px"
  nav-bar:
    backgroundColor: "{colors.plum}"
    textColor: "{colors.on-plum-2}"
    height: "44px"
  tooltip:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
---

# Design System: Tax freeze calculator

## Overview

**Creative North Star: "The Sourced Stat Card"**

The page is built like a broadcast news graphic whose subject is the reader: one big figure, one plain sentence under it, a direct-labelled chart, and a small "Source:" line closing every block of figures. The stat card is a solid field of deep plum on a cool off-white page. Everything else is ink on paper, held together by rules rather than boxes.

Colour is rationed. Plum belongs to the stat card and the masthead, and is the ink of data. One chartreuse marker means "you can press this" or "this is you" (the chart's "you" tag and dot). Comparisons are carried by line form, never by hue alone: the actual case is a solid line, the counterfactual ("had they risen") is dashed. Surfaces are flat. There are no shadows used for depth and no decorative gradients.

Type is one family, Archivo, used across its width axis. Figures and headings are condensed and heavy, running text is normal width, and every number uses tabular figures so columns and totals line up. The density is editorial: short headings, prose held to a reading measure, tables with hairline row rules.

**Key Characteristics:**
- One drenched plum stat card per view; the rest of the page is ink on a cool off-white ground.
- A single chartreuse marker, kept to controls and "you".
- Solid line = as it is; dashed line = the counterfactual. Never hue alone.
- Archivo on its width axis: condensed 62-75% for figures and headings, 100% for text; tabular numerals everywhere.
- Every block of figures ends in a small "Source:" line.
- Flat colour, rules for structure, no elevation.

## Colors

A cool, nearly colourless page with one deep plum field and one sharp chartreuse accent.

### Primary
- **Stat-Card Plum** (`plum`): the stat card's background, the masthead bar, `theme-color`, the checkbox accent, and the stroke of data lines in charts (the total line, the take-home line, the "had they risen" figures in the method table and halves).
- **Plum Rule** (`plum-2`): hairline dividers inside the card (above the tax/NI split, between its halves, above the card's source line).

### Secondary
- **Marker Chartreuse** (`marker`): the share button, the hover fill of ghost buttons, the "you" tag and dot on charts, the active nav underline, focus rings inside the card, the skip link and text selection. Always paired with **Marker Ink** (`marker-ink`) for text on it.

### Neutral
- **Cool Ground** (`ground`): the page background, and the halo stroke behind chart labels so they read over lines.
- **Paper** (`paper`): fill of inputs, segmented controls, steppers and ghost buttons; the hollow centre of cliff markers.
- **Plum Ink** (`ink`): body text, input borders, axis and zero lines, heavy section rules (`rule-strong` is the same value), the selected segment, tooltips.
- **Muted Ink** (`ink-2`): help text, intros, source lines, table header cells, chart tick labels, secondary data lines.
- **Hairline Grey** (`rule`): table row rules, chart gridlines, the lower edge of disclosure rows.
- **On-Plum** (`on-plum`) and **On-Plum Muted** (`on-plum-2`): primary and secondary text on the card and masthead.

### State
- **Brick** (`bad`): invalid input borders, error text, the outline of cliff markers on the take-home chart, a failed self-check.
- **Bottle Green** (`good`): a passing self-check or "guarantees hold" status.

### Named Rules
**The One Marker Rule.** Chartreuse means "press this" or "you". It never decorates, never fills a data series, and never carries meaning a reader must decode.

**The Plum Field Rule.** Only the stat card and the masthead are drenched in plum. Other sections stay on the ground; plum appears there only as the ink of data.

## Typography

**Display Font:** Archivo (self-hosted variable woff2, weight 100-900, width 62-125%), with system-ui, -apple-system, Segoe UI, sans-serif
**Body Font:** Archivo, same file, at normal width

**Character:** One grotesque stretched to two voices: a condensed, heavy news-graphic voice for numbers and headings, and an even, plain voice for sentences. Tabular, lining figures throughout keep money aligned.

### Hierarchy
- **Stat** (900, width 62%, clamp(4.25rem, 2.6rem + 9vw, 8rem), line-height 0.9): the freeze figure on the card only. A smaller stat (clamp(2.8rem, 2rem + 4vw, 4.5rem)) carries take-home pay. Its unit ("a year") sits beside it at 1.2-1.4rem, 600, width 85%, muted.
- **Display** (850, width 70%, clamp(1.9rem, 1.4rem + 2.6vw, 3.4rem), line-height 1.05, max 16ch; 1.6rem under 520px): the page's one h1.
- **Headline** (800, width 75%, clamp(1.75rem, 1.3rem + 2vw, 2.5rem)): section headings.
- **Title** (800, width 75%, 1.25rem; table titles 1.1rem at width 85%): sub-headings.
- **Figure** (800, width 70-75%, 1.35-1.6rem, tabular): secondary figures in the card split and the as-it-is / had-they-risen halves. The pay input uses the same voice at 2.6rem.
- **Body** (400, 17px, line-height 1.5): running text; the card sentence is 1.15rem / 1.4 at 34ch. Prose and intros are held to 68ch.
- **Label** (600, 0.95rem): field labels and segment text; table headers at 0.85rem in muted ink.
- **Source** (400, 0.8rem, line-height 1.4, muted, max 80ch): the "Source:" line under every figure block.

### Named Rules
**The Width-Axis Rule.** Hierarchy comes from width and weight of the one family, not from a second typeface. Numbers and headings condense; sentences never do.

**The Tabular Rule.** Every money figure, input value, table and chart label uses tabular numerals.

## Layout

Single column, mobile first, at a 375px baseline. The content sits in a 1240px container with a fluid gutter (clamp(16px, 4vw, 40px)). Sections are separated by a full-width 2px ink rule with 40px above and below, rather than by cards or background bands.

The lead (title, inputs, card) is one column on phones: a one-line title, the pay field at display size with a year/month segmented switch, country and children in one row (1.4fr / 1fr), then the plum card. From 960px the lead becomes two columns (5fr / 6fr, 48px gap): inputs and the "More about you" disclosure on the left, the card on the right, sticky 16px from the top. The cost chart always follows full width below the lead. Take-home splits figure and breakdown table from 860px (1fr / 1.3fr). The as-it-is / had-they-risen halves auto-fill at min 300px.

Wide tables scroll sideways inside a focusable region, with a "scrolls sideways" hint shown below 720px. Charts size to their container width with height 0.52 of width (240-380px), and move their direct labels into a right margin when there is room.

Every interactive target is at least 44px tall; inputs and buttons use 48px. Disclosure rows are full-width summaries with a drawn plus that rotates to a cross.

## Elevation & Depth

Flat. No surface casts a shadow and nothing is raised; depth is carried only by the plum field against the ground and by rules. The one `box-shadow` in the build is an inset 3px chartreuse underline on the active nav link, used as a line, not elevation. Motion is limited to a short tick when the figure changes (opacity and a 0.06em rise over 0.45s, ease cubic-bezier(0.16, 1, 0.3, 1)), the disclosure plus rotating, and a 1px press on buttons; all of it is removed under reduced motion.

### Named Rules
**The Flat Field Rule.** Separate things with a rule or a colour field, never a shadow or a gradient.

## Shapes

Small, firm corners: 4px on every control (inputs, selects, steppers, segmented controls, buttons, tooltip, status boxes), 6px on the stat card, 2px on focus rings. Controls have a heavy 2px ink border; the segmented control and stepper are one bordered strip divided by 2px ink lines. Structure uses rules: 2px ink rules open sections, totals and table heads; 1px hairlines separate rows. In charts, the "you" tag is a 3px-rounded chartreuse plate, the "you" point a 6px chartreuse dot with an ink ring, and cliffs hollow brick circles.

## Components

### Buttons
Firm, flat, filled.
- **Shape:** gently squared (4px), 2px border, 48px tall, 0 20px padding, 700 weight.
- **Share (primary):** marker fill and border, marker-ink text. Full width on the card below 480px, natural width above. One per view.
- **Hover / Active:** fill lightens to a paler chartreuse; press moves 1px down.
- **Ghost:** paper fill, ink border and text; fills with marker on hover. Used for secondary actions (load the risen thresholds, reset, run the hand-worked cases).
- **Focus:** 3px ink outline offset 2px; inside the card the outline is chartreuse.

### Inputs / Fields
- **Style:** paper fill, 2px ink border, 4px radius, 48px tall, tabular figures; hover turns the fill white. Selects carry a drawn chevron.
- **Pay field:** display-size (2.6rem, 800, width 70%) behind a condensed "£", 64px tall, with the year/month segmented control beside it.
- **Segmented control:** one bordered strip; the selected option is filled ink with paper text; focus is an inset chartreuse outline.
- **Stepper:** minus / value / plus in one bordered strip, 48px square buttons.
- **Changed / error:** an edited parameter gets a 3px plum border on a pale plum fill and a "· changed" note; invalid input turns the border brick.

### Stat Card (signature)
The plum field that answers the page's question. Order is fixed: the figure with its unit, one sentence with the pay in bold, a two-column tax / National Insurance split between plum hairlines, the share button with a "How this was worked out" link, a copy confirmation line, and the card's "Source:" line. 22px 20px padding on phones, 36px 40px on desktop, minimum 260px tall. Share copies this card's content as text.

### Source Line (signature)
Small (0.8rem) muted text beginning "Source:" that closes every block of figures: the card, both charts, the method table, take-home. On the card it sits under a plum hairline.

### Charts
SVG, drawn in plum and ink on the ground. Light grey gridlines, ink axis and zero line, tabular 12px tick labels. Series are told apart by weight, opacity and dash, and named by direct labels at the line ends (haloed in ground colour), never a legend. A dotted ink vertical and a chartreuse "you" tag mark the visitor's pay. A crosshair with an ink tooltip follows the pointer and the arrow keys. Bands are 9% plum; reference lines are dashed muted ink.

### Halves and Tables
As-it-is and had-they-risen values side by side, each introduced by a 14px line key: solid ink for as it is, dashed plum for had they risen. Tables use hairline row rules, a 2px ink rule under the head and above totals, muted header cells, and right-aligned numeric columns.

### Navigation
A plum masthead: the condensed bold title with the year in muted on-plum, and a single row of section links that scrolls sideways on phones. Links are 44px tall, muted on-plum, turning full on-plum with an underline on hover; the current section gets a 3px chartreuse underline.

### Disclosures
Full-width summary rows between a 2px ink top rule and a hairline bottom rule, a drawn plus at the left that rotates 45 degrees when open, a bold label and a muted hint line. The "more about you" sections stack as one run of disclosures: only the first carries the 2px rule, the rest share hairlines, so the first screen stays the pay, country, children and the card.

### Before and After
The reform view is ink on the ground, never a second plum card. Take-home as it is and with the change sit as halves (solid ink key, dashed plum key), then the change itself at a smaller stat size (clamp(3.2rem, 2.2rem + 5vw, 5.5rem), 900, width 62%) with the same tick as the freeze figure, one sentence, and a line-by-line table whose "As it is" and "With the change" headers carry the same 14px solid and dashed keys. The guarantees status box follows, then the cliffs compared (New / Gone / Moved / No change in bold, unchanged rows muted), then one chartreuse "Copy the comparison" button and a Source line. From 960px the result takes the left 6fr and the figure editor the right 5fr; below that the result comes first.

### Example Rows
A table on desktop (household, as it is, with the change, change), with the household cell carrying a condensed 800 name, a plain description, a 0.8rem muted source line naming cited and illustrative figures, and an underlined "Use as my household" text button (44px tall). Below 720px each row becomes a block: the household text full width, then the three figures in a three-column grid with small labels above them.

## Do's and Don'ts

### Do:
- **Do** end every block of figures with a "Source:" line in the source style.
- **Do** show the counterfactual as dashed and the actual as solid, in charts, keys and table totals alike.
- **Do** label chart series directly at the line, haloed in the ground colour.
- **Do** set figures and headings in condensed Archivo (width 62-75%, weight 800-900) and running text at normal width, with tabular numerals.
- **Do** keep tap targets at 44px or more (48px for inputs and buttons) and keep focus visible: 3px ink, or chartreuse on plum.
- **Do** keep prose to a 68ch measure.

### Don't:
- **Don't** use chartreuse for anything but a control or "you".
- **Don't** tell two series apart by hue alone.
- **Don't** add shadows, gradients or raised cards; use rules and the plum field.
- **Don't** drench any surface other than the stat card and masthead in plum.
- **Don't** add a second typeface; hierarchy comes from Archivo's width and weight.
- **Don't** use a chart legend where a direct label fits.

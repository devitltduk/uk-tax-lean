# Product

<!-- impeccable:product-schema 1 -->

<!-- Written without an interview: the person who commissioned this work asked for
the design and product decisions to be taken without questions. Facts below come
from that brief and from the repository; lines marked (inferred) are judgements
from the brief, not confirmed answers. -->

## Platform

web

## Users

- **The general public, first.** People who have just read a post about feeling
  skint despite a decent salary, arriving from a social link, mostly on a phone.
  Their job: find out, in a few seconds and with no tax knowledge, what the frozen
  thresholds cost them this year, and pass the figure on.
- **Journalists, campaigners and MP researchers, second.** They want a quotable
  figure with its sources and working, and to try their own figures (other
  thresholds, other rates) to test a claim.

## Product Purpose

A UK income tax, National Insurance and benefits calculator for one household in
2026-27, computed in the browser by a formal Lean model compiled to WebAssembly.
Its landing view reports what the threshold freeze costs the visitor in 2026-27:
income tax and employee NICs as they are, against the same with the frozen
thresholds risen with CPI since they were frozen. Success: a visitor gets their
figure, understands where it came from, and can share it in one tap.

## Positioning

The figures come from a model with machine-checked proofs (income tax never falls
as income rises; every pay at which take-home falls is listed), hand-worked golden
cases, and a continuous comparison with PolicyEngine UK. Both sides of the freeze
comparison are worked out by the same model, not by separate arithmetic on the
page. Nothing is sent to a server.

## Operating Context

- Arrival from a social link on a phone, often one-handed; a 375px-wide viewport is
  the baseline (inferred from the brief).
- The model loads in about 0.1 s; every calculation is local and instant.
- Secondary use on desktop by researchers checking working, sources and caveats.

## Capabilities and Constraints

- Static files only: `web/` plus the WebAssembly build in `web/dist/`. No
  framework, no server, no tracking.
- Works offline once loaded.
- The model covers 2026-27 only. The freeze comparison changes the personal
  allowance, the basic rate limit (and so the derived higher rate limit), and the
  Class 1 primary threshold and upper earnings limit; everything else stays at its
  2026-27 figure.
- Also on the page: take-home pay with benefits, the cliff map (pay at which a
  penny more leaves you worse off), the "guarantees hold" check for edited
  figures, and a self-check that runs the golden cases.

## Brand Commitments

- **Strictly neutral voice.** The freeze is a deliberate policy kept by
  governments of both main parties. Report the cost and how it was worked out; no
  adjectives about the policy, no political commentary.
- Never mention PolicyEngine critically on the page.
- Honest caveats in plain words: a prototype, not advice; what the proofs cover and
  what they do not. Not at the top of the page.

## Evidence on Hand

- Statutes and ONS series cited in `UkTax/Freeze.lean` and the README.
- Golden cases in `tests/golden.json` (hand-worked, with the working).
- No testimonials, users, press or endorsements exist; do not invent any.

## Product Principles

1. The visitor's own figure first; method one tap away, never in the way.
2. Every number on the page is the model's or is labelled as worked out on the page.
3. Neutral, plain English; a figure a journalist can quote with its source.
4. Mobile first, fast, offline, accessible.

## Accessibility & Inclusion

WCAG 2.2 AA: contrast, labels on every input, full keyboard use, visible focus,
large tap targets (at least 44px), respects reduced motion (inferred standard).

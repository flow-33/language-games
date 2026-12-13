# 📙 VISUAL_UPGRADE_EXISTING_PROJECT.md
Applying the same standards without breaking production

## 0. Prime Directive

Do not rewrite components. Wrap, tokenise, and enhance.

## 1. Introduce Tokens Safely

- Add tokens first
- Do not replace existing values immediately
- Apply to new/touched UI only

## 2. Border to Surface Migration

Replace borders in order:
1. Cards
2. Modals
3. Panels

Keep borders for tables and separators.

## 3. Wrap Interactions

- Do not rewrite buttons
- Wrap with Pressable
- Animate Radix state changes only

## 4. Typography Adjustments

Change order:
1. Weight
2. Line-height
3. Size

## 5. GSAP Usage Rule

Allowed only in hero / landing areas.

## 6. High-ROI Improvements

- Hover lift
- Better empty states
- Smoother scroll

## 7. Retrofit Success Criteria

Nothing breaks.
Users feel improvement but cannot pinpoint why.

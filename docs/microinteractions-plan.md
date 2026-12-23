# Microinteractions plan

Status: proposal, 2026-12-23. Nothing here is built yet.

Goal: make Kintally feel cleaner and more modern with the 13 microinteractions from the reference list, on the screens where each one helps. Presentation only: no balance, transfer or RPC logic changes.

The reference shows only the 13 names, so what each one means here is our reading of it.

## Rules for all of them

- **No new dependency.** Reanimated 4.5, Gesture Handler 2.32 and expo-haptics are installed.
- **One set of timings**, in a new `src/theme/motion.ts`: 120 ms for a press, 200 ms for a change of state, 280 ms for something moving. Nothing slower, nothing that bounces.
- **Motion explains a change.** It never delays a tap, and nothing loops.
- **Reduce Motion is respected.** Reanimated's timing, spring and layout animations follow the system setting by default. Pointer effects (5, 6) must check it themselves.
- **Hidden values stay hidden.** No animation may show an amount while "hide values" is on.
- Read the Expo v57 and Reanimated 4 docs for each API before using it. Check every step on web and on an Android phone, in light and dark.

## The 13

| # | Interaction | Where | How | Size |
|---|---|---|---|---|
| 1 | Button press | `Button` and `Pill` in `migrated-page.tsx`, then `TableRow` | Scale to 0.97 on press, as well as today's fade. Not all 177 pressables: the shared ones cover the main actions | S |
| 2 | Tab indicator | `SegmentedControl` (36 uses) | One raised background slides to the selected option instead of jumping. The bottom tab bar stays as it is | S |
| 3 | Number counter | `Amount` with `size="hero"` and `"title"` (Home) | Counts from the old value to the new one when it changes. Not on first load, not in lists, not while values are hidden. Screen readers get only the final value | M |
| 4 | Expanding cards | `Section` (collapsible), account groups, category budget rows | Content fades in and what is below slides down | M |
| 5 | Magnetic buttons | Public site: main call to action (`landing-screen.web.tsx`, `public-cta-band.web.tsx`) | The button moves up to 6 px towards the mouse. Mouse only | S |
| 6 | Mouse spotlight | Public site: feature cards on the landing page | A soft light follows the mouse inside the card. Mouse only | S |
| 7 | Icon morphing | Chevrons in the cards of step 4, eye icon in `PrivacyToggle` | One chevron rotates instead of swapping two icons; the eye cross-fades. No path morphing: Ionicons is a font | S |
| 8 | Expanding buttons | `BugReportFab` | Icon only; on mouse hover or keyboard focus it widens to show "Report a bug". Touch keeps the icon | S |
| 9 | Slide direction | `MonthSwitcher` on Monthly Budget and Category Budgets | Next month comes in from the right, previous from the left. Replaces the `FadeInDown` there | M |
| 10 | Animated sorting | Tags and Notes | Rows slide to their new place when the sort changes. Not Activity: it loads its order from the server, so rows are replaced, not moved | S |
| 11 | Drag and drop | Categories: reorder top-level categories | Drag handle, plus "Move up" and "Move down" for keyboard and screen readers. Saves to the existing `categories.sort_order` | L |
| 12 | Interruptible animations | All of the above | Not a separate feature: tapping again mid-animation turns it round from where it is. An exit check on every PR | – |
| 13 | Animated undo | Deleting a transaction (`transactions.tsx`), toast | The row collapses, and the toast slides in with Undo and a 5-second line. Undo puts the row back | L |

## Order

| PR | Contents | Why here |
|---|---|---|
| A | `motion.ts`, 1, 2, 7 (eye) | Small, in shared components, visible on almost every screen |
| B | 4, 7 (chevrons), 9, 10 | Things that move when you act on them |
| C | 3 | Alone, because it touches money figures |
| D | 5, 6, 8 | Mouse effects; the public site is separate from the app |
| E | 13 | Changes when a delete reaches the database |
| F | 11 | Largest, and it changes data |

Stop after B and look at it: A and B give most of the effect. D is the easiest to drop.

## The two that are more than visual

**13, undo.** Deleting a transaction removes the row for good, along with what hangs off it (attachments, splits, links). Recreating it afterwards would lose those. So the row is hidden first and deleted when the 5 seconds end.
- Closing the app in those 5 seconds means it is not deleted. That is the safe way to fail.
- Leaving the screen, or deleting a second row, must delete the first one at once and not lose it.
- If the delete fails, the row comes back with an error message.
- Balances and totals keep counting the transaction until it is really deleted.
- Transfers and bulk deletes keep today's confirmation.

**11, reorder.** `sort_order` also sets the order of the buckets in the Wage Flow chart, so dragging changes that too. "Restore default categories" puts the default ones back in their original order (`20261007000000_default_categories_v2.sql`), so its confirmation must say so. Save the whole order in one request, not one per row, so a failure can't leave it half done.

## Tests

- 2: the selected option is still announced and still changes on press.
- 3: ends on the exact value, shows nothing while hidden, does not animate with Reduce Motion.
- 11: the reorder function (first, last, unchanged), and Move up/down saves the same result as dragging.
- 13: undo keeps the row, the timer deletes once, a second delete or leaving the screen deletes the first, a failed delete restores it.
- The rest are visual: check by hand, with a screen recording in the PR.

## Before starting

- PR #42 is still open, and `transactions.tsx`, `protected-navigation.tsx` and `settings.tsx` have uncommitted changes from another session. A can start from `main` once #42 is merged; E needs that `transactions.tsx` work to land first.
- Work in a separate worktree while another session uses this folder.

## Left out

Animating the bottom tab bar, page transitions between screens, sounds, and undo for accounts, tags, notes and categories. Add undo there only if 13 works well.

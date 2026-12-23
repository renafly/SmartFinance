# Transactions page restyle

Status: approved 2026-12-23.

**Why:** the transactions page should look like the new Home (`2026-12-23-home-free-to-spend-design.md`). This extends that look beyond Home.

**What changes:** the totals strip becomes a solid blue block at the top, with the net total as the one large number. The filters and the list become borderless blocks with 32 px corners. Colours are the theme's `info` / `infoForeground` pair, so both themes keep readable text.

**What stays:** data, filters, default dates, table columns, bulk editing, undo, dialogs, the Scheduled tab.

**Approaches**

1. **Restyle the existing page (chosen).** Smallest change, no new data.
2. Add daily bars and period buttons. Rejected: a new query and a changed default, for something Home already shows.
3. Replace the table with two-line rows. Rejected for now: it reworks splits, repayments and bulk selection. Worth doing if the table still feels dated.

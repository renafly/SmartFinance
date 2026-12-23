-- Automatic tracking: some banks notify only an amount ("Pagou 16,80 EUR"), with no shop or person.
-- `description` is what the reviewer says the payment was. The captured title stays untouched
-- (transaction_candidates_guard_update), so duplicate detection keeps working on the bank's wording.

alter table public.transaction_candidates
    add column description text,
    add constraint transaction_candidates_description_length
        check (description is null or char_length(btrim(description)) between 1 and 255);

comment on column public.transaction_candidates.description is
  'Typed by the reviewer; becomes the transaction title. Null = use the captured title.';

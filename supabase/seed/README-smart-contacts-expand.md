# Smart Contacts expansion — apply instructions (Jan 1)

556 contacts verified from official sources on 2026-12-29.
Every row has `source_url` in `smart-contacts-expand.json` / `.csv`.

## Apply (once, after Irfan's OK)
1. Open Supabase Dashboard → SQL Editor.
2. Paste and run `supabase/migrations/202612290001_smart_contacts_expand.sql`.
3. It is safe to run again: existing rows (same name + district + category,
   or same name + district + shared phone) are skipped, nothing is overwritten.
4. Check Smart Contacts page: select Malappuram → Village Office / Police
   Station / Sub Registrar Office and confirm counts appear.

## Notes
- Smart Contacts stays PUBLIC (free customer service), as decided.
- Malappuram village offices: 50 of 138 have an official published phone;
  the remaining 88 are listed under `skipped` in the JSON — collect those
  numbers directly from taluk/village offices later, never guess.
- Statewide emergency numbers are stored under Thiruvananthapuram with
  `statewide` keyword (district column only allows the 14 districts).
- Numbers change over time; `last_verified_at` records the check date.

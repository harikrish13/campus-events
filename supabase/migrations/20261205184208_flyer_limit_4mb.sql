-- =============================================================================
-- CampusPulse — migration 10: flyer size limit 5 MB → 4 MB (P028, D-074)
-- =============================================================================
-- Requirement change approved by Hari (FR-13, US-06 AC4): Vercel Hobby caps a function's
-- request body at 4.5 MB, so a 4.5–5 MB flyer (plus the form fields) would be refused by the
-- platform with a raw 413 before the app's friendly check runs. The app now allows 4 MB
-- (src/features/events/flyer.ts) and the bucket repeats the same limit, so a direct Storage
-- API upload can't store a larger file either. Already-stored flyers are unaffected.
-- Test: supabase/tests/storage_test.sql ("FR-13 / D-074: bucket limits").
-- =============================================================================

update storage.buckets
   set file_size_limit = 4194304 -- 4 MiB
 where id = 'flyers';

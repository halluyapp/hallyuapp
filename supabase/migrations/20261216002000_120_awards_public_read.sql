-- 120 · Awards public read fix.
-- Every award_* read policy is "<public condition> OR is_admin()". Signed-out visitors (anon) had no
-- EXECUTE on is_admin(), so Postgres raised "permission denied for function is_admin" and the whole
-- awards page failed for anyone not signed in. is_admin() only returns a boolean for the caller's own
-- profile (false for anon), so granting EXECUTE leaks nothing.
grant execute on function public.is_admin() to anon;

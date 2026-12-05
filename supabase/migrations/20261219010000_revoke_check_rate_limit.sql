-- Only the service role (server functions) and SECURITY DEFINER triggers may use the rate limiter.
revoke execute on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;

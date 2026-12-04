-- create_notification was callable by anon/authenticated through the API, so anyone
-- could insert a notification (any title/body) for any user id. Only server-side
-- SECURITY DEFINER triggers/functions call it; the app never does.
revoke execute on function public.create_notification(uuid, text, text, text, jsonb) from public, anon, authenticated;

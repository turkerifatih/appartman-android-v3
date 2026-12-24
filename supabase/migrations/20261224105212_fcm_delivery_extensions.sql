-- Used only for server-side dispatch of short-lived, opaque wake tickets.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

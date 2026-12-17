-- 124: transient provider failures (5xx/timeouts) mark a provider 'degraded' (still routable)
-- instead of 'unavailable' (skipped forever). Auth/billing/rate-limit states are unchanged.
create or replace function public.operator_record_usage(p_provider text, p_model text, p_outcome text, p_task uuid default null, p_input_tokens integer default null, p_output_tokens integer default null, p_total_tokens integer default null, p_estimated_cost numeric default null, p_latency_ms integer default null, p_http_status integer default null, p_error_code text default null)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
begin
  insert into public.operator_provider_usage (task_id, provider, model, outcome, input_tokens, output_tokens, total_tokens, estimated_cost_usd, latency_ms, http_status, error_code)
  values (p_task, p_provider, p_model, p_outcome, p_input_tokens, p_output_tokens, p_total_tokens, p_estimated_cost, p_latency_ms, p_http_status, p_error_code);
  if p_outcome = 'succeeded' then
    update public.operator_provider set health = 'available', last_ok_at = now(), last_error_code = null, last_error_detail = null where provider = p_provider;
  else
    update public.operator_provider
       set last_error_at = now(), last_error_code = p_error_code,
           health = case
             when p_http_status = 401 or p_http_status = 403 then 'auth_error'
             when p_http_status = 402 then 'billing_error'
             when p_http_status = 429 then 'rate_limited'
             else 'degraded'
           end
     where provider = p_provider;
  end if;
end;
$function$;
revoke all on function public.operator_record_usage(text, text, text, uuid, integer, integer, integer, numeric, integer, integer, text) from public, anon, authenticated;
grant execute on function public.operator_record_usage(text, text, text, uuid, integer, integer, integer, numeric, integer, integer, text) to service_role;
update public.operator_provider set health = 'degraded' where health = 'unavailable' and enabled;

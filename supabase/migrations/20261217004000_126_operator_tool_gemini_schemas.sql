-- 126: Gemini rejects whole requests when any tool schema has non-string enums or untyped array items.
update public.operator_tool
set input_schema = jsonb_set(input_schema, '{properties,repeat_days}',
  '{"type":"integer","description":"Repeat interval in days: 0 (once), 1 (daily) or 7 (weekly)."}'::jsonb)
where name = 'campaign.schedule' and input_schema->'properties'->'repeat_days' ? 'enum';
update public.operator_tool
set input_schema = jsonb_set(input_schema, '{properties,steps,items}', '{"type":"string","maxLength":300}'::jsonb)
where name = 'task.plan' and input_schema->'properties' ? 'steps' and not (input_schema->'properties'->'steps' ? 'items');

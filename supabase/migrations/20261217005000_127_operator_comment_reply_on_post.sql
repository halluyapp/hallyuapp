-- 127: comment.reply can answer a mention inside a post (top-level comment) via post_id.
update public.operator_tool
set description = 'Reply to a comment in its exact thread (comment_id), or comment top-level on a post when the mention is in the post itself (post_id).',
    input_schema = '{"type":"object","required":["body"],"properties":{"body":{"type":"string","maxLength":2000,"minLength":1},"comment_id":{"type":"string","format":"uuid","description":"Comment to reply under."},"post_id":{"type":"string","format":"uuid","description":"Post to comment on when there is no comment to reply under."}},"additionalProperties":false}'::jsonb
where name = 'comment.reply';

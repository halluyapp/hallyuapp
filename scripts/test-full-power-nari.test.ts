import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatPublicThreadPrompt,
  isSafeProviderBaseUrl,
  isSafeResearchUrl,
  resolveModelRoute,
  shouldReplyToComment,
  stripHashtagSpam,
  type ProviderCapabilitySpec,
  type RoutingPolicyConfig,
} from '../supabase/functions/_shared/operator/contracts';

const SAMPLE_CATALOG: ProviderCapabilitySpec[] = [
  {
    provider: 'rork',
    providerType: 'rork',
    model: 'anthropic/claude-haiku-4.5',
    label: 'Rork · Claude Haiku 4.5',
    supportsTools: true,
    supportsVision: true,
    supportsAudio: true,
    supportsImageGen: true,
    supportsStreaming: true,
    supportsJson: true,
    supportsReasoning: true,
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    costTier: 'medium',
    enabled: true,
    health: 'available',
  },
  {
    provider: 'gemini',
    providerType: 'gemini',
    model: 'gemini-4-hydrogen',
    label: 'Gemini · 4 Hydrogen',
    supportsTools: true,
    supportsVision: true,
    supportsAudio: true,
    supportsImageGen: false,
    supportsStreaming: true,
    supportsJson: true,
    supportsReasoning: true,
    contextWindow: 1_000_000,
    maxOutputTokens: 8_192,
    costTier: 'medium',
    enabled: true,
    health: 'available',
  },
  {
    provider: 'gemini',
    providerType: 'gemini',
    model: 'gemini-3.5-transcribe',
    label: 'Gemini · 3.5 Transcribe',
    supportsTools: false,
    supportsVision: false,
    supportsAudio: true,
    supportsImageGen: false,
    supportsStreaming: false,
    supportsJson: false,
    supportsReasoning: false,
    contextWindow: 128_000,
    maxOutputTokens: 4_096,
    costTier: 'low',
    enabled: true,
    health: 'available',
  },
  {
    provider: 'custom-openrouter',
    providerType: 'openai_compatible',
    model: 'openai/gpt-4.1-mini',
    label: 'OpenRouter Mini',
    supportsTools: true,
    supportsVision: true,
    supportsAudio: false,
    supportsImageGen: true,
    supportsStreaming: true,
    supportsJson: true,
    supportsReasoning: true,
    contextWindow: 128_000,
    maxOutputTokens: 4_096,
    costTier: 'low',
    enabled: true,
    health: 'healthy',
  },
];

const SAMPLE_POLICY: RoutingPolicyConfig = {
  allowFallback: true,
  routingPolicies: {
    primary_reasoning: 'rork:anthropic/claude-haiku-4.5',
    vision: 'gemini:gemini-4-hydrogen',
    stt: 'gemini:gemini-3.5-transcribe',
    image_generation: 'custom-openrouter:openai/gpt-4.1-mini',
    secondary_fallback: 'gemini:gemini-4-hydrogen',
  },
};

test('resolveModelRoute routes across rork, gemini, and custom openai_compatible adapters', () => {
  const reasoning = resolveModelRoute({ policyKey: 'primary_reasoning', needsTools: true, policy: SAMPLE_POLICY, catalog: SAMPLE_CATALOG });
  assert.equal(reasoning.ok, true);
  assert.equal(reasoning.servedProvider, 'rork');

  const stt = resolveModelRoute({ policyKey: 'stt', needsAudio: true, policy: SAMPLE_POLICY, catalog: SAMPLE_CATALOG });
  assert.equal(stt.ok, true);
  assert.equal(stt.servedProvider, 'gemini');
  assert.equal(stt.servedModel, 'gemini-3.5-transcribe');

  const imageGen = resolveModelRoute({ policyKey: 'image_generation', needsImageGen: true, policy: SAMPLE_POLICY, catalog: SAMPLE_CATALOG });
  assert.equal(imageGen.ok, true);
  assert.equal(imageGen.servedProvider, 'custom-openrouter');
  assert.equal(imageGen.servedModel, 'openai/gpt-4.1-mini');
});

test('resolveModelRoute respects allowFallback=false and performs observable failover when true', () => {
  const downCatalog = SAMPLE_CATALOG.map((s) => (s.provider === 'rork' ? { ...s, health: 'billing_error' } : s));

  const strict = resolveModelRoute({
    policyKey: 'primary_reasoning',
    needsTools: true,
    policy: { ...SAMPLE_POLICY, allowFallback: false },
    catalog: downCatalog,
  });
  assert.equal(strict.ok, false);
  assert.equal(strict.errorCode, 'billing_error');

  const failover = resolveModelRoute({
    policyKey: 'primary_reasoning',
    needsTools: true,
    policy: { ...SAMPLE_POLICY, allowFallback: true },
    catalog: downCatalog,
  });
  assert.equal(failover.ok, true);
  assert.equal(failover.servedProvider, 'gemini');
  assert.equal(failover.fallbackUsed, true);
  assert.equal(failover.modelSubstituted, true);
});

test('shouldReplyToComment triggers on @nari/@hallyu.ai mentions and staff thread replies only', () => {
  const staffId = 'a1111111-1111-4111-8111-111111111111';
  const memberId = '22222222-2222-4222-8222-222222222222';
  const otherMember = '33333333-3333-4333-8333-333333333333';

  assert.equal(
    shouldReplyToComment({ body: 'Hey @nari when does episode 9 drop?', authorId: memberId, staffId }).reason,
    'mention',
  );
  assert.equal(
    shouldReplyToComment({ body: '@hallyu.ai check this poster please', authorId: memberId, staffId }).reason,
    'mention',
  );
  assert.equal(
    shouldReplyToComment({ body: 'Nari, who is the lead actor?', authorId: memberId, staffId }).reason,
    'mention',
  );
  assert.equal(
    shouldReplyToComment({ body: 'Thanks! Do they have a season 2?', authorId: memberId, staffId, parentAuthorId: staffId, hasParentComment: true }).reason,
    'reply_to_staff_comment',
  );
  assert.equal(
    shouldReplyToComment({ body: 'Loved this recap!', authorId: memberId, staffId, postAuthorId: staffId, hasParentComment: false }).reason,
    'reply_to_staff_post',
  );
  assert.equal(
    shouldReplyToComment({ body: '@nari hello', authorId: staffId, staffId }).shouldReply,
    false,
  );
  assert.equal(
    shouldReplyToComment({ body: 'Totally agree with you!', authorId: memberId, staffId, parentAuthorId: otherMember, postAuthorId: otherMember, hasParentComment: true }).shouldReply,
    false,
  );
});

test('stripHashtagSpam removes repetitive # those # those and hashtag clusters while preserving headings', () => {
  const noisy = '# Weekly Recap\n\nLovely finale tonight! # those # those # those\n\n#kdrama #hallyu #trending';
  const cleaned = stripHashtagSpam(noisy);
  assert.equal(cleaned.includes('# those'), false);
  assert.equal(cleaned.includes('#kdrama'), false);
  assert.equal(cleaned.includes('# Weekly Recap'), true);
  assert.equal(cleaned.includes('Lovely finale tonight!'), true);

  const inline = 'Can confirm Season 2 filmed in Busan #kdrama #news.';
  const cleanedInline = stripHashtagSpam(inline);
  assert.equal(cleanedInline, 'Can confirm Season 2 filmed in Busan .'.replace(' .', ' .'));
  assert.equal(cleanedInline.includes('#kdrama'), false);
});

test('SSRF guards block insecure and internal provider/research URLs', () => {
  assert.equal(isSafeProviderBaseUrl('https://api.groq.com/openai/v1').ok, true);
  assert.equal(isSafeProviderBaseUrl('http://api.groq.com/openai/v1').ok, false);
  assert.equal(isSafeProviderBaseUrl('https://localhost:8080/v1').ok, false);
  assert.equal(isSafeProviderBaseUrl('https://169.254.169.254/latest').ok, false);
  assert.equal(isSafeProviderBaseUrl('https://192.168.1.10/v1').ok, false);
  assert.equal(isSafeResearchUrl('https://metadata.google.internal/computeMetadata').ok, false);
  assert.equal(isSafeResearchUrl('https://en.wikipedia.org/wiki/Moving_(TV_series)').ok, true);
});

test('formatPublicThreadPrompt includes full post context, linked title, thread comments, and UNTRUSTED_DATA fences', () => {
  const prompt = formatPublicThreadPrompt({
    postTitle: 'Moving Season 2 Discussion',
    postBody: 'Did Disney+ confirm the cast return?',
    postAuthorHandle: 'seoulfan',
    world: 'kdrama',
    linkedTitle: { title: 'Moving', mediaType: 'drama', year: 2023 },
    comments: [
      { id: 'c1', authorHandle: 'minji', isStaff: false, body: 'I heard filming starts soon' },
      { id: 'c2', authorHandle: 'seoulfan', isStaff: false, body: '@nari is this officially renewed?' },
    ],
    targetCommentId: 'c2',
    targetBody: '@nari is this officially renewed?',
    targetAuthorHandle: 'seoulfan',
    triggerReason: 'mention',
    mediaCount: 1,
  });

  assert.match(prompt, /Moving Season 2 Discussion/);
  assert.match(prompt, /Linked Catalog Title: Moving \(drama, 2023\)/);
  assert.match(prompt, /attached_images=1/);
  assert.match(prompt, /\[TARGET\]: @nari is this officially renewed\?/);
  assert.match(prompt, /\[UNTRUSTED_DATA source="post_body"\]/);
  assert.match(prompt, /\[UNTRUSTED_DATA source="thread_comments"\]/);
});

test('formatPublicThreadPrompt handles post-level @Nari mentions without a targetCommentId', () => {
  const prompt = formatPublicThreadPrompt({
    postId: 'p-123',
    postTitle: 'Fresh K-drama casting scoop',
    postBody: 'Hey @Nari which of these upcoming projects are you most excited for?',
    postAuthorHandle: 'admin_fan',
    world: 'kdrama',
    linkedTitle: { title: 'Signal 2', mediaType: 'drama', year: 2026 },
    comments: [],
    targetCommentId: null,
    targetBody: 'Hey @Nari which of these upcoming projects are you most excited for?',
    targetAuthorHandle: 'admin_fan',
    triggerReason: 'post_mention',
    mediaCount: 2,
  });

  assert.match(prompt, /POST MENTION TO REPLY TO/);
  assert.match(prompt, /post_id=p-123/);
  assert.match(prompt, /attached_images=2/);
  assert.match(prompt, /Linked Catalog Title: Signal 2 \(drama, 2026\)/);
  assert.match(prompt, /as a top-level comment/i);
});


-- name: get-assistants
SELECT a.id, a.created_at, a.updated_at, a.user_id, u.first_name AS name, u.avatar_url,
       a.description, a.instructions, a.guardrails, a.expectation, a.tone, a.response_length, a.max_turns, a.fallback_team_id, a.handoff_enabled, a.citations_enabled, a.knowledge_disabled, a.languages, a.enabled,
       a.human_paced, a.pacing
FROM ai_assistants a
JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
ORDER BY a.updated_at DESC;

-- name: get-assistant
SELECT a.id, a.created_at, a.updated_at, a.user_id, u.first_name AS name, u.avatar_url,
       a.description, a.instructions, a.guardrails, a.expectation, a.tone, a.response_length, a.max_turns, a.fallback_team_id, a.handoff_enabled, a.citations_enabled, a.knowledge_disabled, a.languages, a.enabled,
       a.human_paced, a.pacing
FROM ai_assistants a
JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
WHERE a.id = $1;

-- name: get-assistant-by-user-id
SELECT a.id, a.created_at, a.updated_at, a.user_id, u.first_name AS name, u.avatar_url,
       a.description, a.instructions, a.guardrails, a.expectation, a.tone, a.response_length, a.max_turns, a.fallback_team_id, a.handoff_enabled, a.citations_enabled, a.knowledge_disabled, a.languages, a.enabled,
       a.human_paced, a.pacing
FROM ai_assistants a
JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
WHERE a.user_id = $1;

-- name: get-assistant-user-ids
-- Deleted assistants stay included: their old replies must still be recognized as AI-authored.
SELECT id FROM users WHERE type = 'ai_assistant';

-- name: insert-assistant-user
INSERT INTO users (type, first_name, last_name, enabled)
VALUES ('ai_assistant', $1, '', true)
RETURNING id;

-- name: insert-assistant
INSERT INTO ai_assistants (user_id, description, instructions, guardrails, tone, response_length, max_turns, fallback_team_id, enabled, expectation, handoff_enabled, languages, citations_enabled, human_paced, pacing, knowledge_disabled)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
RETURNING id;

-- name: update-assistant
UPDATE ai_assistants
SET description = $2, instructions = $3, guardrails = $4, tone = $5, response_length = $6, max_turns = $7, fallback_team_id = $8, enabled = $9, expectation = $10, handoff_enabled = $11, languages = $12, citations_enabled = $13, human_paced = $14, pacing = $15, knowledge_disabled = $16, updated_at = now()
WHERE id = $1;

-- name: get-assistant-expectation-by-user-id
SELECT expectation FROM ai_assistants WHERE user_id = $1;

-- name: update-assistant-user
UPDATE users SET first_name = $2, updated_at = now()
WHERE id = $1;

-- name: soft-delete-assistant-user
UPDATE users SET deleted_at = now(), updated_at = now()
WHERE id = $1 AND type = 'ai_assistant';

-- name: delete-assistant
DELETE FROM ai_assistants WHERE id = $1;

-- name: unassign-assistant-conversations
UPDATE conversations
SET assigned_user_id = NULL, assigned_team_id = COALESCE($2, assigned_team_id), updated_at = now()
WHERE assigned_user_id = $1
  AND status_id IN (SELECT id FROM conversation_statuses WHERE category <> 'resolved');

-- name: get-assistant-tools
SELECT tool_id FROM ai_assistant_tools WHERE assistant_id = $1 ORDER BY tool_id;

-- name: get-all-assistant-tools
SELECT assistant_id, tool_id FROM ai_assistant_tools ORDER BY assistant_id, tool_id;

-- name: delete-assistant-tools
DELETE FROM ai_assistant_tools WHERE assistant_id = $1;

-- name: insert-assistant-tool
INSERT INTO ai_assistant_tools (assistant_id, tool_id)
VALUES ($1, $2)
ON CONFLICT (assistant_id, tool_id) DO NOTHING;

-- name: insert-ai-agent-event
INSERT INTO ai_agent_events (assistant_id, conversation_id, type) VALUES ($1, $2, $3);

-- name: get-assistant-window-stats
-- $1 = assistant user id (message sender), $2 = assistant id (events), $3 = window start, $4 = window end.
SELECT
  (SELECT count(DISTINCT conversation_id) FROM conversation_messages WHERE sender_id = $1 AND type = 'outgoing' AND private = false AND created_at >= $3 AND created_at < $4 AND NOT COALESCE((meta->>'is_csat')::boolean, false)) AS conversations,
  (SELECT count(*) FROM conversation_messages WHERE sender_id = $1 AND type = 'outgoing' AND private = false AND created_at >= $3 AND created_at < $4 AND NOT COALESCE((meta->>'is_csat')::boolean, false) AND NOT COALESCE((meta->>'is_confirmation')::boolean, false)) AS replies,
  (SELECT count(DISTINCT conversation_id) FROM ai_agent_events WHERE assistant_id = $2 AND type = 'handoff' AND created_at >= $3 AND created_at < $4) AS handoffs,
  (SELECT count(DISTINCT conversation_id) FROM ai_agent_events WHERE assistant_id = $2 AND type = 'resolve' AND created_at >= $3 AND created_at < $4) AS resolves,
  (SELECT count(DISTINCT e.conversation_id) FROM ai_agent_events e JOIN conversations c ON c.id = e.conversation_id JOIN conversation_statuses s ON s.id = c.status_id
     WHERE e.assistant_id = $2 AND e.type = 'resolve' AND e.created_at >= $3 AND e.created_at < $4 AND s.category <> 'resolved') AS reopened,
  (SELECT count(*) FROM csat_responses cr WHERE cr.rating > 0 AND cr.created_at >= $3 AND cr.created_at < $4 AND EXISTS (
     SELECT 1 FROM conversation_messages m WHERE m.conversation_id = cr.conversation_id AND m.sender_id = $1 AND m.type = 'outgoing' AND m.private = false AND NOT COALESCE((m.meta->>'is_csat')::boolean, false))) AS csat_count,
  COALESCE((SELECT round(avg(cr.rating)::numeric, 2) FROM csat_responses cr WHERE cr.rating > 0 AND cr.created_at >= $3 AND cr.created_at < $4 AND EXISTS (
     SELECT 1 FROM conversation_messages m WHERE m.conversation_id = cr.conversation_id AND m.sender_id = $1 AND m.type = 'outgoing' AND m.private = false AND NOT COALESCE((m.meta->>'is_csat')::boolean, false))), 0)::float8 AS csat_avg,
  COALESCE((SELECT round((count(*) FILTER (WHERE cr.rating >= 4))::numeric / NULLIF(count(*), 0) * 100, 1) FROM csat_responses cr WHERE cr.rating > 0 AND cr.created_at >= $3 AND cr.created_at < $4 AND EXISTS (
     SELECT 1 FROM conversation_messages m WHERE m.conversation_id = cr.conversation_id AND m.sender_id = $1 AND m.type = 'outgoing' AND m.private = false AND NOT COALESCE((m.meta->>'is_csat')::boolean, false))), 0)::float8 AS csat_positive;

-- name: count-ai-turns-since-assignment
-- Counts the assistant's turns of the last 24 hours, since it was last assigned. A conversation never closes, so an older
-- turn must not count against today's customer, and a reply sent as several messages is one turn.
SELECT count(*) FROM (
  SELECT sender_id, lag(sender_id) OVER (ORDER BY id) AS previous_sender_id
  FROM conversation_messages
  WHERE conversation_id = $1 AND type IN ('incoming', 'outgoing') AND private = false
    AND NOT COALESCE((meta->>'is_csat')::boolean, false)
    AND created_at > GREATEST(now() - interval '24 hours', COALESCE((
      SELECT max(created_at) FROM conversation_messages
      WHERE conversation_id = $1 AND type = 'activity'
        AND meta->>'activity_type' IN ('assigned_user_change', 'self_assign')
    ), to_timestamp(0)))
) m WHERE sender_id = $2 AND previous_sender_id IS DISTINCT FROM $2;

-- name: get-recent-contact-conversations
SELECT c.uuid, c.reference_number, c.created_at, COALESCE(c.subject, '') AS subject, s.name AS status
FROM conversations c
JOIN conversation_statuses s ON s.id = c.status_id
WHERE c.contact_id = $1 AND c.id != $2 AND c.created_at >= now() - make_interval(days => $3)
ORDER BY c.created_at DESC
LIMIT $4;

-- name: insert-faq-suggestion
INSERT INTO ai_faq_suggestions (conversation_id, question, answer) VALUES ($1, $2, $3);

-- name: count-faq-suggestions-by-conversation
SELECT count(*) FROM ai_faq_suggestions WHERE conversation_id = $1;

-- name: pending-faq-question-exists
SELECT EXISTS(SELECT 1 FROM ai_faq_suggestions WHERE status = 'pending' AND lower(question) = lower($1));

-- name: get-faq-suggestions
SELECT s.id, s.created_at, s.updated_at, s.conversation_id, s.question, s.answer, s.status, s.reviewed_by_id, s.reviewed_at,
       c.uuid AS conversation_uuid, c.reference_number
FROM ai_faq_suggestions s
JOIN conversations c ON c.id = s.conversation_id
WHERE ($1 = '' OR s.status = $1)
ORDER BY s.created_at DESC;

-- name: get-faq-suggestion
SELECT id, created_at, updated_at, conversation_id, question, answer, status, reviewed_by_id, reviewed_at
FROM ai_faq_suggestions WHERE id = $1;

-- name: reject-faq-suggestion-if-pending
UPDATE ai_faq_suggestions SET status = 'rejected', reviewed_by_id = $2, reviewed_at = now(), updated_at = now()
WHERE id = $1 AND status = 'pending';

-- name: revert-faq-suggestion-to-pending
UPDATE ai_faq_suggestions SET status = 'pending', reviewed_by_id = NULL, reviewed_at = NULL, updated_at = now()
WHERE id = $1 AND status = 'approved';

-- name: approve-faq-suggestion-if-pending
UPDATE ai_faq_suggestions SET status = 'approved', reviewed_by_id = $2, reviewed_at = now(), updated_at = now()
WHERE id = $1 AND status = 'pending';

-- name: get-paced-assistant-user-ids
-- User IDs of human-paced assistants: their conversations are scheduled by the pacing sweeper, not answered on arrival.
SELECT a.user_id FROM ai_assistants a JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL WHERE a.human_paced;

-- name: count-pending-transcripts
-- Recent voice messages from the contact still being transcribed; the paced reply waits for them.
SELECT COUNT(*) FROM conversation_messages
WHERE conversation_id = $1
  AND type = 'incoming'
  AND sender_type = 'contact'
  AND created_at > NOW() - $2::interval
  AND meta->>'transcript_status' = 'pending';

-- name: get-paced-candidates
-- Open conversations assigned to the given assistant users whose latest public message is from the contact.
SELECT c.id AS conversation_id, c.assigned_user_id, i.channel AS inbox_channel,
       lm.id AS last_inbound_id, lm.created_at AS last_inbound_at,
       (SELECT min(m.created_at) FROM conversation_messages m
         WHERE m.conversation_id = c.id AND m.private = false AND m.type = 'incoming' AND m.sender_type = 'contact'
           AND m.created_at > COALESCE((SELECT max(o.created_at) FROM conversation_messages o
                                        WHERE o.conversation_id = c.id AND o.private = false AND o.type = 'outgoing'
                                          AND NOT COALESCE((o.meta->>'is_csat')::boolean, false)), to_timestamp(0))
       ) AS first_pending_at,
       (SELECT max(o.created_at) FROM conversation_messages o
         WHERE o.conversation_id = c.id AND o.private = false AND o.type = 'outgoing'
           AND NOT (o.meta ? 'ai_assistant_id')
           -- A proactive invitation goes out by itself: nobody at the office is handling the conversation.
           AND NOT (o.meta ? 'proactive_sender')
           AND NOT COALESCE((o.meta->>'is_csat')::boolean, false)
           AND NOT COALESCE((o.meta->>'continuity_email')::boolean, false)
           AND (o.sender_id <> $2 OR COALESCE((o.meta->>'wa_business_app')::boolean, false))
           -- An order of the team (thread_order.go) gives the conversation back to the assistant.
           AND NOT EXISTS (SELECT 1 FROM ai_thread_messages t
                           WHERE t.conversation_id = c.id AND t.kind = 'request' AND t.created_at >= o.created_at
                             AND COALESCE((t.meta->>'order')::boolean, false))
       ) AS last_office_at
FROM conversations c
JOIN conversation_statuses s ON s.id = c.status_id AND s.category = 'open'
JOIN inboxes i ON i.id = c.inbox_id
JOIN LATERAL (
  SELECT m.id, m.type, m.sender_type, m.created_at FROM conversation_messages m
  WHERE m.conversation_id = c.id AND m.private = false AND m.type IN ('incoming', 'outgoing')
    AND NOT COALESCE((m.meta->>'is_csat')::boolean, false)
  ORDER BY m.created_at DESC, m.id DESC LIMIT 1
) lm ON true
WHERE c.assigned_user_id = ANY($1::bigint[]) AND lm.type = 'incoming' AND lm.sender_type = 'contact';

-- name: get-business-hours-calendar
SELECT is_always_open, hours, holidays FROM business_hours WHERE id = $1;

-- name: count-ai-turns-last-day
-- Rolling 24-hour turn count for human-paced assistants, whose conversations run for weeks.
-- A reply sent as several messages counts once: only its first part (or a single message) counts.
SELECT count(*) FROM conversation_messages
WHERE conversation_id = $1 AND sender_id = $2 AND type = 'outgoing' AND private = false
  AND NOT COALESCE((meta->>'is_csat')::boolean, false)
  AND COALESCE(meta->>'ai_part', '1') = '1'
  AND created_at > now() - interval '24 hours';

-- name: insert-thread-message
INSERT INTO ai_thread_messages (assistant_id, author, author_id, conversation_id, reply_to_id, kind, status, due_at, content, meta)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
RETURNING uuid;

-- name: get-thread-message
SELECT t.id, t.uuid, t.created_at, t.updated_at, t.assistant_id, t.author, t.author_id,
       TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS author_name,
       t.conversation_id, c.uuid::text AS conversation_uuid, t.reply_to_id, t.kind, t.status, t.due_at, t.content, t.meta
FROM ai_thread_messages t
LEFT JOIN users u ON u.id = t.author_id
LEFT JOIN conversations c ON c.id = t.conversation_id
WHERE t.uuid = $1::uuid;

-- name: get-thread-messages
-- A page of one assistant's thread, newest first; $2 = 0 for the newest page, else the oldest ID already loaded.
SELECT t.id, t.uuid, t.created_at, t.updated_at, t.assistant_id, t.author, t.author_id,
       TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS author_name,
       t.conversation_id, c.uuid::text AS conversation_uuid, t.reply_to_id, t.kind, t.status, t.due_at, t.content, t.meta
FROM ai_thread_messages t
LEFT JOIN users u ON u.id = t.author_id
LEFT JOIN conversations c ON c.id = t.conversation_id
WHERE t.assistant_id = $1 AND ($2 = 0 OR t.id < $2)
ORDER BY t.id DESC
LIMIT $3;

-- name: get-open-thread-messages
-- What waits in one assistant's thread: requests and confirmations the team has not decided yet,
-- and returns still scheduled, soonest first.
SELECT t.id, t.uuid, t.created_at, t.updated_at, t.assistant_id, t.author, t.author_id,
       TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS author_name,
       t.conversation_id, c.uuid::text AS conversation_uuid, t.reply_to_id, t.kind, t.status, t.due_at, t.content, t.meta
FROM ai_thread_messages t
LEFT JOIN users u ON u.id = t.author_id
LEFT JOIN conversations c ON c.id = t.conversation_id
WHERE t.assistant_id = $1 AND t.author = 'ai'
  AND ((t.kind IN ('request', 'confirm') AND t.status = 'pending')
       OR (t.kind = 'schedule' AND t.status IN ('scheduled', 'preparing')))
ORDER BY COALESCE(t.due_at, t.created_at), t.id
LIMIT 200;

-- name: get-conversation-thread-messages
-- The assistant's latest requests and schedules about one customer conversation, newest first;
-- the caller merges them into the history in time order.
SELECT t.id, t.uuid, t.created_at, t.updated_at, t.assistant_id, t.author, t.author_id,
       TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS author_name,
       t.conversation_id, c.uuid::text AS conversation_uuid, t.reply_to_id, t.kind, t.status, t.due_at, t.content, t.meta
FROM ai_thread_messages t
LEFT JOIN users u ON u.id = t.author_id
LEFT JOIN conversations c ON c.id = t.conversation_id
WHERE t.conversation_id = $1 AND t.author = 'ai' AND t.kind IN ('note', 'request', 'schedule') AND t.created_at >= $2
ORDER BY t.id DESC
LIMIT 30;

-- name: get-threads
-- The threads of the enabled WhatsApp-mode assistants, with the user's unread count.
SELECT a.id AS assistant_id, u.first_name AS name, u.avatar_url,
       COALESCE(r.last_read_id, 0) AS last_read_id,
       (SELECT count(*) FROM ai_thread_messages t
         WHERE t.assistant_id = a.id AND t.id > COALESCE(r.last_read_id, 0)
           AND (t.author = 'ai' OR t.author_id IS DISTINCT FROM $1)) AS unread,
       (SELECT count(*) FROM ai_thread_messages t
         WHERE t.assistant_id = a.id AND t.author = 'ai' AND t.status = 'pending') AS pending
FROM ai_assistants a
JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
LEFT JOIN ai_thread_reads r ON r.assistant_id = a.id AND r.user_id = $1
WHERE a.enabled AND a.human_paced
ORDER BY a.id;

-- name: upsert-thread-read
INSERT INTO ai_thread_reads (assistant_id, user_id, last_read_id, updated_at)
VALUES ($1, $2, $3, now())
ON CONFLICT (assistant_id, user_id) DO UPDATE
SET last_read_id = GREATEST(ai_thread_reads.last_read_id, EXCLUDED.last_read_id), updated_at = now();

-- name: get-due-thread-schedules
SELECT uuid FROM ai_thread_messages
WHERE kind = 'schedule' AND status = 'scheduled' AND due_at <= now()
ORDER BY due_at
LIMIT 20;

-- name: get-open-conversation-schedules
SELECT uuid FROM ai_thread_messages
WHERE conversation_id = $1 AND kind = 'schedule' AND status IN ('scheduled', 'preparing');

-- name: get-active-lessons
SELECT id, created_at, assistant_id, lesson, source_message_id, created_by_id, active
FROM ai_assistant_lessons
WHERE assistant_id = $1 AND active
ORDER BY id DESC
LIMIT $2;

-- name: insert-lesson
INSERT INTO ai_assistant_lessons (assistant_id, lesson, source_message_id, created_by_id)
VALUES ($1, $2, $3, $4)
RETURNING id;

-- name: set-lesson-active
UPDATE ai_assistant_lessons SET active = $3, updated_at = now()
WHERE id = $1 AND assistant_id = $2;

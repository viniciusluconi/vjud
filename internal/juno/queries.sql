-- name: get-messages
-- The newest messages first. $2 is the message they come before, 0 for the last ones.
SELECT m.id, m.created_at, m.updated_at, m.uuid, m.user_id, m.role, m.status, m.content, m.error, m.reply_to_id, m.steps, m.approval, m.reaction, m.feedback, m.starred, m.mentions,
    q.uuid AS quote_uuid, q.role AS quote_role, LEFT(q.content, 300) AS quote_text, COUNT(*) OVER () AS total
FROM juno_messages m
LEFT JOIN juno_messages q ON q.id = m.reply_to_id
WHERE m.user_id = $1 AND ($2 = 0 OR m.id < $2) AND (NOT $4 OR m.starred)
ORDER BY m.id DESC
LIMIT $3;

-- name: get-messages-from
-- Everything from a message on, for a page that jumps to an old one.
SELECT m.id, m.created_at, m.updated_at, m.uuid, m.user_id, m.role, m.status, m.content, m.error, m.reply_to_id, m.steps, m.approval, m.reaction, m.feedback, m.starred, m.mentions,
    q.uuid AS quote_uuid, q.role AS quote_role, LEFT(q.content, 300) AS quote_text
FROM juno_messages m
LEFT JOIN juno_messages q ON q.id = m.reply_to_id
WHERE m.user_id = $1 AND m.id >= $2
ORDER BY m.id DESC;

-- name: get-message
SELECT m.id, m.created_at, m.updated_at, m.uuid, m.user_id, m.role, m.status, m.content, m.error, m.reply_to_id, m.steps, m.approval, m.reaction, m.feedback, m.starred, m.mentions,
    q.uuid AS quote_uuid, q.role AS quote_role, LEFT(q.content, 300) AS quote_text
FROM juno_messages m
LEFT JOIN juno_messages q ON q.id = m.reply_to_id
WHERE m.user_id = $1 AND m.uuid = $2;

-- name: search-messages
SELECT m.id, m.created_at, m.updated_at, m.uuid, m.user_id, m.role, m.status, m.content, m.error, m.reply_to_id, m.steps, m.approval, m.reaction, m.feedback, m.starred, m.mentions,
    NULL AS quote_uuid, NULL AS quote_role, NULL AS quote_text
FROM juno_messages m
WHERE m.user_id = $1
  AND translate(lower(m.content), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
      LIKE translate(lower($2), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') ESCAPE '\'
ORDER BY m.id DESC
LIMIT $3;

-- name: get-next-queued
SELECT m.id, m.created_at, m.updated_at, m.uuid, m.user_id, m.role, m.status, m.content, m.error, m.reply_to_id, m.steps, m.approval, m.reaction, m.feedback, m.starred, m.mentions,
    NULL AS quote_uuid, NULL AS quote_role, NULL AS quote_text
FROM juno_messages m
WHERE m.user_id = $1 AND m.status = 'queued'
ORDER BY m.id
LIMIT 1;

-- name: insert-message
INSERT INTO juno_messages (user_id, role, status, content, reply_to_id, mentions)
VALUES ($1, $2, $3, $4, (SELECT id FROM juno_messages WHERE user_id = $1 AND uuid = NULLIF($5, '')::uuid), $6)
RETURNING uuid;

-- name: update-answer
UPDATE juno_messages
SET status = $2, content = $3, error = $4, steps = $5, approval = $6, updated_at = now()
WHERE id = $1 AND status <> 'stopped'
RETURNING updated_at;

-- name: mark-message
-- NULL leaves a mark as it is.
UPDATE juno_messages
SET reaction = COALESCE($3, reaction), feedback = COALESCE($4, feedback), starred = COALESCE($5, starred), updated_at = now()
WHERE user_id = $1 AND uuid = $2;

-- name: delete-messages
-- $3 deletes the whole conversation, $4 without its starred messages. Of single messages, an answer Juno is still working on stays,
-- and one that waits its turn goes with its question.
WITH chosen AS (
    SELECT id, role FROM juno_messages
    WHERE user_id = $1
      AND ($3 OR (uuid = ANY($2::uuid[]) AND status NOT IN ('queued', 'running', 'waiting')))
      AND NOT ($3 AND $4 AND starred)
)
DELETE FROM juno_messages m
WHERE m.user_id = $1
  AND (m.id IN (SELECT id FROM chosen)
    OR (m.status = 'queued' AND (
        SELECT p.id FROM juno_messages p WHERE p.user_id = $1 AND p.id < m.id ORDER BY p.id DESC LIMIT 1
    ) IN (SELECT id FROM chosen WHERE role = 'user')))
RETURNING m.id;

-- name: stop-answers
-- $1 = 0 covers everyone, for the answers a restart interrupted.
UPDATE juno_messages
SET status = 'stopped', approval = NULL, updated_at = now(),
    steps = (SELECT COALESCE(jsonb_agg(CASE WHEN s->>'status' = 'running' THEN jsonb_set(s, '{status}', '"failed"') ELSE s END ORDER BY n), '[]'::jsonb)
             FROM jsonb_array_elements(steps) WITH ORDINALITY AS e(s, n))
WHERE status = ANY($2::text[]) AND ($1 = 0 OR user_id = $1)
RETURNING uuid;

-- name: get-files
SELECT media.id, media.created_at, media.updated_at, media.uuid, media.store, media.filename, media.content_type, COALESCE(media.content_id, '') AS content_id, media.model_id, media.model_type, media.disposition, COALESCE(media.size, 0) AS size, media.meta, media.private, media.uploaded_by, m.uuid AS message_uuid
FROM media
JOIN juno_messages m ON m.id = media.model_id
WHERE media.model_type = 'juno' AND m.user_id = $1 AND ($2::bigint[] IS NULL OR m.id = ANY($2::bigint[]))
ORDER BY media.id;

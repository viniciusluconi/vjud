-- name: search-conversations-page
WITH matched_conversations AS (
    SELECT id
    FROM conversations
    WHERE reference_number = $1

    UNION ALL

    SELECT conversations.id
    FROM users
    JOIN conversations ON conversations.contact_id = users.id
    WHERE users.email ILIKE $10 ESCAPE '\'
)
SELECT conversations.id
FROM conversations
JOIN users ON conversations.contact_id = users.id
LEFT JOIN inboxes ON conversations.inbox_id = inboxes.id
LEFT JOIN conversation_statuses ON conversations.status_id = conversation_statuses.id
WHERE conversations.id IN (SELECT id FROM matched_conversations)
  AND $3
  AND (
       $4
    OR ($5 AND conversations.assigned_user_id = $2)
    OR ($6 AND conversations.assigned_team_id = ANY($9::int[]))
    OR ($7 AND conversations.assigned_team_id = ANY($9::int[]) AND conversations.assigned_user_id IS NULL)
    OR ($8 AND conversations.assigned_user_id IS NULL AND conversations.assigned_team_id IS NULL)
  )

-- name: search-conversations
WITH page AS MATERIALIZED (
    %s
)
SELECT
    conversations.id,
    conversations.reference_number = $1 AS reference_match,
    conversations.created_at,
    conversations.uuid,
    conversations.reference_number,
    conversations.subject,
    conversations.last_message,
    conversations.last_message_at,
    conversations.assigned_user_id,
    conversations.assigned_team_id,
    assignee.first_name AS "assignee.first_name",
    assignee.last_name AS "assignee.last_name",
    assignee.avatar_url AS "assignee.avatar_url",
    teams.name AS team_name,
    conversation_statuses.name AS status,
    conversation_priorities.name AS priority,
    inboxes.name AS inbox_name,
    inboxes.channel AS inbox_channel,
    users.first_name AS "contact.first_name",
    users.last_name AS "contact.last_name",
    users.email AS "contact.email",
    users.avatar_url AS "contact.avatar_url",
    COALESCE(
        (SELECT ARRAY_AGG(tags.name ORDER BY tags.name) FROM conversation_tags JOIN tags ON tags.id = conversation_tags.tag_id WHERE conversation_tags.conversation_id = conversations.id),
        '{}'
    ) AS tags
FROM page
JOIN conversations ON conversations.id = page.id
JOIN users ON conversations.contact_id = users.id
LEFT JOIN users assignee ON conversations.assigned_user_id = assignee.id
LEFT JOIN teams ON conversations.assigned_team_id = teams.id
LEFT JOIN inboxes ON conversations.inbox_id = inboxes.id
LEFT JOIN conversation_statuses ON conversations.status_id = conversation_statuses.id
LEFT JOIN conversation_priorities ON conversations.priority_id = conversation_priorities.id
ORDER BY %s

-- name: search-messages
SELECT
    conversation_messages.id,
    conversation_messages.uuid,
    conversation_messages.created_at,
    conversation_messages.type,
    conversation_messages.private,
    LEFT(conversation_messages.text_content, 200) AS text_content,
    CASE WHEN POSITION(LOWER($1) IN LOWER(conversation_messages.text_content)) > 81 THEN '…' ELSE '' END
        || SUBSTRING(
            conversation_messages.text_content
            FROM GREATEST(POSITION(LOWER($1) IN LOWER(conversation_messages.text_content)) - 80, 1)
            FOR 300
        ) AS snippet,
    sender.first_name AS "sender.first_name",
    sender.last_name AS "sender.last_name",
    conversations.created_at AS conversation_created_at,
    conversations.uuid AS conversation_uuid,
    conversations.reference_number AS conversation_reference_number,
    conversations.subject AS conversation_subject,
    conversations.assigned_user_id,
    conversations.assigned_team_id,
    assignee.first_name AS "assignee.first_name",
    assignee.last_name AS "assignee.last_name",
    assignee.avatar_url AS "assignee.avatar_url",
    teams.name AS team_name,
    conversation_statuses.name AS conversation_status,
    conversation_priorities.name AS priority,
    inboxes.name AS inbox_name,
    inboxes.channel AS inbox_channel,
    users.first_name AS "contact.first_name",
    users.last_name AS "contact.last_name",
    users.email AS "contact.email",
    users.avatar_url AS "contact.avatar_url"
FROM conversation_messages
JOIN conversations ON conversation_messages.conversation_id = conversations.id
JOIN users ON conversations.contact_id = users.id
LEFT JOIN users sender ON conversation_messages.sender_id = sender.id
LEFT JOIN users assignee ON conversations.assigned_user_id = assignee.id
LEFT JOIN teams ON conversations.assigned_team_id = teams.id
LEFT JOIN inboxes ON conversations.inbox_id = inboxes.id
LEFT JOIN conversation_statuses ON conversations.status_id = conversation_statuses.id
LEFT JOIN conversation_priorities ON conversations.priority_id = conversation_priorities.id
WHERE conversation_messages.type != 'activity'
  AND conversation_messages.text_content ILIKE $10 ESCAPE '\'
  AND $3
  AND (
       $4
    OR ($5 AND conversations.assigned_user_id = $2)
    OR ($6 AND conversations.assigned_team_id = ANY($9::int[]))
    OR ($7 AND conversations.assigned_team_id = ANY($9::int[]) AND conversations.assigned_user_id IS NULL)
    OR ($8 AND conversations.assigned_user_id IS NULL AND conversations.assigned_team_id IS NULL)
  )

-- name: search-contacts
SELECT
    id,
    created_at,
    first_name,
    COALESCE(last_name, '') AS last_name,
    email,
    phone_number,
    phone_number_country_code,
    external_user_id
FROM users
WHERE type = 'contact'
AND deleted_at IS NULL
AND (email ILIKE $1 ESCAPE '\' OR phone_number ILIKE $1 ESCAPE '\'
     OR (first_name || ' ' || COALESCE(last_name, '')) ILIKE $1 ESCAPE '\')
LIMIT $2;

-- name: whatsapp-contacts
-- Contacts reachable on WhatsApp, by name; the ones named by a number or symbol come last. $1 is the name pattern, '' for everyone.
-- $2 and $3 are the term's digits, the second with the ninth digit of a Brazilian mobile added or removed.
SELECT
    users.id,
    users.first_name,
    COALESCE(users.last_name, '') AS last_name,
    users.avatar_url,
    COALESCE(wa.identifier, users.phone_number) AS phone_number,
    CASE WHEN wa.identifier IS NULL THEN COALESCE(users.phone_number_country_code, '') ELSE '' END AS phone_number_country_code
FROM users
LEFT JOIN LATERAL (
    SELECT identifier FROM contact_channel_identities
    WHERE contact_id = users.id AND channel = 'whatsapp' ORDER BY id LIMIT 1
) wa ON TRUE
WHERE users.type = 'contact'
  AND users.deleted_at IS NULL
  AND COALESCE(wa.identifier, users.phone_number, '') != ''
  AND (
       $1 = ''
    OR translate(lower(users.first_name || ' ' || COALESCE(users.last_name, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
       LIKE translate(lower($1), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') ESCAPE '\'
    OR ($2 != '' AND regexp_replace(COALESCE(wa.identifier, users.phone_number), '\D', '', 'g') LIKE '%' || $2 || '%')
    OR ($3 != '' AND regexp_replace(COALESCE(wa.identifier, users.phone_number), '\D', '', 'g') LIKE '%' || $3 || '%')
  )
ORDER BY (users.first_name !~ '^[[:alpha:]]'), lower(users.first_name || ' ' || COALESCE(users.last_name, '')), users.id
LIMIT $4 OFFSET $5;

-- name: forward-targets
-- Conversations an agent can read, newest first, matched by contact name or number. $11 holds the term's digits, for numbers typed with spaces or dashes.
SELECT
    conversations.uuid,
    conversations.last_message,
    conversations.last_message_at,
    (SELECT MAX(c2.last_inbound_at) FROM conversations c2 WHERE c2.contact_id = conversations.contact_id AND c2.inbox_id = conversations.inbox_id) AS contact_last_inbound_at,
    inboxes.channel AS inbox_channel,
    users.id AS "contact.id",
    users.first_name AS "contact.first_name",
    COALESCE(users.last_name, '') AS "contact.last_name",
    users.avatar_url AS "contact.avatar_url",
    users.phone_number AS "contact.phone_number"
FROM conversations
JOIN users ON conversations.contact_id = users.id
JOIN inboxes ON conversations.inbox_id = inboxes.id
WHERE inboxes.enabled
  AND inboxes.channel = 'whatsapp'
  AND users.deleted_at IS NULL
  AND (
       $1 = ''
    OR (users.first_name || ' ' || COALESCE(users.last_name, '')) ILIKE $10 ESCAPE '\'
    OR ($11 != '' AND (
           regexp_replace(COALESCE(users.phone_number, ''), '\D', '', 'g') LIKE '%' || $11 || '%'
        OR EXISTS (
            SELECT 1 FROM contact_channel_identities cci
            WHERE cci.contact_id = users.id AND cci.identifier LIKE '%' || $11 || '%'
        )
    ))
  )
  AND $3
  AND (
       $4
    OR ($5 AND conversations.assigned_user_id = $2)
    OR ($6 AND conversations.assigned_team_id = ANY($9::int[]))
    OR ($7 AND conversations.assigned_team_id = ANY($9::int[]) AND conversations.assigned_user_id IS NULL)
    OR ($8 AND conversations.assigned_user_id IS NULL AND conversations.assigned_team_id IS NULL)
  )
ORDER BY conversations.last_message_at DESC NULLS LAST, conversations.id DESC
LIMIT $12;

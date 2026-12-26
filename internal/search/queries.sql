-- name: search-conversations-page
-- By reference, or by the contact's e-mail, name (accents or not) or number: $11 and $12 are the term's digits, the second
-- with the ninth digit of a Brazilian mobile added or removed.
WITH matched_conversations AS (
    SELECT id
    FROM conversations
    WHERE reference_number = $1

    UNION ALL

    SELECT conversations.id
    FROM users
    JOIN conversations ON conversations.contact_id = users.id
    WHERE users.email ILIKE $10 ESCAPE '\'

    UNION ALL

    SELECT conversations.id
    FROM users
    JOIN conversations ON conversations.contact_id = users.id
    WHERE translate(lower(users.first_name || ' ' || COALESCE(users.last_name, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
          LIKE translate(lower($10), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') ESCAPE '\'
       OR ($11 != '' AND (
              regexp_replace(COALESCE(users.phone_number, ''), '\D', '', 'g') LIKE '%' || $11 || '%'
           OR EXISTS (SELECT 1 FROM contact_channel_identities cci WHERE cci.contact_id = users.id AND cci.identifier LIKE '%' || $11 || '%')))
       OR ($12 != '' AND (
              regexp_replace(COALESCE(users.phone_number, ''), '\D', '', 'g') LIKE '%' || $12 || '%'
           OR EXISTS (SELECT 1 FROM contact_channel_identities cci WHERE cci.contact_id = users.id AND cci.identifier LIKE '%' || $12 || '%')))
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
-- Case and accents do not count, as in the search by name.
SELECT
    conversation_messages.id,
    conversation_messages.uuid,
    conversation_messages.created_at,
    conversation_messages.type,
    conversation_messages.private,
    conversation_messages.status,
    COALESCE(conversation_messages.meta->>'provider_status', '') AS provider_status,
    LEFT(conversation_messages.text_content, 200) AS text_content,
    CASE WHEN match.position > 81 THEN '…' ELSE '' END
        || SUBSTRING(conversation_messages.text_content FROM GREATEST(match.position - 80, 1) FOR 300) AS snippet,
    sender.first_name AS "sender.first_name",
    sender.last_name AS "sender.last_name",
    conversations.created_at AS conversation_created_at,
    conversations.uuid AS conversation_uuid,
    conversations.reference_number AS conversation_reference_number,
    conversations.subject AS conversation_subject,
    conversations.contact_last_seen_at,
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
CROSS JOIN LATERAL (
    SELECT POSITION(translate(lower($1), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') IN translate(lower(conversation_messages.text_content), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')) AS position
) match
WHERE conversation_messages.type != 'activity'
  AND translate(lower(conversation_messages.text_content), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
      LIKE translate(lower($10), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') ESCAPE '\'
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
AND (email ILIKE $1 ESCAPE '\'
     OR translate(lower(first_name || ' ' || COALESCE(last_name, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
        LIKE translate(lower($1), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') ESCAPE '\'
     OR ($3 != '' AND regexp_replace(COALESCE(phone_number, ''), '\D', '', 'g') LIKE '%' || $3 || '%')
     OR ($4 != '' AND regexp_replace(COALESCE(phone_number, ''), '\D', '', 'g') LIKE '%' || $4 || '%'))
ORDER BY lower(first_name || ' ' || COALESCE(last_name, '')), id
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
    WHERE contact_id = users.id AND channel = 'whatsapp' AND identifier NOT LIKE '%.%' ORDER BY id LIMIT 1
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

-- name: find-conversations
-- Conversations an agent can read, by any of: reference, contact name, number, e-mail or subject ($1, digits in $10 and $11),
-- assignee, team, tag and who spoke last.
SELECT
    conversations.id,
    conversations.uuid,
    conversations.reference_number,
    conversations.created_at,
    conversations.last_message_at,
    conversations.waiting_since,
    COALESCE(conversations.subject, '') AS subject,
    COALESCE(conversations.last_interaction_sender::TEXT, '') AS last_sender,
    (SELECT MAX(c2.last_inbound_at) FROM conversations c2 WHERE c2.contact_id = conversations.contact_id AND c2.inbox_id = conversations.inbox_id) AS contact_last_inbound_at,
    COALESCE(priorities.name, '') AS priority,
    inboxes.name AS inbox_name,
    inboxes.channel AS inbox_channel,
    contact.id AS contact_id,
    TRIM(contact.first_name || ' ' || COALESCE(contact.last_name, '')) AS contact_name,
    COALESCE(contact.email, '') AS contact_email,
    COALESCE((SELECT identifier FROM contact_channel_identities WHERE contact_id = contact.id AND channel = 'whatsapp' AND identifier NOT LIKE '%.%' ORDER BY id LIMIT 1), contact.phone_number, '') AS contact_phone,
    contact.avatar_url AS contact_avatar_url,
    TRIM(COALESCE(assignee.first_name, '') || ' ' || COALESCE(assignee.last_name, '')) AS assignee_name,
    COALESCE(teams.name, '') AS team_name,
    COALESCE((SELECT ARRAY_AGG(tags.name ORDER BY tags.name) FROM conversation_tags JOIN tags ON tags.id = conversation_tags.tag_id WHERE conversation_tags.conversation_id = conversations.id), '{}') AS tags,
    COUNT(*) OVER () AS total
FROM conversations
JOIN users contact ON contact.id = conversations.contact_id
JOIN inboxes ON inboxes.id = conversations.inbox_id
LEFT JOIN users assignee ON assignee.id = conversations.assigned_user_id
LEFT JOIN teams ON teams.id = conversations.assigned_team_id
LEFT JOIN conversation_priorities priorities ON priorities.id = conversations.priority_id
WHERE contact.deleted_at IS NULL
  AND $3
  AND (
       $4
    OR ($5 AND conversations.assigned_user_id = $2)
    OR ($6 AND conversations.assigned_team_id = ANY($9::int[]))
    OR ($7 AND conversations.assigned_team_id = ANY($9::int[]) AND conversations.assigned_user_id IS NULL)
    OR ($8 AND conversations.assigned_user_id IS NULL AND conversations.assigned_team_id IS NULL)
  )
  AND (
       $1 = ''
    OR conversations.reference_number = LTRIM($1, '#')
    OR contact.email ILIKE $12 ESCAPE '\'
    OR translate(lower(contact.first_name || ' ' || COALESCE(contact.last_name, '') || ' ' || COALESCE(conversations.subject, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
       LIKE translate(lower($12), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') ESCAPE '\'
    OR ($10 != '' AND (
           regexp_replace(COALESCE(contact.phone_number, ''), '\D', '', 'g') LIKE '%' || $10 || '%'
        OR EXISTS (SELECT 1 FROM contact_channel_identities cci WHERE cci.contact_id = contact.id AND cci.identifier LIKE '%' || $10 || '%')))
    OR ($11 != '' AND (
           regexp_replace(COALESCE(contact.phone_number, ''), '\D', '', 'g') LIKE '%' || $11 || '%'
        OR EXISTS (SELECT 1 FROM contact_channel_identities cci WHERE cci.contact_id = contact.id AND cci.identifier LIKE '%' || $11 || '%')))
  )
  AND ($13 = '' OR ($13 = 'me' AND conversations.assigned_user_id = $2) OR ($13 = 'nobody' AND conversations.assigned_user_id IS NULL)
       OR conversations.assigned_user_id::TEXT = $13)
  AND ($14 = '' OR lower(teams.name) = lower($14))
  AND ($15 = '' OR EXISTS (SELECT 1 FROM conversation_tags JOIN tags ON tags.id = conversation_tags.tag_id WHERE conversation_tags.conversation_id = conversations.id AND lower(tags.name) = lower($15)))
  AND ($16 = 0 OR conversations.contact_id = $16)
  AND (NOT $17 OR conversations.waiting_since IS NOT NULL)
ORDER BY
    CASE WHEN $18 = 'oldest' THEN COALESCE(conversations.last_message_at, conversations.created_at) END ASC,
    CASE WHEN $18 = 'waiting' THEN conversations.waiting_since END ASC NULLS LAST,
    COALESCE(conversations.last_message_at, conversations.created_at) DESC,
    conversations.id DESC
LIMIT $19 OFFSET $20;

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

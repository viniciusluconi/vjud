export const WS_EVENT = {
    NEW_MESSAGE: 'new_message',
    NEW_CONVERSATION: 'new_conversation',
    MESSAGE_UPDATE: 'message_update',
    CONVERSATION_UPDATE: 'conversation_update',
    CONTACT_UPDATE: 'contact_update',
    CONVERSATION_SUBSCRIBE: 'conversation_subscribe',
    LIST_SUBSCRIBE_REPLACE: 'list_subscribe_replace',
    TYPING: 'typing',
    NEW_NOTIFICATION: 'new_notification',
    CONVERSATION_READ: 'conversation_read',
    AGENT_AVAILABILITY_UPDATE: 'agent_availability_update',
    CONVERSATION_PIN: 'conversation_pin',
    CONVERSATION_MARKS: 'conversation_marks',
    CONVERSATION_DELETED: 'conversation_deleted',
    AI_THREAD_MESSAGE: 'ai_thread_message',
    AI_THREAD_MESSAGE_UPDATE: 'ai_thread_message_update',
    JUNO_MESSAGE: 'juno_message',
    JUNO_TEXT: 'juno_text',
    JUNO_DELETED: 'juno_deleted',
    VIAJUD_CASES: 'viajud_processos',
    VIAJUD_LISTS: 'viajud_listas',
    VIAJUD_NEW_NOTICES: 'viajud_novas',
}

// Message types that should not be queued because they become stale quickly
export const WS_EPHEMERAL_TYPES = [
    WS_EVENT.TYPING,
]
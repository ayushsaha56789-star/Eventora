-- Backend phase B6 (product Phase 6): the AI assistant. A customer's conversations with it, the
-- messages in them (with the structured answer of a quick tool), and how many model answers each
-- customer has had today.
--
-- The rules live in Java (ai/AiService, ai/AiTools); the constraints below hold even if
-- application code is bypassed. Nothing here is shared: a conversation is its owner's alone.

-- ---------------------------------------------------------------------------
-- Conversations
-- ---------------------------------------------------------------------------
-- event_id is the event the conversation is about, if any. Deleting the event keeps the
-- conversation (the customer may still want to read it) without the link.
CREATE TABLE ai_conversations (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    event_id        BIGINT        REFERENCES events (id) ON DELETE SET NULL,
    -- From the first question, at most 80 characters.
    title           VARCHAR(80)   NOT NULL,
    message_count   INT           NOT NULL DEFAULT 0,
    last_message_at TIMESTAMPTZ   NOT NULL,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ck_ai_conversations_title CHECK (length(btrim(title)) > 0),
    -- AiService.MAX_MESSAGES
    CONSTRAINT ck_ai_conversations_count CHECK (message_count BETWEEN 0 AND 100)
);

-- The history list: a customer's newest conversations first.
CREATE INDEX ix_ai_conversations_user ON ai_conversations (user_id, last_message_at DESC, id DESC);
-- Deleting an event clears its conversations' link.
CREATE INDEX ix_ai_conversations_event ON ai_conversations (event_id) WHERE event_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Messages
-- ---------------------------------------------------------------------------
-- A USER message is the customer's question, or a quick tool's name in their language. An
-- ASSISTANT message is the answer: written by the model (AI) or by Eventora's own rules
-- (FALLBACK). A quick tool's answer also has its structured result, as JSON text; amounts and
-- vendors in it come from the database, never from the model.
--
-- applied_at is set once a checklist answer has been added to the event's checklist, so it can
-- be added only once.
CREATE TABLE ai_messages (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    conversation_id BIGINT        NOT NULL REFERENCES ai_conversations (id) ON DELETE CASCADE,
    role            VARCHAR(10)   NOT NULL,
    content         TEXT          NOT NULL,
    action          VARCHAR(20),
    result_json     TEXT,
    source          VARCHAR(10),
    applied_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ck_ai_messages_role CHECK (role IN ('USER', 'ASSISTANT')),
    CONSTRAINT ck_ai_messages_content CHECK (length(content) <= 4000),
    CONSTRAINT ck_ai_messages_action CHECK (action IS NULL OR action IN
        ('PLAN_EVENT', 'CREATE_BUDGET', 'FIND_VENDORS', 'SUGGEST_THEMES', 'CREATE_CHECKLIST', 'EXPLAIN_BUDGET')),
    -- Only answers have a source; only answers to a quick tool have a result.
    CONSTRAINT ck_ai_messages_source CHECK ((role = 'USER' AND source IS NULL)
        OR (role = 'ASSISTANT' AND source IN ('AI', 'FALLBACK'))),
    CONSTRAINT ck_ai_messages_result CHECK (result_json IS NULL OR (role = 'ASSISTANT' AND action IS NOT NULL)),
    CONSTRAINT ck_ai_messages_applied CHECK (applied_at IS NULL
        OR (role = 'ASSISTANT' AND action = 'CREATE_CHECKLIST' AND result_json IS NOT NULL))
);

CREATE INDEX ix_ai_messages_conversation ON ai_messages (conversation_id, id);

-- ---------------------------------------------------------------------------
-- Daily count
-- ---------------------------------------------------------------------------
-- Model answers per customer per day (India time). A slot is taken before the model is asked and
-- given back if no answer came, so only answers count. The limit is eventora.ai.daily-limit.
CREATE TABLE ai_usage (
    user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day     DATE   NOT NULL,
    used    INT    NOT NULL,
    PRIMARY KEY (user_id, day),
    CONSTRAINT ck_ai_usage_used CHECK (used >= 0)
);

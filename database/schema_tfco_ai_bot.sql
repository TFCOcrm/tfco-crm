-- ============================================================================
-- TFCO AI BOT — Additive Relational Schema (Knowledge, Commands, Feedback, Logs)
-- Tanveer Faisal & Co., Chartered Accountants (Pakistan)
-- ============================================================================

CREATE TABLE IF NOT EXISTS ai_knowledge_articles (
    article_id          TEXT PRIMARY KEY,
    version             TEXT NOT NULL DEFAULT '1.0',
    title               TEXT NOT NULL,
    category            TEXT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'Draft', -- Draft | Pending Review | Approved | Superseded | Archived
    source_type         TEXT NOT NULL DEFAULT 'Approved Internal Guidance', -- Verified Official Requirement | Approved Internal Guidance | Secondary Technical Commentary | Pending Verification
    overview            TEXT,
    eligibility         TEXT,
    authority           TEXT,
    jurisdiction_note   TEXT,
    required_docs_json  TEXT,
    steps_json          TEXT,
    official_refs_json  TEXT,
    estimated_timeline  TEXT,
    tfco_checklist_json TEXT,
    related_tpls_json   TEXT,
    keywords_json       TEXT,
    trigger_phrases_json TEXT,
    effective_date      TEXT,
    last_verified_date  TEXT,
    review_date         TEXT,
    preparer_id         TEXT,
    reviewer_id         TEXT,
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_commands (
    command_id      TEXT PRIMARY KEY,
    trigger_phrase  TEXT NOT NULL,
    action_type     TEXT NOT NULL, -- OPEN_ARTICLE | OPEN_MODULE | SEARCH_CRM
    target_id       TEXT NOT NULL,
    description     TEXT,
    active          INTEGER NOT NULL DEFAULT 1,
    created_by      TEXT,
    created_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_feedback (
    feedback_id     TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL,
    user_name       TEXT,
    query_text      TEXT,
    article_id      TEXT,
    feedback_type   TEXT NOT NULL, -- Helpful Answer | Incorrect Answer | Missing Information | Suggest Correction
    comment         TEXT,
    status          TEXT NOT NULL DEFAULT 'Open',
    created_at      TEXT NOT NULL
);

-- DOWN MIGRATION:
-- DROP TABLE IF EXISTS ai_feedback;
-- DROP TABLE IF EXISTS ai_commands;
-- DROP TABLE IF EXISTS ai_knowledge_articles;

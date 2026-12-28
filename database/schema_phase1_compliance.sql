-- ============================================================================
-- TFCO Core AI Compliance Agent — Phase 1 Additive Relational Schema Migration
-- Tanveer Faisal & Co., Chartered Accountants (Pakistan)
-- Reversible: UP creates Phase 1 tables; DOWN drops only Phase 1 tables.
-- Existing CRM tables (clients, users, engagements, tasks, invoices, etc.)
-- are NOT altered or dropped.
-- ============================================================================

-- ==================== UP MIGRATION ====================

CREATE TABLE IF NOT EXISTS regulatory_sources (
    source_id           TEXT PRIMARY KEY,
    coverage            TEXT NOT NULL,
    official_url        TEXT,
    authority_tier      TEXT,
    verification_note   TEXT,
    jurisdiction        TEXT NOT NULL DEFAULT 'Pakistan',
    last_checked_at     TEXT,
    last_content_hash   TEXT,
    status              TEXT NOT NULL DEFAULT 'Active',
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS regulations (
    id                          TEXT PRIMARY KEY,
    regulation_id               TEXT NOT NULL,
    version                     TEXT NOT NULL DEFAULT '0.2',
    name                        TEXT NOT NULL,
    issuing_authority           TEXT,
    law_or_standard             TEXT,
    section_or_paragraph        TEXT,
    category                    TEXT,
    jurisdiction                TEXT NOT NULL DEFAULT 'Pakistan',
    publication_date            TEXT,
    effective_date              TEXT,
    expiry_or_supersession_date TEXT,
    official_source_url         TEXT,
    document_reference          TEXT,
    stored_source_copy          TEXT,
    source_id                   TEXT REFERENCES regulatory_sources(source_id),
    superseded_by               TEXT,
    approval_status             TEXT NOT NULL DEFAULT 'Pending technical review',
    last_verified_date          TEXT,
    created_at                  TEXT NOT NULL,
    updated_at                  TEXT NOT NULL,
    UNIQUE(regulation_id, version)
);

CREATE TABLE IF NOT EXISTS applicability_rules (
    id                  TEXT PRIMARY KEY,
    rule_id             TEXT NOT NULL,
    version             TEXT NOT NULL DEFAULT '0.2',
    regulation_id       TEXT NOT NULL,
    title               TEXT NOT NULL,
    layer               TEXT,
    legal_structures    TEXT NOT NULL, -- pipe-delimited or 'Any'
    industries          TEXT NOT NULL, -- pipe-delimited or 'Any'
    engagement_types    TEXT NOT NULL, -- pipe-delimited or 'Any'
    activation_note     TEXT,
    output_module       TEXT,
    source_id           TEXT REFERENCES regulatory_sources(source_id),
    priority            TEXT,
    scope_level         TEXT NOT NULL DEFAULT 'Client', -- Client | Firm | Guidance
    needs_judgement     TEXT NOT NULL DEFAULT 'No',     -- Yes | No
    effective_from      TEXT,
    effective_to        TEXT,
    preparer_id         TEXT,
    reviewer_id         TEXT,
    review_date         TEXT,
    evidence_ref        TEXT,
    review_note         TEXT,
    approval_status     TEXT NOT NULL DEFAULT 'Pending technical review',
    superseded_by       TEXT,
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL,
    UNIQUE(rule_id, version)
);

CREATE TABLE IF NOT EXISTS rule_conditions (
    id                  TEXT PRIMARY KEY,
    rule_id             TEXT NOT NULL,
    rule_version        TEXT NOT NULL DEFAULT '0.2',
    condition_group     INTEGER NOT NULL DEFAULT 1,
    field_key           TEXT NOT NULL,
    operator            TEXT NOT NULL, -- EQ | IN | ANY_OF | GT | ON_OR_AFTER | BEFORE
    expected_value      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS compliance_lists (
    list_name           TEXT NOT NULL,
    item_value          TEXT NOT NULL,
    sort_order          INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (list_name, item_value)
);

CREATE TABLE IF NOT EXISTS profile_field_definitions (
    field_key           TEXT PRIMARY KEY,
    field_label         TEXT NOT NULL,
    allowed_input       TEXT,
    importance          TEXT,
    rules_usage         TEXT,
    data_type           TEXT,
    list_name           TEXT,
    mapped_crm_field    TEXT
);

CREATE TABLE IF NOT EXISTS framework_routing (
    id                  TEXT PRIMARY KEY,
    tr5_category        TEXT NOT NULL,
    framework_to_apply  TEXT NOT NULL,
    engine_handling     TEXT,
    applies_from        TEXT
);

CREATE TABLE IF NOT EXISTS client_compliance_profiles (
    client_id           TEXT NOT NULL,
    field_key           TEXT NOT NULL,
    field_value         TEXT,
    source              TEXT,
    entered_by          TEXT,
    entered_at          TEXT,
    verified            INTEGER NOT NULL DEFAULT 0,
    verified_by         TEXT,
    verified_at         TEXT,
    PRIMARY KEY (client_id, field_key)
);

CREATE TABLE IF NOT EXISTS applicability_evaluations (
    evaluation_id       TEXT PRIMARY KEY,
    client_id           TEXT NOT NULL,
    period_start        TEXT NOT NULL,
    evaluated_at        TEXT NOT NULL,
    evaluated_by        TEXT NOT NULL,
    include_candidates  INTEGER NOT NULL DEFAULT 0,
    results_json        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS regulatory_change_proposals (
    proposal_id         TEXT PRIMARY KEY,
    source_id           TEXT REFERENCES regulatory_sources(source_id),
    title               TEXT NOT NULL,
    summary             TEXT,
    evidence_url        TEXT,
    affected_rules_json TEXT,
    affected_clients_json TEXT,
    status              TEXT NOT NULL DEFAULT 'Pending review',
    preparer_id         TEXT,
    reviewer_id         TEXT,
    reviewed_at         TEXT,
    created_at          TEXT NOT NULL
);

-- ==================== DOWN MIGRATION (ROLLBACK) ====================
-- Uncomment to roll back Phase 1 tables without touching existing CRM data:
-- DROP TABLE IF EXISTS regulatory_change_proposals;
-- DROP TABLE IF EXISTS applicability_evaluations;
-- DROP TABLE IF EXISTS client_compliance_profiles;
-- DROP TABLE IF EXISTS framework_routing;
-- DROP TABLE IF EXISTS profile_field_definitions;
-- DROP TABLE IF EXISTS compliance_lists;
-- DROP TABLE IF EXISTS rule_conditions;
-- DROP TABLE IF EXISTS applicability_rules;
-- DROP TABLE IF EXISTS regulations;
-- DROP TABLE IF EXISTS regulatory_sources;

-- ============================================================================
-- TFCO Corporate Compliance Module — Phase 3 Additive Relational Schema
-- Tanveer Faisal & Co., Chartered Accountants (Pakistan)
-- Reversible: UP creates Phase 3 tables; DOWN drops only Phase 3 tables.
-- ============================================================================

CREATE TABLE IF NOT EXISTS corporate_sources (
    source_id           TEXT PRIMARY KEY,
    authority           TEXT NOT NULL DEFAULT 'SECP',
    law_name            TEXT NOT NULL,
    binding_type        TEXT NOT NULL, -- Binding | Guidance | Draft
    official_url        TEXT,
    consolidated_note   TEXT,
    dated_copy_ref      TEXT,
    last_checked_at     TEXT,
    last_content_hash   TEXT,
    status              TEXT NOT NULL DEFAULT 'Active',
    created_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS client_corporate_profiles (
    client_id               TEXT PRIMARY KEY,
    legal_name              TEXT,
    incorporation_no        TEXT,
    incorporation_date      TEXT,
    legal_structure         TEXT,
    registered_office       TEXT,
    size_class              TEXT DEFAULT 'Company Size Classification Pending Verification',
    listed_status           TEXT DEFAULT 'Unknown',
    public_interest_status  TEXT DEFAULT 'Unknown',
    year_end                TEXT,
    has_share_capital       TEXT DEFAULT 'Unknown',
    authorized_capital_pkr  REAL,
    paid_up_capital_pkr     REAL,
    turnover_pkr            REAL,
    total_assets_pkr        REAL,
    employee_count          INTEGER,
    directors_json          TEXT,
    chief_executive         TEXT,
    company_secretary       TEXT,
    llp_partners_json       TEXT,
    auditor                 TEXT,
    beneficial_owners_json  TEXT,
    secp_licences_json      TEXT,
    charges_mortgages_json  TEXT,
    last_agm_date           TEXT,
    last_annual_return_date TEXT,
    no_change_flag          TEXT DEFAULT 'Unknown',
    in_tfco_scope           INTEGER NOT NULL DEFAULT 0,
    entered_by              TEXT,
    entered_at              TEXT,
    verified                INTEGER NOT NULL DEFAULT 0,
    verified_by             TEXT,
    verified_at             TEXT
);

CREATE TABLE IF NOT EXISTS corporate_obligations (
    id                      TEXT PRIMARY KEY,
    obligation_id           TEXT NOT NULL,
    version                 TEXT NOT NULL DEFAULT '0.1',
    category                TEXT NOT NULL, -- Annual | Event | Governance | Foreign-Exit
    action_type             TEXT NOT NULL, -- Internal Action | SECP Filing
    title                   TEXT NOT NULL,
    legal_structures        TEXT NOT NULL,
    size_classes            TEXT NOT NULL,
    legal_provision         TEXT,
    authority               TEXT NOT NULL DEFAULT 'SECP',
    trigger_event           TEXT,
    form_name               TEXT,
    form_version            TEXT,
    form_effective_from     TEXT,
    frequency               TEXT,
    deadline_formula        TEXT,
    starting_position       TEXT,
    exemptions_note         TEXT,
    required_documents      TEXT,
    penalty_provision       TEXT,
    effective_from          TEXT,
    effective_to            TEXT,
    source_id               TEXT REFERENCES corporate_sources(source_id),
    source_binding_type     TEXT NOT NULL DEFAULT 'Binding',
    superseded_by           TEXT,
    preparer_id             TEXT,
    reviewer_id             TEXT,
    review_date             TEXT,
    evidence_ref            TEXT,
    approval_status         TEXT NOT NULL DEFAULT 'Pending technical review',
    created_at              TEXT NOT NULL,
    updated_at              TEXT NOT NULL,
    UNIQUE(obligation_id, version)
);

CREATE TABLE IF NOT EXISTS corporate_events (
    event_id            TEXT PRIMARY KEY,
    client_id           TEXT NOT NULL,
    event_type          TEXT NOT NULL,
    event_date          TEXT NOT NULL,
    date_tfco_told      TEXT NOT NULL,
    evidence_ref        TEXT,
    is_suggestion       INTEGER NOT NULL DEFAULT 0,
    late_discovery_flag INTEGER NOT NULL DEFAULT 0,
    confirmed_by        TEXT,
    confirmed_at        TEXT,
    created_by          TEXT,
    created_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS corporate_calendar_items (
    calendar_id             TEXT PRIMARY KEY,
    client_id               TEXT NOT NULL,
    obligation_id           TEXT NOT NULL,
    obligation_version      TEXT NOT NULL,
    period_or_event_id      TEXT NOT NULL,
    form_name               TEXT,
    action_type             TEXT,
    in_tfco_scope           INTEGER NOT NULL DEFAULT 1,
    crm_task_id             TEXT,
    assigned_employee_id    TEXT,
    is_provisional          INTEGER NOT NULL DEFAULT 0,
    statutory_due_date      TEXT,
    extended_due_date       TEXT,
    extension_ref           TEXT,
    internal_target_date    TEXT,
    applicability           TEXT NOT NULL,
    due_status              TEXT,
    work_status             TEXT NOT NULL DEFAULT 'Not Started',
    acknowledgement_ref     TEXT,
    filing_date             TEXT,
    evidence_file_ref       TEXT,
    management_approved_by  TEXT,
    completed_approved_by   TEXT,
    created_at              TEXT NOT NULL,
    updated_at              TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS corporate_notices (
    notice_id               TEXT PRIMARY KEY,
    client_id               TEXT NOT NULL,
    proceeding_type         TEXT NOT NULL, -- Notice | Show-Cause | Order | Appeal
    authority               TEXT NOT NULL DEFAULT 'SECP',
    section_ref             TEXT,
    date_served             TEXT NOT NULL,
    response_deadline       TEXT NOT NULL,
    deadline_confirmed_by   TEXT,
    hearing_dates_json      TEXT,
    owner_id                TEXT,
    outcome                 TEXT,
    status                  TEXT NOT NULL DEFAULT 'Open',
    evidence_ref            TEXT,
    created_at              TEXT NOT NULL
);

-- ==================== DOWN MIGRATION (ROLLBACK) ====================
-- DROP TABLE IF EXISTS corporate_notices;
-- DROP TABLE IF EXISTS corporate_calendar_items;
-- DROP TABLE IF EXISTS corporate_events;
-- DROP TABLE IF EXISTS corporate_obligations;
-- DROP TABLE IF EXISTS client_corporate_profiles;
-- DROP TABLE IF EXISTS corporate_sources;

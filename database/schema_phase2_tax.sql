-- ============================================================================
-- TFCO Tax Compliance Module — Phase 2 Additive Relational Schema Migration
-- Tanveer Faisal & Co., Chartered Accountants (Pakistan)
-- Reversible: UP creates Phase 2 tables; DOWN drops only Phase 2 tables.
-- Existing CRM & Phase 1 tables are NOT altered or dropped.
-- ============================================================================

-- ==================== UP MIGRATION ====================

CREATE TABLE IF NOT EXISTS tax_sources (
    source_id           TEXT PRIMARY KEY,
    authority           TEXT NOT NULL,
    law_name            TEXT NOT NULL,
    jurisdiction        TEXT NOT NULL, -- Federal | ICT | Punjab | Sindh | KP | Balochistan
    source_rank         INTEGER NOT NULL DEFAULT 1, -- 1=Statute/Gazette, 2=Official Guidance/Web, 3=Secondary Commentary
    official_url        TEXT,
    dated_copy_ref      TEXT,
    last_checked_at     TEXT,
    last_content_hash   TEXT,
    status              TEXT NOT NULL DEFAULT 'Active',
    created_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS client_tax_profiles (
    client_id               TEXT PRIMARY KEY,
    ntn                     TEXT,
    ntn_effective_from      TEXT,
    ntn_evidence_ref        TEXT,
    federal_strn            TEXT,
    strn_effective_from     TEXT,
    strn_evidence_ref       TEXT,
    ict_services_reg        TEXT,
    ict_effective_from      TEXT,
    provincial_regs_json    TEXT, -- JSON array: [{authority, regNo, effectiveFrom, effectiveTo, evidenceRef}]
    taxpayer_category       TEXT,
    business_activities     TEXT,
    operating_locations     TEXT,
    tax_year_type           TEXT DEFAULT 'Normal', -- Normal | Special | Transitional
    tax_year_start          TEXT,
    tax_year_end            TEXT,
    special_year_approval   TEXT,
    accounting_year_end     TEXT,
    atl_status              TEXT DEFAULT 'Unknown', -- Active | Inactive | Unknown
    atl_as_at_date          TEXT,
    atl_evidence_ref        TEXT,
    withholding_agent       TEXT DEFAULT 'Unknown', -- Yes | No | Unknown
    wht_section_basis       TEXT,
    exemptions_json         TEXT, -- JSON array of exemptions, reduced rates, final tax regimes
    entered_by              TEXT,
    entered_at              TEXT,
    verified                INTEGER NOT NULL DEFAULT 0,
    verified_by             TEXT,
    verified_at             TEXT
);

CREATE TABLE IF NOT EXISTS tax_obligations (
    id                  TEXT PRIMARY KEY,
    obligation_id       TEXT NOT NULL,
    version             TEXT NOT NULL DEFAULT '0.1',
    tax_type            TEXT NOT NULL,
    duty_type           TEXT NOT NULL, -- Filing | Payment | Statement | Record Keeping
    title               TEXT NOT NULL,
    legal_provision     TEXT,
    authority           TEXT NOT NULL,
    taxpayer_categories TEXT NOT NULL,
    jurisdiction        TEXT NOT NULL,
    conditions_json     TEXT,
    frequency           TEXT NOT NULL,
    tax_period_rule     TEXT,
    due_date_formula    TEXT,
    starting_date_note  TEXT,
    holiday_rule        TEXT,
    effective_from      TEXT,
    effective_to        TEXT,
    filing_method       TEXT,
    required_documents  TEXT,
    penalty_provision   TEXT,
    source_id           TEXT REFERENCES tax_sources(source_id),
    source_rank         INTEGER NOT NULL DEFAULT 1,
    superseded_by       TEXT,
    preparer_id         TEXT,
    reviewer_id         TEXT,
    review_date         TEXT,
    evidence_ref        TEXT,
    approval_status     TEXT NOT NULL DEFAULT 'Pending technical review',
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL,
    UNIQUE(obligation_id, version)
);

CREATE TABLE IF NOT EXISTS tax_extensions (
    extension_id        TEXT PRIMARY KEY,
    reference_no        TEXT NOT NULL,
    authority           TEXT NOT NULL,
    obligation_ids_json TEXT NOT NULL,
    taxpayer_categories TEXT NOT NULL,
    jurisdiction        TEXT NOT NULL,
    tax_periods_json    TEXT NOT NULL,
    client_id           TEXT, -- NULL for general extension; set for single-client extension
    extended_due_date   TEXT NOT NULL,
    evidence_ref        TEXT NOT NULL,
    approved_by         TEXT,
    approved_at         TEXT,
    created_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tax_calendar_items (
    calendar_id             TEXT PRIMARY KEY,
    client_id               TEXT NOT NULL,
    obligation_id           TEXT NOT NULL,
    obligation_version      TEXT NOT NULL,
    tax_period              TEXT NOT NULL,
    return_type             TEXT NOT NULL DEFAULT 'Original', -- Original | Nil | Revised
    parent_calendar_id      TEXT,
    in_tfco_scope           INTEGER NOT NULL DEFAULT 1,
    crm_task_id             TEXT,
    assigned_employee_id    TEXT,
    applicability           TEXT NOT NULL, -- APPLICABLE | CONDITIONAL | UNKNOWN | NOT_APPLICABLE
    statutory_due_date      TEXT,
    extended_due_date       TEXT,
    internal_target_date    TEXT,
    due_status              TEXT,          -- Upcoming | Due Today | Overdue | Filed Late
    work_status             TEXT NOT NULL DEFAULT 'Not Started', -- Not Started | In Progress | Pending Client Information | Pending Review | Filed or Paid | Completed
    calendar_confirmed_by   TEXT,
    calendar_confirmed_at   TEXT,
    receipt_type            TEXT, -- Acknowledgement | CPR
    filing_reference_no     TEXT,
    filed_or_paid_date      TEXT,
    evidence_file_ref       TEXT,
    completed_approved_by   TEXT,
    completed_approved_at   TEXT,
    created_at              TEXT NOT NULL,
    updated_at              TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tax_notices (
    notice_id               TEXT PRIMARY KEY,
    client_id               TEXT NOT NULL,
    notice_type             TEXT NOT NULL, -- Notice | Assessment Order | Audit | Recovery | Rectification | Appeal
    authority               TEXT NOT NULL,
    section_ref             TEXT,
    tax_year                TEXT,
    amount_pkr              REAL DEFAULT 0,
    date_served             TEXT NOT NULL,
    response_deadline       TEXT NOT NULL,
    deadline_confirmed_by   TEXT,
    deadline_confirmed_at   TEXT,
    hearing_dates_json      TEXT,
    owner_id                TEXT,
    outcome                 TEXT,
    status                  TEXT NOT NULL DEFAULT 'Open',
    evidence_ref            TEXT,
    created_at              TEXT NOT NULL,
    updated_at              TEXT NOT NULL
);

-- ==================== DOWN MIGRATION (ROLLBACK) ====================
-- DROP TABLE IF EXISTS tax_notices;
-- DROP TABLE IF EXISTS tax_calendar_items;
-- DROP TABLE IF EXISTS tax_extensions;
-- DROP TABLE IF EXISTS tax_obligations;
-- DROP TABLE IF EXISTS client_tax_profiles;
-- DROP TABLE IF EXISTS tax_sources;

-- ============================================================================
-- TANVEER FAISAL & CO., CHARTERED ACCOUNTANTS (PAKISTAN)
-- Integrated Practice Management, Client Compliance, Billing & Receipt System
-- Relational Database Schema (SQLite 3 / PostgreSQL Compatible)
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id              TEXT PRIMARY KEY,
    username        TEXT NOT NULL UNIQUE,
    full_name       TEXT NOT NULL,
    email           TEXT NOT NULL DEFAULT '',
    role            TEXT NOT NULL CHECK (role IN (
                        'Administrator','Partner','Manager',
                        'Senior Associate','Associate','Accounts Officer'
                    )),
    password_salt   TEXT NOT NULL,
    password_hash   TEXT NOT NULL,
    active          INTEGER NOT NULL DEFAULT 1,
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
    token           TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id              TEXT PRIMARY KEY,
    timestamp       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    user_id         TEXT NOT NULL DEFAULT '',
    user_name       TEXT NOT NULL DEFAULT '',
    user_role       TEXT NOT NULL DEFAULT '',
    action          TEXT NOT NULL,
    entity          TEXT NOT NULL,
    entity_id       TEXT NOT NULL DEFAULT '',
    details         TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS settings (
    id              INTEGER PRIMARY KEY CHECK (id = 1),
    firm_name       TEXT NOT NULL DEFAULT 'Tanveer Faisal & Co., Chartered Accountants',
    logo_data_uri   TEXT NOT NULL DEFAULT '',
    address         TEXT NOT NULL DEFAULT '',
    ntn             TEXT NOT NULL DEFAULT '',
    strn            TEXT NOT NULL DEFAULT '',
    email           TEXT NOT NULL DEFAULT '',
    phone           TEXT NOT NULL DEFAULT '',
    currency        TEXT NOT NULL DEFAULT 'PKR',
    inv_prefix      TEXT NOT NULL DEFAULT 'INV',
    rct_prefix      TEXT NOT NULL DEFAULT 'RCT',
    default_terms   INTEGER NOT NULL DEFAULT 30,
    default_tax_id  TEXT NOT NULL DEFAULT 'tax-ict-15',
    invoice_footer  TEXT NOT NULL DEFAULT 'Please quote the invoice number with your payment.',
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bank_accounts (
    id              TEXT PRIMARY KEY,
    label           TEXT NOT NULL,
    bank            TEXT NOT NULL DEFAULT '',
    title           TEXT NOT NULL DEFAULT '',
    account_number  TEXT NOT NULL DEFAULT '',
    iban            TEXT NOT NULL DEFAULT '',
    raast_id        TEXT NOT NULL DEFAULT '',
    branch          TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS tax_rules (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    authority       TEXT NOT NULL DEFAULT '', -- FBR / PRA / SRB / KPRA / BRA / ICT
    rate            REAL NOT NULL DEFAULT 0,
    notes           TEXT NOT NULL DEFAULT '',
    active          INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS compliance_rules (
    id              TEXT PRIMARY KEY,
    category        TEXT NOT NULL, -- Audit / SECP / FBR Income Tax / Sales Tax / WHT / Financial Reporting / Corporate
    code            TEXT NOT NULL,
    label           TEXT NOT NULL,
    hint            TEXT NOT NULL DEFAULT '',
    rule_type       TEXT NOT NULL DEFAULT 'offset_pe', -- offset_pe | fixed_month_day | monthly_day | agm_offset | none
    offset_days     INTEGER NOT NULL DEFAULT 0,
    fixed_month     INTEGER NOT NULL DEFAULT 0,
    fixed_day       INTEGER NOT NULL DEFAULT 0,
    active          INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS clients (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    ntn             TEXT NOT NULL DEFAULT '',
    strn            TEXT NOT NULL DEFAULT '',
    secp_reg_no     TEXT NOT NULL DEFAULT '',
    entity          TEXT NOT NULL DEFAULT 'private',
    fye             INTEGER NOT NULL DEFAULT 5,
    period_end      TEXT NOT NULL,
    agm             TEXT NOT NULL DEFAULT '',
    risk            TEXT NOT NULL DEFAULT 'medium',
    partner         TEXT NOT NULL DEFAULT '',
    manager         TEXT NOT NULL DEFAULT '',
    contact_name    TEXT NOT NULL DEFAULT '',
    contact_phone   TEXT NOT NULL DEFAULT '',
    contact_email   TEXT NOT NULL DEFAULT '',
    services_json   TEXT NOT NULL DEFAULT '{}',
    advance_tax     INTEGER NOT NULL DEFAULT 0,
    has_notice      INTEGER NOT NULL DEFAULT 0,
    notice_date     TEXT NOT NULL DEFAULT '',
    dir_change      TEXT NOT NULL DEFAULT '',
    prop_name       TEXT NOT NULL DEFAULT '',
    prop_deadline   TEXT NOT NULL DEFAULT '',
    billing_email   TEXT NOT NULL DEFAULT '',
    billing_address TEXT NOT NULL DEFAULT '',
    credit_days     INTEGER NOT NULL DEFAULT 30,
    currency        TEXT NOT NULL DEFAULT 'PKR',
    client_bank     TEXT NOT NULL DEFAULT '',
    extras_json     TEXT NOT NULL DEFAULT '[]',
    custom_reqs_json TEXT NOT NULL DEFAULT '[]',
    tasks_json      TEXT NOT NULL DEFAULT '{}',
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS engagements (
    id              TEXT PRIMARY KEY,
    code            TEXT NOT NULL UNIQUE,
    client_id       TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    service_type    TEXT NOT NULL,
    title           TEXT NOT NULL,
    partner         TEXT NOT NULL DEFAULT '',
    manager         TEXT NOT NULL DEFAULT '',
    staff_ids_json  TEXT NOT NULL DEFAULT '[]',
    start_date      TEXT NOT NULL DEFAULT '',
    deadline        TEXT NOT NULL DEFAULT '',
    billing_type    TEXT NOT NULL DEFAULT 'One-time', -- One-time | Monthly Retainer | Quarterly | Annual
    fee_amount      REAL NOT NULL DEFAULT 0,
    currency        TEXT NOT NULL DEFAULT 'PKR',
    status          TEXT NOT NULL DEFAULT 'In Progress', -- Planning | In Progress | Under Review | Completed | On Hold
    progress_pct    INTEGER NOT NULL DEFAULT 0,
    deliverables_json TEXT NOT NULL DEFAULT '[]',
    notes           TEXT NOT NULL DEFAULT '',
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tasks (
    id              TEXT PRIMARY KEY,
    client_id       TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    engagement_id   TEXT NOT NULL DEFAULT '',
    title           TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    assigned_to     TEXT NOT NULL REFERENCES users(id),
    assigned_by     TEXT NOT NULL DEFAULT '',
    priority        TEXT NOT NULL DEFAULT 'Medium', -- High | Medium | Low
    due_date        TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'Not Started', -- Not Started | In Progress | Pending Review | Approved | Revision Requested
    completion_pct  INTEGER NOT NULL DEFAULT 0,
    work_logs_json  TEXT NOT NULL DEFAULT '[]',
    reviewer_id     TEXT NOT NULL DEFAULT '',
    review_notes    TEXT NOT NULL DEFAULT '',
    reviewed_at     TEXT NOT NULL DEFAULT '',
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS invoices (
    id              TEXT PRIMARY KEY,
    number          TEXT NOT NULL UNIQUE,
    client_id       TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
    engagement_id   TEXT NOT NULL DEFAULT '',
    invoice_date    TEXT NOT NULL,
    credit_days     INTEGER NOT NULL DEFAULT 30,
    due_date        TEXT NOT NULL,
    currency        TEXT NOT NULL DEFAULT 'PKR',
    discount_type   TEXT NOT NULL DEFAULT 'amount', -- amount | percent
    discount_value  REAL NOT NULL DEFAULT 0,
    tax_rule_id     TEXT NOT NULL DEFAULT '',
    tax_label       TEXT NOT NULL DEFAULT 'Sales Tax on Services',
    tax_pct         REAL NOT NULL DEFAULT 15,
    account_id      TEXT NOT NULL DEFAULT '',
    recurring_freq  TEXT NOT NULL DEFAULT 'None', -- None | Monthly | Quarterly | Annual
    next_recur_date TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'unpaid', -- draft | unpaid | cancelled
    lines_json      TEXT NOT NULL DEFAULT '[]',
    notes           TEXT NOT NULL DEFAULT '',
    sent_date       TEXT NOT NULL DEFAULT '',
    reminders_json  TEXT NOT NULL DEFAULT '[]',
    verify_hash     TEXT NOT NULL DEFAULT '',
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS receipts (
    id              TEXT PRIMARY KEY,
    number          TEXT NOT NULL UNIQUE,
    client_id       TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
    invoice_id      TEXT NOT NULL DEFAULT '',
    receipt_date    TEXT NOT NULL,
    amount          REAL NOT NULL DEFAULT 0,
    wht             REAL NOT NULL DEFAULT 0,
    mode            TEXT NOT NULL DEFAULT 'Bank transfer',
    reference       TEXT NOT NULL DEFAULT '',
    account_id      TEXT NOT NULL DEFAULT '',
    currency        TEXT NOT NULL DEFAULT 'PKR',
    notes           TEXT NOT NULL DEFAULT '',
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_clients_ntn      ON clients(ntn);
CREATE INDEX IF NOT EXISTS idx_eng_client       ON engagements(client_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee   ON tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_client     ON tasks(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client  ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_due     ON invoices(due_date);
CREATE INDEX IF NOT EXISTS idx_receipts_client  ON receipts(client_id);
CREATE INDEX IF NOT EXISTS idx_receipts_inv     ON receipts(invoice_id);
CREATE INDEX IF NOT EXISTS idx_audit_ts         ON audit_logs(timestamp);


-- ============================================================================
-- MODULE 1-6 EXTENSION TABLES (REFERRALS, OWNERSHIP, CALENDAR, IMPORT HISTORY)
-- ============================================================================

CREATE TABLE IF NOT EXISTS client_owners (
    id              TEXT PRIMARY KEY,
    code            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    category        TEXT NOT NULL CHECK (category IN ('Partner','Executive Director','Firm')),
    designation     TEXT NOT NULL DEFAULT '',
    active          INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS ownership_history (
    id              TEXT PRIMARY KEY,
    client_id       TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    from_owner_id   TEXT NOT NULL DEFAULT '',
    to_owner_id     TEXT NOT NULL REFERENCES client_owners(id),
    transfer_date   TEXT NOT NULL,
    reason          TEXT NOT NULL DEFAULT '',
    changed_by      TEXT NOT NULL DEFAULT '',
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS referral_partners (
    id              TEXT PRIMARY KEY,
    code            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    partner_type    TEXT NOT NULL DEFAULT 'Individual', -- Individual | Company
    mobile          TEXT NOT NULL DEFAULT '',
    email           TEXT NOT NULL DEFAULT '',
    ntn             TEXT NOT NULL DEFAULT '',
    bank_details    TEXT NOT NULL DEFAULT '',
    agreement_date  TEXT NOT NULL DEFAULT '',
    agreement_ref   TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'Active', -- Active | Inactive
    notes           TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS referral_agreements (
    id                    TEXT PRIMARY KEY,
    partner_id            TEXT NOT NULL REFERENCES referral_partners(id),
    client_id             TEXT NOT NULL REFERENCES clients(id),
    basis                 TEXT NOT NULL DEFAULT 'Total Fee', -- Total Fee | Net Profit
    commencement_date     TEXT NOT NULL,
    max_years             INTEGER NOT NULL DEFAULT 3,
    year1_pct             REAL NOT NULL DEFAULT 20,
    year2_pct             REAL NOT NULL DEFAULT 15,
    year3_pct             REAL NOT NULL DEFAULT 10,
    include_tax           INTEGER NOT NULL DEFAULT 0,
    include_reimb         INTEGER NOT NULL DEFAULT 0,
    deduct_direct_costs   INTEGER NOT NULL DEFAULT 1,
    deduct_alloc_costs    INTEGER NOT NULL DEFAULT 1,
    status                TEXT NOT NULL DEFAULT 'Active',
    amended_by            TEXT NOT NULL DEFAULT '',
    amendment_note        TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS commission_ledger (
    id                      TEXT PRIMARY KEY,
    tx_date                 TEXT NOT NULL,
    client_id               TEXT NOT NULL REFERENCES clients(id),
    partner_id              TEXT NOT NULL REFERENCES referral_partners(id),
    agreement_id            TEXT NOT NULL REFERENCES referral_agreements(id),
    invoice_id              TEXT NOT NULL DEFAULT '',
    receipt_id              TEXT NOT NULL DEFAULT '',
    client_payment_received REAL NOT NULL DEFAULT 0,
    eligible_base           REAL NOT NULL DEFAULT 0,
    referral_year           INTEGER NOT NULL DEFAULT 1,
    rate_pct                REAL NOT NULL DEFAULT 0,
    commission_earned       REAL NOT NULL DEFAULT 0,
    commission_paid         REAL NOT NULL DEFAULT 0,
    status                  TEXT NOT NULL DEFAULT 'Accrued',
    note                    TEXT NOT NULL DEFAULT '',
    is_reversal             INTEGER NOT NULL DEFAULT 0,
    parent_id               TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS commission_payments (
    id                TEXT PRIMARY KEY,
    voucher_no        TEXT NOT NULL UNIQUE,
    payment_date      TEXT NOT NULL,
    partner_id        TEXT NOT NULL REFERENCES referral_partners(id),
    ledger_ids_json   TEXT NOT NULL DEFAULT '[]',
    gross_commission  REAL NOT NULL DEFAULT 0,
    wht_pct           REAL NOT NULL DEFAULT 0,
    wht_amount        REAL NOT NULL DEFAULT 0,
    net_paid          REAL NOT NULL DEFAULT 0,
    method            TEXT NOT NULL DEFAULT 'Bank transfer',
    bank_ref          TEXT NOT NULL DEFAULT '',
    approved_by       TEXT NOT NULL DEFAULT '',
    remarks           TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS calendar_tasks (
    id                TEXT PRIMARY KEY,
    task_code         TEXT NOT NULL UNIQUE,
    client_id         TEXT NOT NULL DEFAULT '',
    source_type       TEXT NOT NULL DEFAULT 'manual',
    source_id         TEXT NOT NULL DEFAULT '',
    title             TEXT NOT NULL,
    description       TEXT NOT NULL DEFAULT '',
    assigned_to       TEXT NOT NULL DEFAULT '',
    assigned_by       TEXT NOT NULL DEFAULT '',
    created_date      TEXT NOT NULL,
    due_date          TEXT NOT NULL,
    due_time          TEXT NOT NULL DEFAULT '',
    priority          TEXT NOT NULL DEFAULT 'Medium',
    category          TEXT NOT NULL DEFAULT 'Client Follow-Up',
    status            TEXT NOT NULL DEFAULT 'Not Started',
    reminder_date     TEXT NOT NULL DEFAULT '',
    recurring         TEXT NOT NULL DEFAULT 'None',
    follow_up_notes   TEXT NOT NULL DEFAULT '',
    completion_date   TEXT NOT NULL DEFAULT '',
    missing_fields_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS import_history (
    id                TEXT PRIMARY KEY,
    file_name         TEXT NOT NULL,
    import_date       TEXT NOT NULL,
    user_name         TEXT NOT NULL,
    added_count       INTEGER NOT NULL DEFAULT 0,
    updated_count     INTEGER NOT NULL DEFAULT 0,
    merged_count      INTEGER NOT NULL DEFAULT 0,
    skipped_count     INTEGER NOT NULL DEFAULT 0,
    errors_count      INTEGER NOT NULL DEFAULT 0
);


-- ============================================================================
-- V4 EXTENSION TABLES: QUOTATIONS, TIME ENTRIES, MONTHLY TIMESHEETS, LEAVE
-- ============================================================================

CREATE TABLE IF NOT EXISTS quotations (
    id                 TEXT PRIMARY KEY,
    number             TEXT NOT NULL UNIQUE,
    version            INTEGER NOT NULL DEFAULT 1,
    quotation_date     TEXT NOT NULL,
    validity_date      TEXT NOT NULL DEFAULT '',
    client_id          TEXT NOT NULL DEFAULT '',
    client_name        TEXT NOT NULL,
    client_address     TEXT NOT NULL DEFAULT '',
    contact_person     TEXT NOT NULL DEFAULT '',
    assignment_type    TEXT NOT NULL,
    scope_of_work      TEXT NOT NULL DEFAULT '',
    deliverables       TEXT NOT NULL DEFAULT '',
    expected_timeline  TEXT NOT NULL DEFAULT '',
    lines_json         TEXT NOT NULL DEFAULT '[]',
    tax_rule_id        TEXT NOT NULL DEFAULT '',
    tax_pct            REAL NOT NULL DEFAULT 15,
    payment_terms      TEXT NOT NULL DEFAULT '',
    conditions         TEXT NOT NULL DEFAULT '',
    status             TEXT NOT NULL DEFAULT 'Draft', -- Draft | Under Review | Approved | Sent to Client | Accepted | Rejected | Expired
    prepared_by        TEXT NOT NULL DEFAULT '',
    reviewed_by        TEXT NOT NULL DEFAULT '',
    approved_by        TEXT NOT NULL DEFAULT '',
    engagement_id      TEXT NOT NULL DEFAULT '',
    versions_json      TEXT NOT NULL DEFAULT '[]',
    remarks            TEXT NOT NULL DEFAULT '',
    created_at         TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS time_entries (
    id                 TEXT PRIMARY KEY,
    employee_id        TEXT NOT NULL REFERENCES users(id),
    work_date          TEXT NOT NULL,
    client_id          TEXT NOT NULL DEFAULT '',
    engagement_id      TEXT NOT NULL DEFAULT '',
    task_id            TEXT NOT NULL DEFAULT '',
    description        TEXT NOT NULL,
    start_time         TEXT NOT NULL,
    end_time           TEXT NOT NULL,
    break_mins         INTEGER NOT NULL DEFAULT 0,
    total_hours        REAL NOT NULL DEFAULT 0,
    billable           INTEGER NOT NULL DEFAULT 1,
    remarks            TEXT NOT NULL DEFAULT '',
    created_at         TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS monthly_timesheets (
    id                 TEXT PRIMARY KEY,
    employee_id        TEXT NOT NULL REFERENCES users(id),
    month_ym           TEXT NOT NULL, -- YYYY-MM
    total_hours        REAL NOT NULL DEFAULT 0,
    billable_hours     REAL NOT NULL DEFAULT 0,
    non_billable_hours REAL NOT NULL DEFAULT 0,
    status             TEXT NOT NULL DEFAULT 'Draft', -- Draft | Pending Employee Review | Submitted | Under Review | Approved | Returned for Correction
    employee_confirmed INTEGER NOT NULL DEFAULT 0,
    locked             INTEGER NOT NULL DEFAULT 0,
    reviewer_id        TEXT NOT NULL DEFAULT '',
    review_notes       TEXT NOT NULL DEFAULT '',
    updated_at         TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(employee_id, month_ym)
);

CREATE TABLE IF NOT EXISTS leave_applications (
    id                 TEXT PRIMARY KEY,
    app_number         TEXT NOT NULL UNIQUE,
    employee_id        TEXT NOT NULL REFERENCES users(id),
    leave_type         TEXT NOT NULL,
    start_date         TEXT NOT NULL,
    end_date           TEXT NOT NULL,
    leave_days         REAL NOT NULL DEFAULT 1,
    reason             TEXT NOT NULL DEFAULT '',
    doc_name           TEXT NOT NULL DEFAULT '',
    doc_data_uri       TEXT NOT NULL DEFAULT '',
    application_date   TEXT NOT NULL,
    status             TEXT NOT NULL DEFAULT 'Submitted', -- Draft | Submitted | Pending Approval | Approved | Rejected | Cancelled
    approver_id        TEXT NOT NULL DEFAULT '',
    approver_notes     TEXT NOT NULL DEFAULT '',
    decided_at         TEXT NOT NULL DEFAULT ''
);

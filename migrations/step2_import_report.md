# Step 2 Staging Migration & Matrix v0.2 Import Report

- **Timestamp (UTC):** 2026-12-25T09:16:24Z
- **Pre-Migration Backup:** `D:\CRM_TFCO\data\backups\database_pre_phase1_20261225_141624.json`
- **Staging Database:** `D:\CRM_TFCO\data\database.json`
- **Production Database Untouched:** `D:\CRM_TFCO\data\database.json`

## 1. Data Integrity & ID Preservation Check
| Entity | Before | After | IDs Identical? |
|---|---:|---:|---|
| Clients | 168 | 168 | True |
| Users / Employees | 28 | 28 | True |

## 2. Matrix v0.2 Imported Counts
| Sheet / Collection | Records Imported | Rejected Rows |
|---|---:|---:|
| Sources (egulatorySources) | 24 | 0 |
| Regulations (egulations, linked to Rules) | 53 | 0 |
| Rule Catalog (pplicabilityRules, all Pending technical review) | 53 | 0 |
| Rule Conditions (uleConditions) | 67 | 0 |
| Lists (complianceLists vocabularies) | 10 | 0 |
| Profile Fields (profileFieldDefinitions) | 34 | 0 |
| Framework Routing (rameworkRouting) | 5 | 0 |
| Test Cases (complianceTestCases, T01-T10) | 10 | 0 |

## 3. Rejected Rows
None (0 rows rejected).

## 4. Blank Mandatory Fields Flagged (Never Invented)
| Sheet, Field | Blank Count | Sample Record IDs |
|---|---:|---|
| Sources, Official / Reference URL | 1 | Provincial Regulator |
| Rule Catalog, Effective From | 47 | COR-01, COR-02, COR-03, COR-04, COR-05 |
| Rule Catalog, Reviewer | 53 | COR-01, COR-02, COR-03, COR-04, COR-05 |
| Rule Catalog, Review Date | 53 | COR-01, COR-02, COR-03, COR-04, COR-05 |
| Rule Catalog, Evidence Ref | 53 | COR-01, COR-02, COR-03, COR-04, COR-05 |
| Regulations (derived), Section / Paragraph & Publication Date | 53 | REG-COR-01, REG-COR-02, REG-COR-03, REG-COR-04, REG-COR-05 |
| Rule Catalog, Official Source URL | 6 | IND-CON, IND-HEA, IND-EDU, IND-HOT, IND-AGR |
| Profile Fields, Field Key | 5 | Tax Registrations, Regulatory Licenses, Public Interest / SOE, Special Tax Status, Evidence / Reviewer |

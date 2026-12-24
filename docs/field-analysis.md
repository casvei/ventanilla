# Field analysis

Real Spanish administrative procedures, modelled as subgraphs with the initial vocabulary only. It tests whether that vocabulary fits real cases; gaps are named here, not solved.

## Method

**Choosing procedures.** Registration as self-employed and used-car transfer are fixed. The others were picked by the author inside seven domains (self-employment, vehicles, personal taxation, employment, housing, family and immigration) as common cases for a private person or a self-employed worker; no usage statistics back the choice. A procedure stays only if its official sources could be fetched.

**Second official source.** For each case, other pages of the competent agency and of public portals were followed from site navigation or search, looking for another page on the same procedure or node. The search was not exhaustive.

**Official sources.** Only pages of a public administration and publications of an official gazette. Procedure facts (steps, documents, forms, fees, agency, deadlines) come from the page of the competent agency; norms and articles from the official publication in the BOE (Boletín Oficial del Estado). Where the traffic agency's e-office did not answer, pages of its public website are used.

**Fetching.** Every URL was fetched while writing, following redirects, with requests to one site spaced at least two seconds apart. A URL that timed out, returned an error or showed an error page is not used. Descriptions are written in our own words.

**Coverage.** Judged on the facts found in the sources for that procedure.

- `yes`: every one of them can be expressed with the node and relation types below.
- `partial`: the procedure, its steps and its agency can be expressed, but at least one fact cannot.
- `no`: that core chain itself cannot be expressed.

Each entry is a summary of the common case, not legal advice and not every variant.

## Notation

Node types:

| Node type | Stands for |
|---|---|
| `LifeEvent` | Something that happens in a person's life and involves procedures |
| `Procedure` | An administrative procedure |
| `Step` | One action within a procedure |
| `Document` | A document a step needs |
| `FormOrFee` | An official form, or a fee or tax payment |
| `Requirement` | A condition under which a step applies |
| `Agency` | A public body competent for a procedure |
| `Channel` | A way of carrying out a step (online, in person, by phone, by post) |
| `Norm` | A law, decree or order |
| `Article` | An article of a norm |
| `OfficialPage` | A web page of an official source |

Relation types, with the only node types allowed at each end:

| Relation | From → to | Meaning |
|---|---|---|
| `involves` | `LifeEvent` → `Procedure` | The life event involves the procedure |
| `has_step` | `Procedure` → `Step` | The procedure includes the step |
| `precedes` | `Step` → `Step` | The first step comes before the second |
| `requires` | `Step` → `Document`; `Step` → `FormOrFee`; `Procedure` → `Procedure` | A document, form or fee needed, or a prerequisite procedure |
| `applies_if` | `Step` → `Requirement` | The step applies only if the condition holds |
| `triggers_obligation` | `Procedure` → `Procedure` | Completing the first creates the duty to do the second |
| `via` | `Step` → `Channel` | The step is done through the channel |
| `done_at` | `Step` → `OfficialPage` | The step is done or documented at the page |
| `competence_of` | `Procedure` → `Agency` | The procedure is the responsibility of the agency |
| `regulated_by` | `Procedure` → `Article` | The article regulates the procedure |
| `part_of` | `Article` → `Norm` | The article belongs to the norm |

A real case that needs any other pair is left out of the subgraph and recorded as a gap.

### Entry layout

Each entry gives the agency, norm and official pages, then the subgraph (node table and edge list), the coverage table, and the same subgraph as one fenced `yaml` block with these keys and no others:

| Key | Content |
|---|---|
| `procedure` | Kebab-case id of the procedure, unique in this document |
| `domain` | `self-employment`, `vehicles`, `personal-taxation`, `employment`, `housing`, `family` or `immigration`; later domains add their own |
| `coverage` | `"yes"`, `"partial"` or `"no"`, always quoted |
| `missing` | List of named gaps; empty when `coverage` is `"yes"` |
| `nodes` | List of `id` (unique within the block) and `type` |
| `edges` | List of `from`, `relation`, `to`; both ends are ids listed in `nodes` |

Another procedure referred to by an edge is listed in `nodes` as a `Procedure` whose id is its `procedure` value.

## Self-employment

### Registration as self-employed (*Alta como trabajador autónomo (alta censal y alta en el Régimen Especial de Trabajadores Autónomos)*)

Two registrations: the tax census declaration (modelo 036) before the activity starts, and Social Security registration in the self-employed scheme (RETA), filed online before the start date and no more than 60 days ahead. A late RETA registration takes effect from the first day of the month in which the activity began and loses contribution benefits.

- **Competent agency:** AEAT (state tax agency) for the census; TGSS (Social Security treasury) for RETA
- **Regulating norm:** [Real Decreto 1065/2007, de 27 de julio (Reglamento General de gestión e inspección tributaria), art. 9](https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social), art. 305](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social), art. 307](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Regulating norm:** [Real Decreto 84/1996, de 26 de enero (Reglamento General de inscripción, afiliación, altas y bajas en la Seguridad Social), art. 32](https://www.boe.es/buscar/act.php?id=BOE-A-1996-4447)
- **Regulating norm:** [Real Decreto 84/1996, de 26 de enero (Reglamento General de inscripción, afiliación, altas y bajas en la Seguridad Social), art. 46](https://www.boe.es/buscar/act.php?id=BOE-A-1996-4447)
- **Official page:** [Cuándo darme de alta en el Censo de empresarios, profesionales y retenedores](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-empresarios-profesionales-retenedores/darme-alta-censo-empresarios-profesionales-retenedores.html)
- **Official page:** [Cuál es el plazo para presentar la declaración censal](https://sede.agenciatributaria.gob.es/Sede/censos/plazo-presentacion-modelo-306-037.html)
- **Official page:** [Cómo y dónde presentar la declaración censal](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-empresarios-profesionales-retenedores/presentar-declaracion-censal.html)
- **Official page:** [Alta en trabajo autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Categorias/Altas%2C+bajas+y+modificaciones/Altas+y+afiliacion+de+trabajadores/Alta_trabajo_autonomo)
- **Official page:** [Guía de Trabajo Autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia)

| Node | Type | What it is |
|---|---|---|
| `self-employed-registration` | `Procedure` | Registration as self-employed |
| `aeat` | `Agency` | Agencia Estatal de Administración Tributaria (AEAT, state tax agency) |
| `tgss` | `Agency` | Tesorería General de la Seguridad Social (TGSS, Social Security treasury) |
| `rd-1065-2007-art-9` | `Article` | Census registration declaration |
| `rd-1065-2007` | `Norm` | [Real Decreto 1065/2007, de 27 de julio (Reglamento General de gestión e inspección tributaria)](https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984) |
| `rdl-8-2015-art-305` | `Article` | Who must join the self-employed scheme |
| `rdl-8-2015` | `Norm` | [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social)](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724) |
| `rdl-8-2015-art-307` | `Article` | Duty to register and report changes |
| `rd-84-1996-art-32` | `Article` | Deadlines for registration requests |
| `rd-84-1996` | `Norm` | [Real Decreto 84/1996, de 26 de enero (Reglamento General de inscripción, afiliación, altas y bajas en la Seguridad Social)](https://www.boe.es/buscar/act.php?id=BOE-A-1996-4447) |
| `rd-84-1996-art-46` | `Article` | Registration and deregistration in the self-employed scheme |
| `aeat-census-registration-page` | `OfficialPage` | [Cuándo darme de alta en el Censo de empresarios, profesionales y retenedores](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-empresarios-profesionales-retenedores/darme-alta-censo-empresarios-profesionales-retenedores.html) |
| `aeat-census-deadline-page` | `OfficialPage` | [Cuál es el plazo para presentar la declaración censal](https://sede.agenciatributaria.gob.es/Sede/censos/plazo-presentacion-modelo-306-037.html) |
| `aeat-census-filing-page` | `OfficialPage` | [Cómo y dónde presentar la declaración censal](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-empresarios-profesionales-retenedores/presentar-declaracion-censal.html) |
| `importass-self-employed-registration-page` | `OfficialPage` | [Alta en trabajo autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Categorias/Altas%2C+bajas+y+modificaciones/Altas+y+afiliacion+de+trabajadores/Alta_trabajo_autonomo) |
| `importass-self-employed-guide-page` | `OfficialPage` | [Guía de Trabajo Autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia) |
| `file-census-registration` | `Step` | File the census registration declaration before starting the activity |
| `request-social-security-number` | `Step` | Obtain a Social Security number |
| `register-in-reta` | `Step` | Request registration in the self-employed scheme (RETA) |
| `modelo-036` | `FormOrFee` | Modelo 036, tax census declaration (start, change, end) |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `identity-document` | `Document` | DNI or NIE |
| `social-security-number` | `Document` | Social Security number (NUSS or NAF) |
| `bank-account` | `Document` | Bank account (IBAN) for direct debit of the contribution |
| `not-exempt-from-tax-census` | `Requirement` | Not in a group excused from tax census registration (such as cooperative members, company directors or family helpers) |
| `no-social-security-number` | `Requirement` | The person has no Social Security number yet |
| `vat-quarterly-return` | `Procedure` | Quarterly VAT return |
| `income-tax-instalment` | `Procedure` | Income tax payment on account |

Edges:

- `self-employed-registration` `competence_of` → `aeat`, `tgss`
- `self-employed-registration` `regulated_by` → `rd-1065-2007-art-9`, `rdl-8-2015-art-305`, `rdl-8-2015-art-307`, `rd-84-1996-art-32`, `rd-84-1996-art-46`
- `rd-1065-2007-art-9` `part_of` → `rd-1065-2007`
- `rdl-8-2015-art-305` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-307` `part_of` → `rdl-8-2015`
- `rd-84-1996-art-32` `part_of` → `rd-84-1996`
- `rd-84-1996-art-46` `part_of` → `rd-84-1996`
- `self-employed-registration` `has_step` → `file-census-registration`, `request-social-security-number`, `register-in-reta`
- `file-census-registration` `requires` → `modelo-036`
- `file-census-registration` `applies_if` → `not-exempt-from-tax-census`
- `file-census-registration` `via` → `online`, `in-person`
- `file-census-registration` `done_at` → `aeat-census-registration-page`, `aeat-census-filing-page`, `aeat-census-deadline-page`
- `request-social-security-number` `applies_if` → `no-social-security-number`
- `request-social-security-number` `via` → `online`
- `request-social-security-number` `done_at` → `importass-self-employed-guide-page`
- `register-in-reta` `requires` → `identity-document`, `social-security-number`, `bank-account`
- `register-in-reta` `via` → `online`
- `register-in-reta` `done_at` → `importass-self-employed-registration-page`
- `request-social-security-number` `precedes` → `register-in-reta`
- `self-employed-registration` `triggers_obligation` → `vat-quarterly-return`, `income-tax-instalment`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Both registrations must be done by the activity start date and RETA no earlier than 60 days before: deadlines cannot be expressed.<br>Who must join RETA (age 18, habitual own-account activity) is a condition on the whole procedure: Procedure to Requirement is not an allowed pair.<br>The data required at RETA registration (start date, expected net income, IAE and CNAE codes) cannot be expressed as data items.<br>Choosing a contribution base and a mutua at registration, and the income-dependent monthly quota, cannot be expressed.<br>Effects of late registration (month-start effect, loss of benefits, surcharges) and the limit of three exact-date registrations a year cannot be expressed.<br>Foreign applicants also need a work and residence permit: a Document cannot carry its own condition.<br>The VAT and instalment duties that follow depend on the activity and tax regime: a condition on triggers_obligation cannot be expressed. |

```yaml
procedure: self-employed-registration
domain: self-employment
coverage: "partial"
missing:
  - "Both registrations must be done by the activity start date and RETA no earlier than 60 days before: deadlines cannot be expressed."
  - "Who must join RETA (age 18, habitual own-account activity) is a condition on the whole procedure: Procedure to Requirement is not an allowed pair."
  - "The data required at RETA registration (start date, expected net income, IAE and CNAE codes) cannot be expressed as data items."
  - "Choosing a contribution base and a mutua at registration, and the income-dependent monthly quota, cannot be expressed."
  - "Effects of late registration (month-start effect, loss of benefits, surcharges) and the limit of three exact-date registrations a year cannot be expressed."
  - "Foreign applicants also need a work and residence permit: a Document cannot carry its own condition."
  - "The VAT and instalment duties that follow depend on the activity and tax regime: a condition on triggers_obligation cannot be expressed."
nodes:
  - {id: self-employed-registration, type: Procedure}
  - {id: aeat, type: Agency}
  - {id: tgss, type: Agency}
  - {id: rd-1065-2007-art-9, type: Article}
  - {id: rd-1065-2007, type: Norm}
  - {id: rdl-8-2015-art-305, type: Article}
  - {id: rdl-8-2015, type: Norm}
  - {id: rdl-8-2015-art-307, type: Article}
  - {id: rd-84-1996-art-32, type: Article}
  - {id: rd-84-1996, type: Norm}
  - {id: rd-84-1996-art-46, type: Article}
  - {id: aeat-census-registration-page, type: OfficialPage}
  - {id: aeat-census-deadline-page, type: OfficialPage}
  - {id: aeat-census-filing-page, type: OfficialPage}
  - {id: importass-self-employed-registration-page, type: OfficialPage}
  - {id: importass-self-employed-guide-page, type: OfficialPage}
  - {id: file-census-registration, type: Step}
  - {id: request-social-security-number, type: Step}
  - {id: register-in-reta, type: Step}
  - {id: modelo-036, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: identity-document, type: Document}
  - {id: social-security-number, type: Document}
  - {id: bank-account, type: Document}
  - {id: not-exempt-from-tax-census, type: Requirement}
  - {id: no-social-security-number, type: Requirement}
  - {id: vat-quarterly-return, type: Procedure}
  - {id: income-tax-instalment, type: Procedure}
edges:
  - {from: self-employed-registration, relation: competence_of, to: aeat}
  - {from: self-employed-registration, relation: competence_of, to: tgss}
  - {from: self-employed-registration, relation: regulated_by, to: rd-1065-2007-art-9}
  - {from: rd-1065-2007-art-9, relation: part_of, to: rd-1065-2007}
  - {from: self-employed-registration, relation: regulated_by, to: rdl-8-2015-art-305}
  - {from: rdl-8-2015-art-305, relation: part_of, to: rdl-8-2015}
  - {from: self-employed-registration, relation: regulated_by, to: rdl-8-2015-art-307}
  - {from: rdl-8-2015-art-307, relation: part_of, to: rdl-8-2015}
  - {from: self-employed-registration, relation: regulated_by, to: rd-84-1996-art-32}
  - {from: rd-84-1996-art-32, relation: part_of, to: rd-84-1996}
  - {from: self-employed-registration, relation: regulated_by, to: rd-84-1996-art-46}
  - {from: rd-84-1996-art-46, relation: part_of, to: rd-84-1996}
  - {from: self-employed-registration, relation: has_step, to: file-census-registration}
  - {from: file-census-registration, relation: requires, to: modelo-036}
  - {from: file-census-registration, relation: applies_if, to: not-exempt-from-tax-census}
  - {from: file-census-registration, relation: via, to: online}
  - {from: file-census-registration, relation: via, to: in-person}
  - {from: file-census-registration, relation: done_at, to: aeat-census-registration-page}
  - {from: file-census-registration, relation: done_at, to: aeat-census-filing-page}
  - {from: file-census-registration, relation: done_at, to: aeat-census-deadline-page}
  - {from: self-employed-registration, relation: has_step, to: request-social-security-number}
  - {from: request-social-security-number, relation: applies_if, to: no-social-security-number}
  - {from: request-social-security-number, relation: via, to: online}
  - {from: request-social-security-number, relation: done_at, to: importass-self-employed-guide-page}
  - {from: self-employed-registration, relation: has_step, to: register-in-reta}
  - {from: register-in-reta, relation: requires, to: identity-document}
  - {from: register-in-reta, relation: requires, to: social-security-number}
  - {from: register-in-reta, relation: requires, to: bank-account}
  - {from: register-in-reta, relation: via, to: online}
  - {from: register-in-reta, relation: done_at, to: importass-self-employed-registration-page}
  - {from: request-social-security-number, relation: precedes, to: register-in-reta}
  - {from: self-employed-registration, relation: triggers_obligation, to: vat-quarterly-return}
  - {from: self-employed-registration, relation: triggers_obligation, to: income-tax-instalment}
```

### Deregistration as self-employed (*Baja como trabajador autónomo (baja en el RETA y baja censal)*)

On ending the activity, request RETA deregistration within 6 calendar days (or schedule it up to 60 days ahead) and file the census deregistration (modelo 036) within one month. A late RETA request moves the effective date to the end of the month.

- **Competent agency:** TGSS (Social Security treasury) for RETA; AEAT (state tax agency) for the census
- **Regulating norm:** [Real Decreto 1065/2007, de 27 de julio (Reglamento General de gestión e inspección tributaria), art. 11](https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984)
- **Regulating norm:** [Real Decreto 84/1996, de 26 de enero (Reglamento General de inscripción, afiliación, altas y bajas en la Seguridad Social), art. 32](https://www.boe.es/buscar/act.php?id=BOE-A-1996-4447)
- **Regulating norm:** [Real Decreto 84/1996, de 26 de enero (Reglamento General de inscripción, afiliación, altas y bajas en la Seguridad Social), art. 46](https://www.boe.es/buscar/act.php?id=BOE-A-1996-4447)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social), art. 307](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Official page:** [Baja en trabajo autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Categorias/Altas%2C+bajas+y+modificaciones/Bajas+y+modificaciones/Baja_trabajo_autonomo)
- **Official page:** [Guía de Trabajo Autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia)
- **Official page:** [Cuándo darme de baja en el Censo de empresarios, profesionales y retenedores](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-empresarios-profesionales-retenedores/darme-baja-censo-empresarios-profesionales-retenedores.html)
- **Official page:** [Cómo y dónde presentar la declaración censal](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-empresarios-profesionales-retenedores/presentar-declaracion-censal.html)

| Node | Type | What it is |
|---|---|---|
| `self-employed-deregistration` | `Procedure` | Deregistration as self-employed |
| `tgss` | `Agency` | Tesorería General de la Seguridad Social (TGSS, Social Security treasury) |
| `aeat` | `Agency` | Agencia Estatal de Administración Tributaria (AEAT, state tax agency) |
| `rd-1065-2007-art-11` | `Article` | Census deregistration declaration |
| `rd-1065-2007` | `Norm` | [Real Decreto 1065/2007, de 27 de julio (Reglamento General de gestión e inspección tributaria)](https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984) |
| `rd-84-1996-art-32` | `Article` | Deadlines for deregistration requests |
| `rd-84-1996` | `Norm` | [Real Decreto 84/1996, de 26 de enero (Reglamento General de inscripción, afiliación, altas y bajas en la Seguridad Social)](https://www.boe.es/buscar/act.php?id=BOE-A-1996-4447) |
| `rd-84-1996-art-46` | `Article` | Effects of deregistration in the self-employed scheme |
| `rdl-8-2015-art-307` | `Article` | Duty to report deregistration |
| `rdl-8-2015` | `Norm` | [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social)](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724) |
| `importass-self-employed-deregistration-page` | `OfficialPage` | [Baja en trabajo autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Categorias/Altas%2C+bajas+y+modificaciones/Bajas+y+modificaciones/Baja_trabajo_autonomo) |
| `importass-self-employed-guide-page` | `OfficialPage` | [Guía de Trabajo Autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia) |
| `aeat-census-deregistration-page` | `OfficialPage` | [Cuándo darme de baja en el Censo de empresarios, profesionales y retenedores](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-empresarios-profesionales-retenedores/darme-baja-censo-empresarios-profesionales-retenedores.html) |
| `aeat-census-filing-page` | `OfficialPage` | [Cómo y dónde presentar la declaración censal](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-empresarios-profesionales-retenedores/presentar-declaracion-censal.html) |
| `deregister-from-reta` | `Step` | Request deregistration from the self-employed scheme |
| `file-census-deregistration` | `Step` | File the census deregistration declaration |
| `modelo-036` | `FormOrFee` | Modelo 036, tax census declaration (start, change, end) |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `registered-in-tax-census` | `Requirement` | The person is registered with the tax agency |
| `provide-requested-documents` | `Step` | Provide the documents the TGSS asks for after the request |
| `tgss-asks-for-documents` | `Requirement` | The TGSS asks for further documents |

Edges:

- `self-employed-deregistration` `competence_of` → `tgss`, `aeat`
- `self-employed-deregistration` `regulated_by` → `rd-1065-2007-art-11`, `rd-84-1996-art-32`, `rd-84-1996-art-46`, `rdl-8-2015-art-307`
- `rd-1065-2007-art-11` `part_of` → `rd-1065-2007`
- `rd-84-1996-art-32` `part_of` → `rd-84-1996`
- `rd-84-1996-art-46` `part_of` → `rd-84-1996`
- `rdl-8-2015-art-307` `part_of` → `rdl-8-2015`
- `self-employed-deregistration` `has_step` → `deregister-from-reta`, `file-census-deregistration`
- `deregister-from-reta` `via` → `online`
- `deregister-from-reta` `done_at` → `importass-self-employed-deregistration-page`, `importass-self-employed-guide-page`
- `file-census-deregistration` `requires` → `modelo-036`
- `file-census-deregistration` `applies_if` → `registered-in-tax-census`
- `file-census-deregistration` `via` → `online`, `in-person`
- `file-census-deregistration` `done_at` → `aeat-census-deregistration-page`, `aeat-census-filing-page`
- `self-employed-deregistration` `has_step` → `provide-requested-documents`
- `provide-requested-documents` `applies_if` → `tgss-asks-for-documents`
- `deregister-from-reta` `precedes` → `provide-requested-documents`
- `provide-requested-documents` `done_at` → `importass-self-employed-deregistration-page`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The 6-day, 60-day and one-month deadlines cannot be expressed.<br>Deregistration applies only when all activities end (ending one of several is a different service): Procedure to Requirement is not an allowed pair.<br>The data required (end date, reason, IAE codes) cannot be expressed as data items.<br>Effective date rules (three exact-date deregistrations a year, end of month otherwise or when late) cannot be expressed. |

```yaml
procedure: self-employed-deregistration
domain: self-employment
coverage: "partial"
missing:
  - "The 6-day, 60-day and one-month deadlines cannot be expressed."
  - "Deregistration applies only when all activities end (ending one of several is a different service): Procedure to Requirement is not an allowed pair."
  - "The data required (end date, reason, IAE codes) cannot be expressed as data items."
  - "Effective date rules (three exact-date deregistrations a year, end of month otherwise or when late) cannot be expressed."
nodes:
  - {id: self-employed-deregistration, type: Procedure}
  - {id: tgss, type: Agency}
  - {id: aeat, type: Agency}
  - {id: rd-1065-2007-art-11, type: Article}
  - {id: rd-1065-2007, type: Norm}
  - {id: rd-84-1996-art-32, type: Article}
  - {id: rd-84-1996, type: Norm}
  - {id: rd-84-1996-art-46, type: Article}
  - {id: rdl-8-2015-art-307, type: Article}
  - {id: rdl-8-2015, type: Norm}
  - {id: importass-self-employed-deregistration-page, type: OfficialPage}
  - {id: importass-self-employed-guide-page, type: OfficialPage}
  - {id: aeat-census-deregistration-page, type: OfficialPage}
  - {id: aeat-census-filing-page, type: OfficialPage}
  - {id: deregister-from-reta, type: Step}
  - {id: file-census-deregistration, type: Step}
  - {id: modelo-036, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: registered-in-tax-census, type: Requirement}
  - {id: provide-requested-documents, type: Step}
  - {id: tgss-asks-for-documents, type: Requirement}
edges:
  - {from: self-employed-deregistration, relation: competence_of, to: tgss}
  - {from: self-employed-deregistration, relation: competence_of, to: aeat}
  - {from: self-employed-deregistration, relation: regulated_by, to: rd-1065-2007-art-11}
  - {from: rd-1065-2007-art-11, relation: part_of, to: rd-1065-2007}
  - {from: self-employed-deregistration, relation: regulated_by, to: rd-84-1996-art-32}
  - {from: rd-84-1996-art-32, relation: part_of, to: rd-84-1996}
  - {from: self-employed-deregistration, relation: regulated_by, to: rd-84-1996-art-46}
  - {from: rd-84-1996-art-46, relation: part_of, to: rd-84-1996}
  - {from: self-employed-deregistration, relation: regulated_by, to: rdl-8-2015-art-307}
  - {from: rdl-8-2015-art-307, relation: part_of, to: rdl-8-2015}
  - {from: self-employed-deregistration, relation: has_step, to: deregister-from-reta}
  - {from: deregister-from-reta, relation: via, to: online}
  - {from: deregister-from-reta, relation: done_at, to: importass-self-employed-deregistration-page}
  - {from: deregister-from-reta, relation: done_at, to: importass-self-employed-guide-page}
  - {from: self-employed-deregistration, relation: has_step, to: file-census-deregistration}
  - {from: file-census-deregistration, relation: requires, to: modelo-036}
  - {from: file-census-deregistration, relation: applies_if, to: registered-in-tax-census}
  - {from: file-census-deregistration, relation: via, to: online}
  - {from: file-census-deregistration, relation: via, to: in-person}
  - {from: file-census-deregistration, relation: done_at, to: aeat-census-deregistration-page}
  - {from: file-census-deregistration, relation: done_at, to: aeat-census-filing-page}
  - {from: self-employed-deregistration, relation: has_step, to: provide-requested-documents}
  - {from: provide-requested-documents, relation: applies_if, to: tgss-asks-for-documents}
  - {from: deregister-from-reta, relation: precedes, to: provide-requested-documents}
  - {from: provide-requested-documents, relation: done_at, to: importass-self-employed-deregistration-page}
```

### Quarterly VAT return (*Autoliquidación trimestral del IVA (modelo 303)*)

Self-assessment on modelo 303, filed electronically from the 1st to the 20th of April, July and October, and from 1 to 30 January for the fourth quarter. It is due even with nothing to pay.

- **Competent agency:** AEAT (state tax agency)
- **Regulating norm:** [Real Decreto 1624/1992, de 29 de diciembre (Reglamento del IVA), art. 71](https://www.boe.es/buscar/act.php?id=BOE-A-1992-28925)
- **Official page:** [Cómo presentar la declaración de IVA – modelo 303](https://sede.agenciatributaria.gob.es/Sede/iva/presentar-declaracion-iva-modelo-303.html)
- **Official page:** [Plazo de presentación del modelo 303](https://sede.agenciatributaria.gob.es/Sede/iva/presentar-declaracion-iva-modelo-303/plazo-presentacion-modelo-303.html)
- **Official page:** [Período de declaración](https://sede.agenciatributaria.gob.es/Sede/iva/presentar-declaracion-iva-modelo-303/periodo-declaracion.html)
- **Official page:** [Formas de presentación del modelo 303](https://sede.agenciatributaria.gob.es/Sede/iva/presentar-declaracion-iva-modelo-303/formas-presentacion-modelo-303.html)

| Node | Type | What it is |
|---|---|---|
| `vat-quarterly-return` | `Procedure` | Quarterly VAT return |
| `aeat` | `Agency` | Agencia Estatal de Administración Tributaria (AEAT, state tax agency) |
| `rd-1624-1992-art-71` | `Article` | Settlement of the tax, periods and filing deadlines |
| `rd-1624-1992` | `Norm` | [Real Decreto 1624/1992, de 29 de diciembre (Reglamento del IVA)](https://www.boe.es/buscar/act.php?id=BOE-A-1992-28925) |
| `aeat-vat-return-page` | `OfficialPage` | [Cómo presentar la declaración de IVA – modelo 303](https://sede.agenciatributaria.gob.es/Sede/iva/presentar-declaracion-iva-modelo-303.html) |
| `aeat-vat-deadline-page` | `OfficialPage` | [Plazo de presentación del modelo 303](https://sede.agenciatributaria.gob.es/Sede/iva/presentar-declaracion-iva-modelo-303/plazo-presentacion-modelo-303.html) |
| `aeat-vat-period-page` | `OfficialPage` | [Período de declaración](https://sede.agenciatributaria.gob.es/Sede/iva/presentar-declaracion-iva-modelo-303/periodo-declaracion.html) |
| `aeat-vat-filing-page` | `OfficialPage` | [Formas de presentación del modelo 303](https://sede.agenciatributaria.gob.es/Sede/iva/presentar-declaracion-iva-modelo-303/formas-presentacion-modelo-303.html) |
| `file-modelo-303` | `Step` | Prepare and file the quarterly self-assessment |
| `modelo-303` | `FormOrFee` | Modelo 303, VAT self-assessment |
| `online` | `Channel` | Online |
| `quarterly-vat-period` | `Requirement` | The settlement period is the quarter (not a monthly filer) and the activity is not only exempt operations |

Edges:

- `vat-quarterly-return` `competence_of` → `aeat`
- `vat-quarterly-return` `regulated_by` → `rd-1624-1992-art-71`
- `rd-1624-1992-art-71` `part_of` → `rd-1624-1992`
- `vat-quarterly-return` `has_step` → `file-modelo-303`
- `file-modelo-303` `requires` → `modelo-303`
- `file-modelo-303` `applies_if` → `quarterly-vat-period`
- `file-modelo-303` `via` → `online`
- `file-modelo-303` `done_at` → `aeat-vat-return-page`, `aeat-vat-deadline-page`, `aeat-vat-period-page`, `aeat-vat-filing-page`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The quarterly filing windows cannot be expressed.<br>The amount to pay, offset or refund cannot be expressed.<br>The procedure recurs every quarter: recurrence cannot be expressed.<br>Accepted identification (electronic certificate, Cl@ve, EU eID) cannot be expressed as alternatives.<br>Who is exempt (only exempt operations) or files monthly instead applies to the whole procedure: Procedure to Requirement is not an allowed pair. |

```yaml
procedure: vat-quarterly-return
domain: self-employment
coverage: "partial"
missing:
  - "The quarterly filing windows cannot be expressed."
  - "The amount to pay, offset or refund cannot be expressed."
  - "The procedure recurs every quarter: recurrence cannot be expressed."
  - "Accepted identification (electronic certificate, Cl@ve, EU eID) cannot be expressed as alternatives."
  - "Who is exempt (only exempt operations) or files monthly instead applies to the whole procedure: Procedure to Requirement is not an allowed pair."
nodes:
  - {id: vat-quarterly-return, type: Procedure}
  - {id: aeat, type: Agency}
  - {id: rd-1624-1992-art-71, type: Article}
  - {id: rd-1624-1992, type: Norm}
  - {id: aeat-vat-return-page, type: OfficialPage}
  - {id: aeat-vat-deadline-page, type: OfficialPage}
  - {id: aeat-vat-period-page, type: OfficialPage}
  - {id: aeat-vat-filing-page, type: OfficialPage}
  - {id: file-modelo-303, type: Step}
  - {id: modelo-303, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: quarterly-vat-period, type: Requirement}
edges:
  - {from: vat-quarterly-return, relation: competence_of, to: aeat}
  - {from: vat-quarterly-return, relation: regulated_by, to: rd-1624-1992-art-71}
  - {from: rd-1624-1992-art-71, relation: part_of, to: rd-1624-1992}
  - {from: vat-quarterly-return, relation: has_step, to: file-modelo-303}
  - {from: file-modelo-303, relation: requires, to: modelo-303}
  - {from: file-modelo-303, relation: applies_if, to: quarterly-vat-period}
  - {from: file-modelo-303, relation: via, to: online}
  - {from: file-modelo-303, relation: done_at, to: aeat-vat-return-page}
  - {from: file-modelo-303, relation: done_at, to: aeat-vat-deadline-page}
  - {from: file-modelo-303, relation: done_at, to: aeat-vat-period-page}
  - {from: file-modelo-303, relation: done_at, to: aeat-vat-filing-page}
```

### Income tax payment on account (*Pago fraccionado del IRPF (modelos 130 y 131)*)

Quarterly self-assessment and payment by people with an economic activity: modelo 130 under direct estimation, modelo 131 under objective estimation. Due 1-20 April, July and October and 1-30 January; a nil return is filed when nothing is due.

- **Competent agency:** AEAT (state tax agency)
- **Regulating norm:** [Real Decreto 439/2007, de 30 de marzo (Reglamento del IRPF), art. 109](https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820)
- **Regulating norm:** [Real Decreto 439/2007, de 30 de marzo (Reglamento del IRPF), art. 110](https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820)
- **Regulating norm:** [Real Decreto 439/2007, de 30 de marzo (Reglamento del IRPF), art. 111](https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820)
- **Official page:** [Pagos fraccionados](https://sede.agenciatributaria.gob.es/Sede/irpf/retenciones-ingresos-cuenta-pagos-fraccionados/pagos-fraccionados.html)
- **Official page:** [Plazos de declaración e ingreso](https://sede.agenciatributaria.gob.es/Sede/irpf/retenciones-ingresos-cuenta-pagos-fraccionados/pagos-fraccionados/plazos-declaracion-ingreso.html)
- **Official page:** [Importe de los pagos fraccionados](https://sede.agenciatributaria.gob.es/Sede/irpf/retenciones-ingresos-cuenta-pagos-fraccionados/pagos-fraccionados/importe-pagos-fraccionados.html)
- **Official page:** [Gestiones pagos fraccionados](https://sede.agenciatributaria.gob.es/Sede/irpf/retenciones-ingresos-cuenta-pagos-fraccionados/pagos-fraccionados/gestiones-pagos-fraccionados.html)

| Node | Type | What it is |
|---|---|---|
| `income-tax-instalment` | `Procedure` | Income tax payment on account |
| `aeat` | `Agency` | Agencia Estatal de Administración Tributaria (AEAT, state tax agency) |
| `rd-439-2007-art-109` | `Article` | Who must make instalments |
| `rd-439-2007` | `Norm` | [Real Decreto 439/2007, de 30 de marzo (Reglamento del IRPF)](https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820) |
| `rd-439-2007-art-110` | `Article` | Amount of the instalment |
| `rd-439-2007-art-111` | `Article` | Filing and payment deadlines |
| `aeat-instalment-page` | `OfficialPage` | [Pagos fraccionados](https://sede.agenciatributaria.gob.es/Sede/irpf/retenciones-ingresos-cuenta-pagos-fraccionados/pagos-fraccionados.html) |
| `aeat-instalment-deadline-page` | `OfficialPage` | [Plazos de declaración e ingreso](https://sede.agenciatributaria.gob.es/Sede/irpf/retenciones-ingresos-cuenta-pagos-fraccionados/pagos-fraccionados/plazos-declaracion-ingreso.html) |
| `aeat-instalment-amount-page` | `OfficialPage` | [Importe de los pagos fraccionados](https://sede.agenciatributaria.gob.es/Sede/irpf/retenciones-ingresos-cuenta-pagos-fraccionados/pagos-fraccionados/importe-pagos-fraccionados.html) |
| `aeat-instalment-services-page` | `OfficialPage` | [Gestiones pagos fraccionados](https://sede.agenciatributaria.gob.es/Sede/irpf/retenciones-ingresos-cuenta-pagos-fraccionados/pagos-fraccionados/gestiones-pagos-fraccionados.html) |
| `file-modelo-130` | `Step` | File and pay the instalment under direct estimation |
| `file-modelo-131` | `Step` | File and pay the instalment under objective estimation |
| `modelo-130` | `FormOrFee` | Modelo 130, instalment under direct estimation |
| `modelo-131` | `FormOrFee` | Modelo 131, instalment under objective estimation |
| `online` | `Channel` | Online |
| `direct-estimation` | `Requirement` | Net income is determined by direct estimation (normal or simplified) |
| `objective-estimation` | `Requirement` | Net income is determined by objective estimation (modules) |

Edges:

- `income-tax-instalment` `competence_of` → `aeat`
- `income-tax-instalment` `regulated_by` → `rd-439-2007-art-109`, `rd-439-2007-art-110`, `rd-439-2007-art-111`
- `rd-439-2007-art-109` `part_of` → `rd-439-2007`
- `rd-439-2007-art-110` `part_of` → `rd-439-2007`
- `rd-439-2007-art-111` `part_of` → `rd-439-2007`
- `income-tax-instalment` `has_step` → `file-modelo-130`, `file-modelo-131`
- `file-modelo-130` `requires` → `modelo-130`
- `file-modelo-130` `applies_if` → `direct-estimation`
- `file-modelo-130` `via` → `online`
- `file-modelo-130` `done_at` → `aeat-instalment-services-page`, `aeat-instalment-amount-page`, `aeat-instalment-deadline-page`
- `file-modelo-131` `requires` → `modelo-131`
- `file-modelo-131` `applies_if` → `objective-estimation`
- `file-modelo-131` `done_at` → `aeat-instalment-page`, `aeat-instalment-deadline-page`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The quarterly filing windows cannot be expressed.<br>Percentages, deductions and reductions that set the amount cannot be expressed.<br>The procedure recurs every quarter: recurrence cannot be expressed.<br>The exemption when 70% of the previous year's income had tax withheld (professional, farming, forestry) applies to the whole procedure: Procedure to Requirement is not an allowed pair.<br>Rule changes announced for 1 January 2027 (new exemption, 19% rate, optional calculation by the AEAT without modelo 130) cannot be dated. |

```yaml
procedure: income-tax-instalment
domain: self-employment
coverage: "partial"
missing:
  - "The quarterly filing windows cannot be expressed."
  - "Percentages, deductions and reductions that set the amount cannot be expressed."
  - "The procedure recurs every quarter: recurrence cannot be expressed."
  - "The exemption when 70% of the previous year's income had tax withheld (professional, farming, forestry) applies to the whole procedure: Procedure to Requirement is not an allowed pair."
  - "Rule changes announced for 1 January 2027 (new exemption, 19% rate, optional calculation by the AEAT without modelo 130) cannot be dated."
nodes:
  - {id: income-tax-instalment, type: Procedure}
  - {id: aeat, type: Agency}
  - {id: rd-439-2007-art-109, type: Article}
  - {id: rd-439-2007, type: Norm}
  - {id: rd-439-2007-art-110, type: Article}
  - {id: rd-439-2007-art-111, type: Article}
  - {id: aeat-instalment-page, type: OfficialPage}
  - {id: aeat-instalment-deadline-page, type: OfficialPage}
  - {id: aeat-instalment-amount-page, type: OfficialPage}
  - {id: aeat-instalment-services-page, type: OfficialPage}
  - {id: file-modelo-130, type: Step}
  - {id: file-modelo-131, type: Step}
  - {id: modelo-130, type: FormOrFee}
  - {id: modelo-131, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: direct-estimation, type: Requirement}
  - {id: objective-estimation, type: Requirement}
edges:
  - {from: income-tax-instalment, relation: competence_of, to: aeat}
  - {from: income-tax-instalment, relation: regulated_by, to: rd-439-2007-art-109}
  - {from: rd-439-2007-art-109, relation: part_of, to: rd-439-2007}
  - {from: income-tax-instalment, relation: regulated_by, to: rd-439-2007-art-110}
  - {from: rd-439-2007-art-110, relation: part_of, to: rd-439-2007}
  - {from: income-tax-instalment, relation: regulated_by, to: rd-439-2007-art-111}
  - {from: rd-439-2007-art-111, relation: part_of, to: rd-439-2007}
  - {from: income-tax-instalment, relation: has_step, to: file-modelo-130}
  - {from: file-modelo-130, relation: requires, to: modelo-130}
  - {from: file-modelo-130, relation: applies_if, to: direct-estimation}
  - {from: file-modelo-130, relation: via, to: online}
  - {from: file-modelo-130, relation: done_at, to: aeat-instalment-services-page}
  - {from: file-modelo-130, relation: done_at, to: aeat-instalment-amount-page}
  - {from: file-modelo-130, relation: done_at, to: aeat-instalment-deadline-page}
  - {from: income-tax-instalment, relation: has_step, to: file-modelo-131}
  - {from: file-modelo-131, relation: requires, to: modelo-131}
  - {from: file-modelo-131, relation: applies_if, to: objective-estimation}
  - {from: file-modelo-131, relation: done_at, to: aeat-instalment-page}
  - {from: file-modelo-131, relation: done_at, to: aeat-instalment-deadline-page}
```

### Cessation-of-activity benefit for the self-employed (*Prestación por cese de actividad de los trabajadores autónomos*)

Monthly benefit for self-employed people who stop for legally listed, involuntary causes, after at least 12 months of cessation contributions. Claimed from the mutua up to the last day of the month following the cessation; late claims lose days of benefit.

- **Competent agency:** Mutua colaboradora con la Seguridad Social (Instituto Social de la Marina for sea workers it covers); not SEPE for new claims since June 2019
- **Regulating norm:** [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social), art. 330](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social), art. 331](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social), art. 332](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social), art. 337](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social), art. 338](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social), art. 346](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Official page:** [Guía de Trabajo Autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia)
- **Official page:** [Cese de la actividad (SEPE)](https://www.sepe.es/HomeSepe/autonomos/cese-actividad)

| Node | Type | What it is |
|---|---|---|
| `self-employed-cessation-benefit` | `Procedure` | Cessation-of-activity benefit for the self-employed |
| `mutua-colaboradora` | `Agency` | Mutua colaboradora con la Seguridad Social (mutual insurer collaborating with Social Security) |
| `rdl-8-2015-art-330` | `Article` | Conditions for the right |
| `rdl-8-2015` | `Norm` | [Real Decreto Legislativo 8/2015, de 30 de octubre (texto refundido de la Ley General de la Seguridad Social)](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724) |
| `rdl-8-2015-art-331` | `Article` | Legal situations of cessation |
| `rdl-8-2015-art-332` | `Article` | Proof of the cessation situation |
| `rdl-8-2015-art-337` | `Article` | Claim, deadline and start of the right |
| `rdl-8-2015-art-338` | `Article` | Duration of the benefit |
| `rdl-8-2015-art-346` | `Article` | Managing body |
| `importass-self-employed-guide-page` | `OfficialPage` | [Guía de Trabajo Autónomo](https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/Trabajo+Autonomo/guia) |
| `sepe-cessation-page` | `OfficialPage` | [Cese de la actividad (SEPE)](https://www.sepe.es/HomeSepe/autonomos/cese-actividad) |
| `settle-outstanding-contributions` | `Step` | Pay overdue contributions within 30 days when invited to |
| `claim-cessation-benefit` | `Step` | Claim the benefit from the mutua, proving the cessation situation |
| `sign-activity-agreement` | `Step` | Sign the activity agreement and be available for the return-to-work activities |
| `sworn-cessation-declaration` | `Document` | Sworn declaration stating the cause and effective date of the cessation |
| `cessation-evidence` | `Document` | Documents proving the cause of cessation |
| `contributions-overdue` | `Requirement` | Social Security contributions are unpaid at the cessation date |
| `self-employed-deregistration` | `Procedure` | Deregistration as self-employed |

Edges:

- `self-employed-cessation-benefit` `competence_of` → `mutua-colaboradora`
- `self-employed-cessation-benefit` `regulated_by` → `rdl-8-2015-art-330`, `rdl-8-2015-art-331`, `rdl-8-2015-art-332`, `rdl-8-2015-art-337`, `rdl-8-2015-art-338`, `rdl-8-2015-art-346`
- `rdl-8-2015-art-330` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-331` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-332` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-337` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-338` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-346` `part_of` → `rdl-8-2015`
- `self-employed-cessation-benefit` `has_step` → `settle-outstanding-contributions`, `claim-cessation-benefit`, `sign-activity-agreement`
- `settle-outstanding-contributions` `applies_if` → `contributions-overdue`
- `settle-outstanding-contributions` `done_at` → `importass-self-employed-guide-page`
- `claim-cessation-benefit` `requires` → `sworn-cessation-declaration`, `cessation-evidence`
- `claim-cessation-benefit` `done_at` → `importass-self-employed-guide-page`, `sepe-cessation-page`
- `sign-activity-agreement` `done_at` → `importass-self-employed-guide-page`
- `self-employed-cessation-benefit` `requires` → `self-employed-deregistration`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The claim deadline and the loss of days for late claims cannot be expressed.<br>Entitlement conditions (contribution months, legal cause, not voluntary, below retirement age) apply to the whole procedure: Procedure to Requirement is not an allowed pair.<br>Supporting evidence differs by cause of cessation: alternatives between documents cannot be expressed.<br>Deregistration is a prerequisite only for some causes (not for partial or reduced-activity cessation): a conditional requires between procedures cannot be expressed.<br>The amount and the 4 to 24 month duration cannot be expressed.<br>The mutua that manages the claim is a private association: an Agency stands for a public body, so its private nature cannot be expressed.<br>Seafarers have their claim handled by the Instituto Social de la Marina; a condition on competence_of cannot be expressed. |

```yaml
procedure: self-employed-cessation-benefit
domain: self-employment
coverage: "partial"
missing:
  - "The claim deadline and the loss of days for late claims cannot be expressed."
  - "Entitlement conditions (contribution months, legal cause, not voluntary, below retirement age) apply to the whole procedure: Procedure to Requirement is not an allowed pair."
  - "Supporting evidence differs by cause of cessation: alternatives between documents cannot be expressed."
  - "Deregistration is a prerequisite only for some causes (not for partial or reduced-activity cessation): a conditional requires between procedures cannot be expressed."
  - "The amount and the 4 to 24 month duration cannot be expressed."
  - "The mutua that manages the claim is a private association: an Agency stands for a public body, so its private nature cannot be expressed."
  - "Seafarers have their claim handled by the Instituto Social de la Marina; a condition on competence_of cannot be expressed."
nodes:
  - {id: self-employed-cessation-benefit, type: Procedure}
  - {id: mutua-colaboradora, type: Agency}
  - {id: rdl-8-2015-art-330, type: Article}
  - {id: rdl-8-2015, type: Norm}
  - {id: rdl-8-2015-art-331, type: Article}
  - {id: rdl-8-2015-art-332, type: Article}
  - {id: rdl-8-2015-art-337, type: Article}
  - {id: rdl-8-2015-art-338, type: Article}
  - {id: rdl-8-2015-art-346, type: Article}
  - {id: importass-self-employed-guide-page, type: OfficialPage}
  - {id: sepe-cessation-page, type: OfficialPage}
  - {id: settle-outstanding-contributions, type: Step}
  - {id: claim-cessation-benefit, type: Step}
  - {id: sign-activity-agreement, type: Step}
  - {id: sworn-cessation-declaration, type: Document}
  - {id: cessation-evidence, type: Document}
  - {id: contributions-overdue, type: Requirement}
  - {id: self-employed-deregistration, type: Procedure}
edges:
  - {from: self-employed-cessation-benefit, relation: competence_of, to: mutua-colaboradora}
  - {from: self-employed-cessation-benefit, relation: regulated_by, to: rdl-8-2015-art-330}
  - {from: rdl-8-2015-art-330, relation: part_of, to: rdl-8-2015}
  - {from: self-employed-cessation-benefit, relation: regulated_by, to: rdl-8-2015-art-331}
  - {from: rdl-8-2015-art-331, relation: part_of, to: rdl-8-2015}
  - {from: self-employed-cessation-benefit, relation: regulated_by, to: rdl-8-2015-art-332}
  - {from: rdl-8-2015-art-332, relation: part_of, to: rdl-8-2015}
  - {from: self-employed-cessation-benefit, relation: regulated_by, to: rdl-8-2015-art-337}
  - {from: rdl-8-2015-art-337, relation: part_of, to: rdl-8-2015}
  - {from: self-employed-cessation-benefit, relation: regulated_by, to: rdl-8-2015-art-338}
  - {from: rdl-8-2015-art-338, relation: part_of, to: rdl-8-2015}
  - {from: self-employed-cessation-benefit, relation: regulated_by, to: rdl-8-2015-art-346}
  - {from: rdl-8-2015-art-346, relation: part_of, to: rdl-8-2015}
  - {from: self-employed-cessation-benefit, relation: has_step, to: settle-outstanding-contributions}
  - {from: settle-outstanding-contributions, relation: applies_if, to: contributions-overdue}
  - {from: settle-outstanding-contributions, relation: done_at, to: importass-self-employed-guide-page}
  - {from: self-employed-cessation-benefit, relation: has_step, to: claim-cessation-benefit}
  - {from: claim-cessation-benefit, relation: requires, to: sworn-cessation-declaration}
  - {from: claim-cessation-benefit, relation: requires, to: cessation-evidence}
  - {from: claim-cessation-benefit, relation: done_at, to: importass-self-employed-guide-page}
  - {from: claim-cessation-benefit, relation: done_at, to: sepe-cessation-page}
  - {from: self-employed-cessation-benefit, relation: has_step, to: sign-activity-agreement}
  - {from: sign-activity-agreement, relation: done_at, to: importass-self-employed-guide-page}
  - {from: self-employed-cessation-benefit, relation: requires, to: self-employed-deregistration}
```

## Vehicles

### Transfer of a used car between private persons (*Cambio de titularidad de un vehículo (compraventa entre particulares)*)

A private sale of a registered vehicle: contract, transfer tax paid by the buyer to the autonomous community (self-assessment within 30 working days), seller's notice of the sale to Traffic within 10 days and buyer's request for a new registration certificate within 30 days. The vehicle cannot be transferred while temporarily deregistered, with unpaid fines or with last year's municipal vehicle tax unpaid.

- **Competent agency:** Dirección General de Tráfico (DGT), Spain's traffic authority
- **Regulating norm:** [Real Decreto 2822/1998, Reglamento General de Vehículos, art. 32](https://www.boe.es/buscar/act.php?id=BOE-A-1999-1826)
- **Regulating norm:** [Real Decreto Legislativo 1/1993, Impuesto sobre Transmisiones Patrimoniales, art. 7, 8, 11](https://www.boe.es/buscar/act.php?id=BOE-A-1993-25359)
- **Regulating norm:** [Real Decreto 828/1995, Reglamento del Impuesto sobre Transmisiones Patrimoniales, art. 102](https://www.boe.es/buscar/act.php?id=BOE-A-1995-15071)
- **Regulating norm:** [Real Decreto Legislativo 2/2004, Ley Reguladora de las Haciendas Locales, art. 99](https://www.boe.es/buscar/act.php?id=BOE-A-2004-4214)
- **Official page:** [DGT: Comprar un vehículo de segunda mano](https://www.dgt.es/nuestros-servicios/tu-vehiculo/vas-a-comprar-o-vender-un-vehiculo-de-segunda-mano/comprar-un-vehiculo-de-segunda-mano/)
- **Official page:** [DGT: Vender un vehículo de segunda mano](https://www.dgt.es/nuestros-servicios/tu-vehiculo/vas-a-comprar-o-vender-un-vehiculo-de-segunda-mano/vender-un-vehiculo-de-segunda-mano/)

| Node | Type | What it is |
|---|---|---|
| `used-car-transfer` | `Procedure` | Transfer of a used car between private persons |
| `dgt` | `Agency` | Dirección General de Tráfico |
| `buying-or-selling-used-vehicle` | `LifeEvent` | Buying or selling a second-hand vehicle |
| `rd-2822-1998-art-32` | `Article` | Notification and processing of a vehicle transfer |
| `rd-2822-1998` | `Norm` | [Real Decreto 2822/1998, Reglamento General de Vehículos](https://www.boe.es/buscar/act.php?id=BOE-A-1999-1826) |
| `rdleg-1-1993-art-7` | `Article` | Onerous transfers subject to the transfer tax |
| `rdleg-1-1993` | `Norm` | [Real Decreto Legislativo 1/1993, Impuesto sobre Transmisiones Patrimoniales](https://www.boe.es/buscar/act.php?id=BOE-A-1993-25359) |
| `rdleg-1-1993-art-8` | `Article` | The acquirer is the taxpayer |
| `rdleg-1-1993-art-11` | `Article` | Rate set by the autonomous community, 4% for movable goods by default |
| `rd-828-1995-art-102` | `Article` | Deadline for the transfer tax self-assessment |
| `rd-828-1995` | `Norm` | [Real Decreto 828/1995, Reglamento del Impuesto sobre Transmisiones Patrimoniales](https://www.boe.es/buscar/act.php?id=BOE-A-1995-15071) |
| `rdleg-2-2004-art-99` | `Article` | Municipal vehicle tax must be paid before the change of owner |
| `rdleg-2-2004` | `Norm` | [Real Decreto Legislativo 2/2004, Ley Reguladora de las Haciendas Locales](https://www.boe.es/buscar/act.php?id=BOE-A-2004-4214) |
| `check-vehicle` | `Step` | Check with a vehicle report that it is transferable and free of charges |
| `online` | `Channel` | Online |
| `by-phone` | `Channel` | By phone |
| `in-person` | `Channel` | In person |
| `dgt-buy-used` | `OfficialPage` | [DGT: Comprar un vehículo de segunda mano](https://www.dgt.es/nuestros-servicios/tu-vehiculo/vas-a-comprar-o-vender-un-vehiculo-de-segunda-mano/comprar-un-vehiculo-de-segunda-mano/) |
| `cancel-retention-of-title` | `Step` | Cancel the retention of title in the Movable Goods Register or obtain the lender's consent |
| `title-cancellation-proof` | `Document` | Cancellation of the retention of title or lender's consent |
| `retention-of-title-registered` | `Requirement` | A retention of title is registered on the vehicle |
| `reinstate-vehicle` | `Step` | Seller puts the vehicle back into registered status |
| `vehicle-temporarily-deregistered` | `Requirement` | The vehicle is temporarily deregistered |
| `dgt-sell-used` | `OfficialPage` | [DGT: Vender un vehículo de segunda mano](https://www.dgt.es/nuestros-servicios/tu-vehiculo/vas-a-comprar-o-vender-un-vehiculo-de-segunda-mano/vender-un-vehiculo-de-segunda-mano/) |
| `sign-sale-contract` | `Step` | Sign the sale contract with both parties' data, vehicle, price, date and time |
| `dni` | `Document` | Identity document (DNI, NIE or equivalent) |
| `pay-transfer-tax` | `Step` | Buyer self-assesses and pays the transfer tax (or shows exemption) in the autonomous community |
| `modelo-620` | `FormOrFee` | Transfer tax self-assessment (modelo 620 or 621, depending on the region) |
| `sale-contract` | `Document` | Sale contract |
| `notify-sale` | `Step` | Seller notifies the sale to Traffic |
| `vehicle-registration-certificate` | `Document` | Vehicle registration certificate (permiso de circulación) |
| `municipal-tax-proof` | `Document` | Proof of payment or exemption of the municipal vehicle tax (IVTM) |
| `dgt-fee-4-1` | `FormOrFee` | DGT fee 4.1 (sale notice) |
| `request-title-change` | `Step` | Buyer requests the change of owner and a new registration certificate |
| `title-change-application` | `FormOrFee` | Official application for change of owner |
| `itv-card` | `Document` | Technical inspection card with a valid inspection |
| `transfer-tax-proof` | `Document` | Stamped transfer tax self-assessment or proof of exemption |
| `dgt-fee-1-5` | `FormOrFee` | DGT fee 1.5 (1.2 for mopeds) |

Edges:

- `used-car-transfer` `competence_of` → `dgt`
- `buying-or-selling-used-vehicle` `involves` → `used-car-transfer`
- `used-car-transfer` `regulated_by` → `rd-2822-1998-art-32`, `rdleg-1-1993-art-7`, `rdleg-1-1993-art-8`, `rdleg-1-1993-art-11`, `rd-828-1995-art-102`, `rdleg-2-2004-art-99`
- `rd-2822-1998-art-32` `part_of` → `rd-2822-1998`
- `rdleg-1-1993-art-7` `part_of` → `rdleg-1-1993`
- `rdleg-1-1993-art-8` `part_of` → `rdleg-1-1993`
- `rdleg-1-1993-art-11` `part_of` → `rdleg-1-1993`
- `rd-828-1995-art-102` `part_of` → `rd-828-1995`
- `rdleg-2-2004-art-99` `part_of` → `rdleg-2-2004`
- `used-car-transfer` `has_step` → `check-vehicle`, `cancel-retention-of-title`, `reinstate-vehicle`, `sign-sale-contract`, `pay-transfer-tax`, `notify-sale`, `request-title-change`
- `check-vehicle` `via` → `online`, `by-phone`, `in-person`
- `check-vehicle` `done_at` → `dgt-buy-used`
- `cancel-retention-of-title` `requires` → `title-cancellation-proof`
- `cancel-retention-of-title` `applies_if` → `retention-of-title-registered`
- `cancel-retention-of-title` `done_at` → `dgt-buy-used`
- `reinstate-vehicle` `applies_if` → `vehicle-temporarily-deregistered`
- `reinstate-vehicle` `done_at` → `dgt-sell-used`
- `check-vehicle` `precedes` → `sign-sale-contract`
- `sign-sale-contract` `requires` → `dni`
- `sign-sale-contract` `done_at` → `dgt-buy-used`
- `sign-sale-contract` `precedes` → `pay-transfer-tax`, `notify-sale`
- `pay-transfer-tax` `requires` → `modelo-620`, `sale-contract`
- `pay-transfer-tax` `via` → `online`
- `pay-transfer-tax` `done_at` → `dgt-buy-used`
- `reinstate-vehicle` `precedes` → `notify-sale`, `request-title-change`
- `notify-sale` `requires` → `dni`, `vehicle-registration-certificate`, `sale-contract`, `municipal-tax-proof`, `dgt-fee-4-1`
- `notify-sale` `via` → `online`, `in-person`
- `notify-sale` `done_at` → `dgt-sell-used`
- `pay-transfer-tax` `precedes` → `request-title-change`
- `cancel-retention-of-title` `precedes` → `request-title-change`
- `request-title-change` `requires` → `title-change-application`, `dni`, `sale-contract`, `itv-card`, `transfer-tax-proof`, `dgt-fee-1-5`
- `request-title-change` `via` → `online`, `in-person`
- `request-title-change` `done_at` → `dgt-buy-used`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Deadlines (seller notice 10 days, buyer request 30 days, transfer tax 30 working days) cannot be expressed.<br>The transfer tax is administered by the buyer's autonomous community, not DGT; Step to Agency is not an allowed pair.<br>The tax rate depends on the autonomous community (4% only where none is set), and so does the form (modelo 620 or 621).<br>Unpaid fines, unpaid municipal tax, seizures and seals block or limit the whole transfer; Procedure to Requirement is not an allowed pair.<br>Seller and buyer may apply jointly, which merges the notice and the request and removes the need for proof of the sale; this alternative cannot be expressed.<br>The buyer must add proof of the municipal vehicle tax only if the seller did not notify the sale; a condition on a required document (Document to Requirement) is not an allowed pair.<br>The contract produced by the signing step and reused later cannot be expressed as an output.<br>Proof about the registration tax is also required when the vehicle changes hands within four years of an exempt or non-taxed first registration; this time condition on a document cannot be expressed.<br>Fee amounts cannot be expressed. |

```yaml
procedure: used-car-transfer
domain: vehicles
coverage: "partial"
missing:
  - "Deadlines (seller notice 10 days, buyer request 30 days, transfer tax 30 working days) cannot be expressed."
  - "The transfer tax is administered by the buyer's autonomous community, not DGT; Step to Agency is not an allowed pair."
  - "The tax rate depends on the autonomous community (4% only where none is set), and so does the form (modelo 620 or 621)."
  - "Unpaid fines, unpaid municipal tax, seizures and seals block or limit the whole transfer; Procedure to Requirement is not an allowed pair."
  - "Seller and buyer may apply jointly, which merges the notice and the request and removes the need for proof of the sale; this alternative cannot be expressed."
  - "The buyer must add proof of the municipal vehicle tax only if the seller did not notify the sale; a condition on a required document (Document to Requirement) is not an allowed pair."
  - "The contract produced by the signing step and reused later cannot be expressed as an output."
  - "Proof about the registration tax is also required when the vehicle changes hands within four years of an exempt or non-taxed first registration; this time condition on a document cannot be expressed."
  - "Fee amounts cannot be expressed."
nodes:
  - {id: used-car-transfer, type: Procedure}
  - {id: dgt, type: Agency}
  - {id: buying-or-selling-used-vehicle, type: LifeEvent}
  - {id: rd-2822-1998-art-32, type: Article}
  - {id: rd-2822-1998, type: Norm}
  - {id: rdleg-1-1993-art-7, type: Article}
  - {id: rdleg-1-1993, type: Norm}
  - {id: rdleg-1-1993-art-8, type: Article}
  - {id: rdleg-1-1993-art-11, type: Article}
  - {id: rd-828-1995-art-102, type: Article}
  - {id: rd-828-1995, type: Norm}
  - {id: rdleg-2-2004-art-99, type: Article}
  - {id: rdleg-2-2004, type: Norm}
  - {id: check-vehicle, type: Step}
  - {id: online, type: Channel}
  - {id: by-phone, type: Channel}
  - {id: in-person, type: Channel}
  - {id: dgt-buy-used, type: OfficialPage}
  - {id: cancel-retention-of-title, type: Step}
  - {id: title-cancellation-proof, type: Document}
  - {id: retention-of-title-registered, type: Requirement}
  - {id: reinstate-vehicle, type: Step}
  - {id: vehicle-temporarily-deregistered, type: Requirement}
  - {id: dgt-sell-used, type: OfficialPage}
  - {id: sign-sale-contract, type: Step}
  - {id: dni, type: Document}
  - {id: pay-transfer-tax, type: Step}
  - {id: modelo-620, type: FormOrFee}
  - {id: sale-contract, type: Document}
  - {id: notify-sale, type: Step}
  - {id: vehicle-registration-certificate, type: Document}
  - {id: municipal-tax-proof, type: Document}
  - {id: dgt-fee-4-1, type: FormOrFee}
  - {id: request-title-change, type: Step}
  - {id: title-change-application, type: FormOrFee}
  - {id: itv-card, type: Document}
  - {id: transfer-tax-proof, type: Document}
  - {id: dgt-fee-1-5, type: FormOrFee}
edges:
  - {from: used-car-transfer, relation: competence_of, to: dgt}
  - {from: buying-or-selling-used-vehicle, relation: involves, to: used-car-transfer}
  - {from: used-car-transfer, relation: regulated_by, to: rd-2822-1998-art-32}
  - {from: rd-2822-1998-art-32, relation: part_of, to: rd-2822-1998}
  - {from: used-car-transfer, relation: regulated_by, to: rdleg-1-1993-art-7}
  - {from: rdleg-1-1993-art-7, relation: part_of, to: rdleg-1-1993}
  - {from: used-car-transfer, relation: regulated_by, to: rdleg-1-1993-art-8}
  - {from: rdleg-1-1993-art-8, relation: part_of, to: rdleg-1-1993}
  - {from: used-car-transfer, relation: regulated_by, to: rdleg-1-1993-art-11}
  - {from: rdleg-1-1993-art-11, relation: part_of, to: rdleg-1-1993}
  - {from: used-car-transfer, relation: regulated_by, to: rd-828-1995-art-102}
  - {from: rd-828-1995-art-102, relation: part_of, to: rd-828-1995}
  - {from: used-car-transfer, relation: regulated_by, to: rdleg-2-2004-art-99}
  - {from: rdleg-2-2004-art-99, relation: part_of, to: rdleg-2-2004}
  - {from: used-car-transfer, relation: has_step, to: check-vehicle}
  - {from: check-vehicle, relation: via, to: online}
  - {from: check-vehicle, relation: via, to: by-phone}
  - {from: check-vehicle, relation: via, to: in-person}
  - {from: check-vehicle, relation: done_at, to: dgt-buy-used}
  - {from: used-car-transfer, relation: has_step, to: cancel-retention-of-title}
  - {from: cancel-retention-of-title, relation: requires, to: title-cancellation-proof}
  - {from: cancel-retention-of-title, relation: applies_if, to: retention-of-title-registered}
  - {from: cancel-retention-of-title, relation: done_at, to: dgt-buy-used}
  - {from: used-car-transfer, relation: has_step, to: reinstate-vehicle}
  - {from: reinstate-vehicle, relation: applies_if, to: vehicle-temporarily-deregistered}
  - {from: reinstate-vehicle, relation: done_at, to: dgt-sell-used}
  - {from: used-car-transfer, relation: has_step, to: sign-sale-contract}
  - {from: check-vehicle, relation: precedes, to: sign-sale-contract}
  - {from: sign-sale-contract, relation: requires, to: dni}
  - {from: sign-sale-contract, relation: done_at, to: dgt-buy-used}
  - {from: used-car-transfer, relation: has_step, to: pay-transfer-tax}
  - {from: sign-sale-contract, relation: precedes, to: pay-transfer-tax}
  - {from: pay-transfer-tax, relation: requires, to: modelo-620}
  - {from: pay-transfer-tax, relation: requires, to: sale-contract}
  - {from: pay-transfer-tax, relation: via, to: online}
  - {from: pay-transfer-tax, relation: done_at, to: dgt-buy-used}
  - {from: used-car-transfer, relation: has_step, to: notify-sale}
  - {from: sign-sale-contract, relation: precedes, to: notify-sale}
  - {from: reinstate-vehicle, relation: precedes, to: notify-sale}
  - {from: notify-sale, relation: requires, to: dni}
  - {from: notify-sale, relation: requires, to: vehicle-registration-certificate}
  - {from: notify-sale, relation: requires, to: sale-contract}
  - {from: notify-sale, relation: requires, to: municipal-tax-proof}
  - {from: notify-sale, relation: requires, to: dgt-fee-4-1}
  - {from: notify-sale, relation: via, to: online}
  - {from: notify-sale, relation: via, to: in-person}
  - {from: notify-sale, relation: done_at, to: dgt-sell-used}
  - {from: used-car-transfer, relation: has_step, to: request-title-change}
  - {from: pay-transfer-tax, relation: precedes, to: request-title-change}
  - {from: reinstate-vehicle, relation: precedes, to: request-title-change}
  - {from: cancel-retention-of-title, relation: precedes, to: request-title-change}
  - {from: request-title-change, relation: requires, to: title-change-application}
  - {from: request-title-change, relation: requires, to: dni}
  - {from: request-title-change, relation: requires, to: sale-contract}
  - {from: request-title-change, relation: requires, to: itv-card}
  - {from: request-title-change, relation: requires, to: transfer-tax-proof}
  - {from: request-title-change, relation: requires, to: dgt-fee-1-5}
  - {from: request-title-change, relation: via, to: online}
  - {from: request-title-change, relation: via, to: in-person}
  - {from: request-title-change, relation: done_at, to: dgt-buy-used}
```

### Registration of a new vehicle (*Matriculación de un vehículo nuevo*)

A new vehicle must be registered and carry plates before being driven. The buyer (or usually the dealer) pays the municipal vehicle tax and the registration tax, applies to Traffic, has plates made and takes out compulsory insurance.

- **Competent agency:** Dirección General de Tráfico (DGT), Spain's traffic authority
- **Regulating norm:** [Real Decreto 2822/1998, Reglamento General de Vehículos, art. 25, 28](https://www.boe.es/buscar/act.php?id=BOE-A-1999-1826)
- **Regulating norm:** [Real Decreto Legislativo 2/2004, Ley Reguladora de las Haciendas Locales, art. 99](https://www.boe.es/buscar/act.php?id=BOE-A-2004-4214)
- **Regulating norm:** [Ley 38/1992, de Impuestos Especiales, art. 65, 71](https://www.boe.es/buscar/act.php?id=BOE-A-1992-28741)
- **Official page:** [DGT: Matricular un vehículo nuevo](https://www.dgt.es/nuestros-servicios/tu-vehiculo/matricular-un-vehiculo/matricular-un-vehiculo-nuevo/)

| Node | Type | What it is |
|---|---|---|
| `new-vehicle-registration` | `Procedure` | Registration of a new vehicle |
| `dgt` | `Agency` | Dirección General de Tráfico |
| `buying-new-vehicle` | `LifeEvent` | Buying a new vehicle |
| `rd-2822-1998-art-25` | `Article` | Obligation to register vehicles |
| `rd-2822-1998` | `Norm` | [Real Decreto 2822/1998, Reglamento General de Vehículos](https://www.boe.es/buscar/act.php?id=BOE-A-1999-1826) |
| `rd-2822-1998-art-28` | `Article` | Application for registration and registration certificate |
| `rdleg-2-2004-art-99` | `Article` | Proof of municipal vehicle tax before registration |
| `rdleg-2-2004` | `Norm` | [Real Decreto Legislativo 2/2004, Ley Reguladora de las Haciendas Locales](https://www.boe.es/buscar/act.php?id=BOE-A-2004-4214) |
| `law-38-1992-art-65` | `Article` | First registration is subject to the registration tax |
| `law-38-1992` | `Norm` | [Ley 38/1992, de Impuestos Especiales](https://www.boe.es/buscar/act.php?id=BOE-A-1992-28741) |
| `law-38-1992-art-71` | `Article` | Self-assessment and proof of the registration tax before registration |
| `collect-vehicle-documents` | `Step` | Acquire the vehicle and keep its inspection card or invoice |
| `dgt-register-new` | `OfficialPage` | [DGT: Matricular un vehículo nuevo](https://www.dgt.es/nuestros-servicios/tu-vehiculo/matricular-un-vehiculo/matricular-un-vehiculo-nuevo/) |
| `pay-municipal-vehicle-tax` | `Step` | Pay or show exemption from the municipal vehicle tax |
| `municipal-tax-self-assessment` | `FormOrFee` | Municipal vehicle tax (IVTM) payment |
| `pay-registration-tax` | `Step` | Self-assess or show exemption from the registration tax |
| `modelo-576` | `FormOrFee` | Registration tax form (modelo 576, 06 or 05) |
| `vehicle-not-a-trailer` | `Requirement` | The vehicle is not a trailer |
| `register-agricultural-machinery` | `Step` | Enter the vehicle in the regional agricultural machinery register |
| `vehicle-is-agricultural` | `Requirement` | The vehicle is agricultural |
| `request-registration` | `Step` | Apply to Traffic for registration and the registration certificate |
| `registration-application` | `FormOrFee` | Official registration application |
| `dni` | `Document` | Identity document (DNI, NIE or equivalent) |
| `itv-card` | `Document` | Electronic or paper technical inspection card |
| `municipal-tax-proof` | `Document` | Proof of payment or exemption of the municipal vehicle tax (IVTM) |
| `registration-tax-proof` | `Document` | Proof of payment, exemption or non-liability for the registration tax |
| `dgt-fee-1-1` | `FormOrFee` | DGT fee 1.1 (1.2 for mopeds) |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `fit-number-plates` | `Step` | Have plates made at an authorised centre with the original documentation |
| `vehicle-registration-certificate` | `Document` | Vehicle registration certificate (permiso de circulación) |
| `take-out-insurance` | `Step` | Take out compulsory insurance before driving |

Edges:

- `new-vehicle-registration` `competence_of` → `dgt`
- `buying-new-vehicle` `involves` → `new-vehicle-registration`
- `new-vehicle-registration` `regulated_by` → `rd-2822-1998-art-25`, `rd-2822-1998-art-28`, `rdleg-2-2004-art-99`, `law-38-1992-art-65`, `law-38-1992-art-71`
- `rd-2822-1998-art-25` `part_of` → `rd-2822-1998`
- `rd-2822-1998-art-28` `part_of` → `rd-2822-1998`
- `rdleg-2-2004-art-99` `part_of` → `rdleg-2-2004`
- `law-38-1992-art-65` `part_of` → `law-38-1992`
- `law-38-1992-art-71` `part_of` → `law-38-1992`
- `new-vehicle-registration` `has_step` → `collect-vehicle-documents`, `pay-municipal-vehicle-tax`, `pay-registration-tax`, `register-agricultural-machinery`, `request-registration`, `fit-number-plates`, `take-out-insurance`
- `collect-vehicle-documents` `done_at` → `dgt-register-new`
- `collect-vehicle-documents` `precedes` → `pay-municipal-vehicle-tax`, `pay-registration-tax`
- `pay-municipal-vehicle-tax` `requires` → `municipal-tax-self-assessment`
- `pay-municipal-vehicle-tax` `done_at` → `dgt-register-new`
- `pay-registration-tax` `requires` → `modelo-576`
- `pay-registration-tax` `applies_if` → `vehicle-not-a-trailer`
- `pay-registration-tax` `done_at` → `dgt-register-new`
- `register-agricultural-machinery` `applies_if` → `vehicle-is-agricultural`
- `register-agricultural-machinery` `done_at` → `dgt-register-new`
- `pay-municipal-vehicle-tax` `precedes` → `request-registration`
- `pay-registration-tax` `precedes` → `request-registration`
- `register-agricultural-machinery` `precedes` → `request-registration`
- `request-registration` `requires` → `registration-application`, `dni`, `itv-card`, `municipal-tax-proof`, `registration-tax-proof`, `dgt-fee-1-1`
- `request-registration` `via` → `online`, `in-person`
- `request-registration` `done_at` → `dgt-register-new`
- `request-registration` `precedes` → `fit-number-plates`, `take-out-insurance`
- `fit-number-plates` `requires` → `vehicle-registration-certificate`, `dni`
- `fit-number-plates` `via` → `in-person`
- `fit-number-plates` `done_at` → `dgt-register-new`
- `take-out-insurance` `done_at` → `dgt-register-new`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The dealer usually registers the vehicle instead of the owner; who performs a step cannot be expressed.<br>The registration tax is handled by the tax agency (or the Basque or Navarre treasury); Step to Agency is not an allowed pair.<br>Modelo 576, 06 and 05 are alternatives depending on the case, and the applicable condition for each cannot be expressed.<br>The many vehicle categories outside the registration tax or exempt from it are exclusions on a step; a negated condition cannot be expressed.<br>The registration certificate and plate number issued by the procedure cannot be expressed as outputs.<br>Trailers up to 750 kg and personal mobility vehicles need no registration; a condition on the whole procedure (Procedure to Requirement) is not an allowed pair.<br>Fee and tax amounts cannot be expressed. |

```yaml
procedure: new-vehicle-registration
domain: vehicles
coverage: "partial"
missing:
  - "The dealer usually registers the vehicle instead of the owner; who performs a step cannot be expressed."
  - "The registration tax is handled by the tax agency (or the Basque or Navarre treasury); Step to Agency is not an allowed pair."
  - "Modelo 576, 06 and 05 are alternatives depending on the case, and the applicable condition for each cannot be expressed."
  - "The many vehicle categories outside the registration tax or exempt from it are exclusions on a step; a negated condition cannot be expressed."
  - "The registration certificate and plate number issued by the procedure cannot be expressed as outputs."
  - "Trailers up to 750 kg and personal mobility vehicles need no registration; a condition on the whole procedure (Procedure to Requirement) is not an allowed pair."
  - "Fee and tax amounts cannot be expressed."
nodes:
  - {id: new-vehicle-registration, type: Procedure}
  - {id: dgt, type: Agency}
  - {id: buying-new-vehicle, type: LifeEvent}
  - {id: rd-2822-1998-art-25, type: Article}
  - {id: rd-2822-1998, type: Norm}
  - {id: rd-2822-1998-art-28, type: Article}
  - {id: rdleg-2-2004-art-99, type: Article}
  - {id: rdleg-2-2004, type: Norm}
  - {id: law-38-1992-art-65, type: Article}
  - {id: law-38-1992, type: Norm}
  - {id: law-38-1992-art-71, type: Article}
  - {id: collect-vehicle-documents, type: Step}
  - {id: dgt-register-new, type: OfficialPage}
  - {id: pay-municipal-vehicle-tax, type: Step}
  - {id: municipal-tax-self-assessment, type: FormOrFee}
  - {id: pay-registration-tax, type: Step}
  - {id: modelo-576, type: FormOrFee}
  - {id: vehicle-not-a-trailer, type: Requirement}
  - {id: register-agricultural-machinery, type: Step}
  - {id: vehicle-is-agricultural, type: Requirement}
  - {id: request-registration, type: Step}
  - {id: registration-application, type: FormOrFee}
  - {id: dni, type: Document}
  - {id: itv-card, type: Document}
  - {id: municipal-tax-proof, type: Document}
  - {id: registration-tax-proof, type: Document}
  - {id: dgt-fee-1-1, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: fit-number-plates, type: Step}
  - {id: vehicle-registration-certificate, type: Document}
  - {id: take-out-insurance, type: Step}
edges:
  - {from: new-vehicle-registration, relation: competence_of, to: dgt}
  - {from: buying-new-vehicle, relation: involves, to: new-vehicle-registration}
  - {from: new-vehicle-registration, relation: regulated_by, to: rd-2822-1998-art-25}
  - {from: rd-2822-1998-art-25, relation: part_of, to: rd-2822-1998}
  - {from: new-vehicle-registration, relation: regulated_by, to: rd-2822-1998-art-28}
  - {from: rd-2822-1998-art-28, relation: part_of, to: rd-2822-1998}
  - {from: new-vehicle-registration, relation: regulated_by, to: rdleg-2-2004-art-99}
  - {from: rdleg-2-2004-art-99, relation: part_of, to: rdleg-2-2004}
  - {from: new-vehicle-registration, relation: regulated_by, to: law-38-1992-art-65}
  - {from: law-38-1992-art-65, relation: part_of, to: law-38-1992}
  - {from: new-vehicle-registration, relation: regulated_by, to: law-38-1992-art-71}
  - {from: law-38-1992-art-71, relation: part_of, to: law-38-1992}
  - {from: new-vehicle-registration, relation: has_step, to: collect-vehicle-documents}
  - {from: collect-vehicle-documents, relation: done_at, to: dgt-register-new}
  - {from: new-vehicle-registration, relation: has_step, to: pay-municipal-vehicle-tax}
  - {from: collect-vehicle-documents, relation: precedes, to: pay-municipal-vehicle-tax}
  - {from: pay-municipal-vehicle-tax, relation: requires, to: municipal-tax-self-assessment}
  - {from: pay-municipal-vehicle-tax, relation: done_at, to: dgt-register-new}
  - {from: new-vehicle-registration, relation: has_step, to: pay-registration-tax}
  - {from: collect-vehicle-documents, relation: precedes, to: pay-registration-tax}
  - {from: pay-registration-tax, relation: requires, to: modelo-576}
  - {from: pay-registration-tax, relation: applies_if, to: vehicle-not-a-trailer}
  - {from: pay-registration-tax, relation: done_at, to: dgt-register-new}
  - {from: new-vehicle-registration, relation: has_step, to: register-agricultural-machinery}
  - {from: register-agricultural-machinery, relation: applies_if, to: vehicle-is-agricultural}
  - {from: register-agricultural-machinery, relation: done_at, to: dgt-register-new}
  - {from: new-vehicle-registration, relation: has_step, to: request-registration}
  - {from: pay-municipal-vehicle-tax, relation: precedes, to: request-registration}
  - {from: pay-registration-tax, relation: precedes, to: request-registration}
  - {from: register-agricultural-machinery, relation: precedes, to: request-registration}
  - {from: request-registration, relation: requires, to: registration-application}
  - {from: request-registration, relation: requires, to: dni}
  - {from: request-registration, relation: requires, to: itv-card}
  - {from: request-registration, relation: requires, to: municipal-tax-proof}
  - {from: request-registration, relation: requires, to: registration-tax-proof}
  - {from: request-registration, relation: requires, to: dgt-fee-1-1}
  - {from: request-registration, relation: via, to: online}
  - {from: request-registration, relation: via, to: in-person}
  - {from: request-registration, relation: done_at, to: dgt-register-new}
  - {from: new-vehicle-registration, relation: has_step, to: fit-number-plates}
  - {from: request-registration, relation: precedes, to: fit-number-plates}
  - {from: fit-number-plates, relation: requires, to: vehicle-registration-certificate}
  - {from: fit-number-plates, relation: requires, to: dni}
  - {from: fit-number-plates, relation: via, to: in-person}
  - {from: fit-number-plates, relation: done_at, to: dgt-register-new}
  - {from: new-vehicle-registration, relation: has_step, to: take-out-insurance}
  - {from: request-registration, relation: precedes, to: take-out-insurance}
  - {from: take-out-insurance, relation: done_at, to: dgt-register-new}
```

### Vehicle deregistration (permanent or temporary) (*Baja de un vehículo (definitiva o temporal)*)

Permanent deregistration is normally done by handing the vehicle to an authorised treatment centre, which destroys it and informs Traffic. Temporary deregistration is requested from Traffic, lasts up to one year and can be extended repeatedly (agricultural vehicles have no time limit); the request for an extension can be made up to 2 months before it ends.

- **Competent agency:** Dirección General de Tráfico (DGT), Spain's traffic authority
- **Regulating norm:** [Real Decreto 2822/1998, Reglamento General de Vehículos, art. 35, 36](https://www.boe.es/buscar/act.php?id=BOE-A-1999-1826)
- **Official page:** [DGT: Baja definitiva](https://www.dgt.es/nuestros-servicios/tu-vehiculo/no-vas-a-usar-tu-vehiculo/baja-definitiva/)
- **Official page:** [DGT: Baja temporal](https://www.dgt.es/nuestros-servicios/tu-vehiculo/no-vas-a-usar-tu-vehiculo/baja-temporal/)

| Node | Type | What it is |
|---|---|---|
| `vehicle-deregistration` | `Procedure` | Vehicle deregistration (permanent or temporary) |
| `dgt` | `Agency` | Dirección General de Tráfico |
| `ceasing-to-use-vehicle` | `LifeEvent` | Scrapping a vehicle or taking it off the road |
| `rd-2822-1998-art-35` | `Article` | Permanent deregistration |
| `rd-2822-1998` | `Norm` | [Real Decreto 2822/1998, Reglamento General de Vehículos](https://www.boe.es/buscar/act.php?id=BOE-A-1999-1826) |
| `rd-2822-1998-art-36` | `Article` | Temporary deregistration |
| `deliver-to-treatment-centre` | `Step` | Take the vehicle to an authorised treatment centre, which processes the permanent deregistration |
| `vehicle-registration-certificate` | `Document` | Vehicle registration certificate (permiso de circulación) |
| `vehicle-end-of-life` | `Requirement` | The vehicle is at the end of its life |
| `in-person` | `Channel` | In person |
| `dgt-final-deregistration` | `OfficialPage` | [DGT: Baja definitiva](https://www.dgt.es/nuestros-servicios/tu-vehiculo/no-vas-a-usar-tu-vehiculo/baja-definitiva/) |
| `attach-death-declaration` | `Step` | Present a sworn statement of the owner's death at the centre |
| `death-declaration` | `Document` | Sworn statement for deregistration due to the owner's death |
| `owner-deceased` | `Requirement` | The registered owner has died |
| `request-nonexistent-vehicle-deregistration` | `Step` | Ask Traffic to deregister a vehicle that no longer physically exists |
| `dgt-fee-4-1` | `FormOrFee` | DGT fee 4.1 |
| `vehicle-no-longer-exists` | `Requirement` | The vehicle no longer exists and has had no inspection or insurance for ten years, or a destruction certificate is provided |
| `online` | `Channel` | Online |
| `request-temporary-deregistration` | `Step` | Request temporary deregistration or its extension from Traffic |
| `dni` | `Document` | Identity document (DNI, NIE or equivalent) |
| `itv-card` | `Document` | Technical inspection card (tarjeta ITV) |
| `municipal-tax-proof` | `Document` | Proof of payment or exemption of the municipal vehicle tax (IVTM) |
| `deregistration-application` | `FormOrFee` | Official deregistration application |
| `temporary-withdrawal-wanted` | `Requirement` | The owner wants to keep the vehicle but not use it for a while |
| `dgt-temporary-deregistration` | `OfficialPage` | [DGT: Baja temporal](https://www.dgt.es/nuestros-servicios/tu-vehiculo/no-vas-a-usar-tu-vehiculo/baja-temporal/) |
| `deregister-agricultural-machinery` | `Step` | Deregister first in the regional agricultural machinery register |
| `vehicle-is-agricultural` | `Requirement` | The vehicle is agricultural |
| `send-receipt-to-insurer` | `Step` | Give the temporary deregistration receipt to the insurer to suspend the policy |
| `temporary-deregistration-receipt` | `Document` | Temporary deregistration receipt |

Edges:

- `vehicle-deregistration` `competence_of` → `dgt`
- `ceasing-to-use-vehicle` `involves` → `vehicle-deregistration`
- `vehicle-deregistration` `regulated_by` → `rd-2822-1998-art-35`, `rd-2822-1998-art-36`
- `rd-2822-1998-art-35` `part_of` → `rd-2822-1998`
- `rd-2822-1998-art-36` `part_of` → `rd-2822-1998`
- `vehicle-deregistration` `has_step` → `deliver-to-treatment-centre`, `attach-death-declaration`, `request-nonexistent-vehicle-deregistration`, `request-temporary-deregistration`, `deregister-agricultural-machinery`, `send-receipt-to-insurer`
- `deliver-to-treatment-centre` `requires` → `vehicle-registration-certificate`
- `deliver-to-treatment-centre` `applies_if` → `vehicle-end-of-life`
- `deliver-to-treatment-centre` `via` → `in-person`
- `deliver-to-treatment-centre` `done_at` → `dgt-final-deregistration`
- `attach-death-declaration` `requires` → `death-declaration`
- `attach-death-declaration` `applies_if` → `owner-deceased`
- `attach-death-declaration` `via` → `in-person`
- `attach-death-declaration` `done_at` → `dgt-final-deregistration`
- `request-nonexistent-vehicle-deregistration` `requires` → `dgt-fee-4-1`
- `request-nonexistent-vehicle-deregistration` `applies_if` → `vehicle-no-longer-exists`
- `request-nonexistent-vehicle-deregistration` `via` → `online`, `in-person`
- `request-nonexistent-vehicle-deregistration` `done_at` → `dgt-final-deregistration`
- `request-temporary-deregistration` `requires` → `dni`, `vehicle-registration-certificate`, `itv-card`, `municipal-tax-proof`, `deregistration-application`, `dgt-fee-4-1`
- `request-temporary-deregistration` `applies_if` → `temporary-withdrawal-wanted`
- `request-temporary-deregistration` `via` → `online`, `in-person`
- `request-temporary-deregistration` `done_at` → `dgt-temporary-deregistration`
- `deregister-agricultural-machinery` `applies_if` → `vehicle-is-agricultural`
- `deregister-agricultural-machinery` `done_at` → `dgt-temporary-deregistration`
- `request-temporary-deregistration` `precedes` → `send-receipt-to-insurer`
- `send-receipt-to-insurer` `requires` → `temporary-deregistration-receipt`
- `send-receipt-to-insurer` `applies_if` → `temporary-withdrawal-wanted`
- `send-receipt-to-insurer` `done_at` → `dgt-temporary-deregistration`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Permanent and temporary deregistration are alternative routes of one procedure; alternatives between steps cannot be expressed.<br>The one-year duration, the extension window and automatic return to registered status cannot be expressed.<br>A judicial or administrative seal blocks any procedure on the vehicle; Procedure to Requirement is not an allowed pair.<br>A sworn statement replaces lost or stolen vehicle documents; alternatives between documents cannot be expressed.<br>The destruction certificate and deregistration receipt produced cannot be expressed as outputs.<br>The authorised treatment centre files the deregistration; a private body as performer of a step cannot be expressed.<br>Fee amounts cannot be expressed. |

```yaml
procedure: vehicle-deregistration
domain: vehicles
coverage: "partial"
missing:
  - "Permanent and temporary deregistration are alternative routes of one procedure; alternatives between steps cannot be expressed."
  - "The one-year duration, the extension window and automatic return to registered status cannot be expressed."
  - "A judicial or administrative seal blocks any procedure on the vehicle; Procedure to Requirement is not an allowed pair."
  - "A sworn statement replaces lost or stolen vehicle documents; alternatives between documents cannot be expressed."
  - "The destruction certificate and deregistration receipt produced cannot be expressed as outputs."
  - "The authorised treatment centre files the deregistration; a private body as performer of a step cannot be expressed."
  - "Fee amounts cannot be expressed."
nodes:
  - {id: vehicle-deregistration, type: Procedure}
  - {id: dgt, type: Agency}
  - {id: ceasing-to-use-vehicle, type: LifeEvent}
  - {id: rd-2822-1998-art-35, type: Article}
  - {id: rd-2822-1998, type: Norm}
  - {id: rd-2822-1998-art-36, type: Article}
  - {id: deliver-to-treatment-centre, type: Step}
  - {id: vehicle-registration-certificate, type: Document}
  - {id: vehicle-end-of-life, type: Requirement}
  - {id: in-person, type: Channel}
  - {id: dgt-final-deregistration, type: OfficialPage}
  - {id: attach-death-declaration, type: Step}
  - {id: death-declaration, type: Document}
  - {id: owner-deceased, type: Requirement}
  - {id: request-nonexistent-vehicle-deregistration, type: Step}
  - {id: dgt-fee-4-1, type: FormOrFee}
  - {id: vehicle-no-longer-exists, type: Requirement}
  - {id: online, type: Channel}
  - {id: request-temporary-deregistration, type: Step}
  - {id: dni, type: Document}
  - {id: itv-card, type: Document}
  - {id: municipal-tax-proof, type: Document}
  - {id: deregistration-application, type: FormOrFee}
  - {id: temporary-withdrawal-wanted, type: Requirement}
  - {id: dgt-temporary-deregistration, type: OfficialPage}
  - {id: deregister-agricultural-machinery, type: Step}
  - {id: vehicle-is-agricultural, type: Requirement}
  - {id: send-receipt-to-insurer, type: Step}
  - {id: temporary-deregistration-receipt, type: Document}
edges:
  - {from: vehicle-deregistration, relation: competence_of, to: dgt}
  - {from: ceasing-to-use-vehicle, relation: involves, to: vehicle-deregistration}
  - {from: vehicle-deregistration, relation: regulated_by, to: rd-2822-1998-art-35}
  - {from: rd-2822-1998-art-35, relation: part_of, to: rd-2822-1998}
  - {from: vehicle-deregistration, relation: regulated_by, to: rd-2822-1998-art-36}
  - {from: rd-2822-1998-art-36, relation: part_of, to: rd-2822-1998}
  - {from: vehicle-deregistration, relation: has_step, to: deliver-to-treatment-centre}
  - {from: deliver-to-treatment-centre, relation: requires, to: vehicle-registration-certificate}
  - {from: deliver-to-treatment-centre, relation: applies_if, to: vehicle-end-of-life}
  - {from: deliver-to-treatment-centre, relation: via, to: in-person}
  - {from: deliver-to-treatment-centre, relation: done_at, to: dgt-final-deregistration}
  - {from: vehicle-deregistration, relation: has_step, to: attach-death-declaration}
  - {from: attach-death-declaration, relation: requires, to: death-declaration}
  - {from: attach-death-declaration, relation: applies_if, to: owner-deceased}
  - {from: attach-death-declaration, relation: via, to: in-person}
  - {from: attach-death-declaration, relation: done_at, to: dgt-final-deregistration}
  - {from: vehicle-deregistration, relation: has_step, to: request-nonexistent-vehicle-deregistration}
  - {from: request-nonexistent-vehicle-deregistration, relation: requires, to: dgt-fee-4-1}
  - {from: request-nonexistent-vehicle-deregistration, relation: applies_if, to: vehicle-no-longer-exists}
  - {from: request-nonexistent-vehicle-deregistration, relation: via, to: online}
  - {from: request-nonexistent-vehicle-deregistration, relation: via, to: in-person}
  - {from: request-nonexistent-vehicle-deregistration, relation: done_at, to: dgt-final-deregistration}
  - {from: vehicle-deregistration, relation: has_step, to: request-temporary-deregistration}
  - {from: request-temporary-deregistration, relation: requires, to: dni}
  - {from: request-temporary-deregistration, relation: requires, to: vehicle-registration-certificate}
  - {from: request-temporary-deregistration, relation: requires, to: itv-card}
  - {from: request-temporary-deregistration, relation: requires, to: municipal-tax-proof}
  - {from: request-temporary-deregistration, relation: requires, to: deregistration-application}
  - {from: request-temporary-deregistration, relation: requires, to: dgt-fee-4-1}
  - {from: request-temporary-deregistration, relation: applies_if, to: temporary-withdrawal-wanted}
  - {from: request-temporary-deregistration, relation: via, to: online}
  - {from: request-temporary-deregistration, relation: via, to: in-person}
  - {from: request-temporary-deregistration, relation: done_at, to: dgt-temporary-deregistration}
  - {from: vehicle-deregistration, relation: has_step, to: deregister-agricultural-machinery}
  - {from: deregister-agricultural-machinery, relation: applies_if, to: vehicle-is-agricultural}
  - {from: deregister-agricultural-machinery, relation: done_at, to: dgt-temporary-deregistration}
  - {from: vehicle-deregistration, relation: has_step, to: send-receipt-to-insurer}
  - {from: request-temporary-deregistration, relation: precedes, to: send-receipt-to-insurer}
  - {from: send-receipt-to-insurer, relation: requires, to: temporary-deregistration-receipt}
  - {from: send-receipt-to-insurer, relation: applies_if, to: temporary-withdrawal-wanted}
  - {from: send-receipt-to-insurer, relation: done_at, to: dgt-temporary-deregistration}
```

### Driving licence renewal (*Prórroga de la vigencia del permiso de conducción (renovación)*)

Renewal needs no exam, only a psychophysical aptitude check, normally at an authorised drivers' medical centre that also files it. It can be requested from 3 months before expiry or after expiry (no driving while expired). Car and motorcycle licences last 10 years until age 65, then 5; truck and bus classes 5, then 3.

- **Competent agency:** Dirección General de Tráfico (DGT), Spain's traffic authority
- **Regulating norm:** [Real Decreto 818/2009, Reglamento General de Conductores, art. 12, 13](https://www.boe.es/buscar/act.php?id=BOE-A-2009-9481)
- **Official page:** [DGT: Renovar un permiso próximo a caducar](https://www.dgt.es/nuestros-servicios/permisos-de-conducir/ha-caducado-o-necesitas-una-copia-de-tu-permiso/renovar-un-permiso-proximo-a-caducar/)

| Node | Type | What it is |
|---|---|---|
| `driving-licence-renewal` | `Procedure` | Driving licence renewal |
| `dgt` | `Agency` | Dirección General de Tráfico |
| `driving-licence-expiring` | `LifeEvent` | A driving licence is about to expire or has expired |
| `rd-818-2009-art-12` | `Article` | Validity periods of licences |
| `rd-818-2009` | `Norm` | [Real Decreto 818/2009, Reglamento General de Conductores](https://www.boe.es/buscar/act.php?id=BOE-A-2009-9481) |
| `rd-818-2009-art-13` | `Article` | Request to extend validity |
| `pass-medical-check` | `Step` | Pass the psychophysical check at an authorised drivers' medical centre |
| `dni` | `Document` | Identity document (DNI, NIE or equivalent) |
| `photo` | `Document` | Recent colour photograph (32 by 26 mm) |
| `medical-fee` | `FormOrFee` | Medical centre's charge |
| `in-person` | `Channel` | In person |
| `dgt-renewal` | `OfficialPage` | [DGT: Renovar un permiso próximo a caducar](https://www.dgt.es/nuestros-servicios/permisos-de-conducir/ha-caducado-o-necesitas-una-copia-de-tu-permiso/renovar-un-permiso-proximo-a-caducar/) |
| `file-renewal` | `Step` | File the renewal and pay the Traffic fee, usually through the medical centre |
| `renewal-application` | `FormOrFee` | Official renewal application |
| `aptitude-report` | `Document` | Psychophysical aptitude report |
| `dgt-fee-4-3` | `FormOrFee` | DGT fee 4.3 |
| `online` | `Channel` | Online |
| `renew-from-abroad` | `Step` | Send the application with photo and a consular-endorsed medical report to a provincial traffic office |
| `consular-medical-report` | `Document` | Medical report from a local doctor endorsed by the Spanish consulate |
| `holder-in-non-eu-country` | `Requirement` | The holder is in a non-EU, non-EEA country |

Edges:

- `driving-licence-renewal` `competence_of` → `dgt`
- `driving-licence-expiring` `involves` → `driving-licence-renewal`
- `driving-licence-renewal` `regulated_by` → `rd-818-2009-art-12`, `rd-818-2009-art-13`
- `rd-818-2009-art-12` `part_of` → `rd-818-2009`
- `rd-818-2009-art-13` `part_of` → `rd-818-2009`
- `driving-licence-renewal` `has_step` → `pass-medical-check`, `file-renewal`, `renew-from-abroad`
- `pass-medical-check` `requires` → `dni`, `photo`, `medical-fee`
- `pass-medical-check` `via` → `in-person`
- `pass-medical-check` `done_at` → `dgt-renewal`
- `pass-medical-check` `precedes` → `file-renewal`
- `file-renewal` `requires` → `renewal-application`, `aptitude-report`, `dgt-fee-4-3`
- `file-renewal` `via` → `online`, `in-person`
- `file-renewal` `done_at` → `dgt-renewal`
- `renew-from-abroad` `requires` → `renewal-application`, `photo`, `consular-medical-report`
- `renew-from-abroad` `applies_if` → `holder-in-non-eu-country`
- `renew-from-abroad` `done_at` → `dgt-renewal`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Validity periods by licence class and age, and shorter periods on medical grounds, cannot be expressed.<br>The 3-month advance window and the ban on driving while expired cannot be expressed.<br>A licence with no points left or a court or administrative withdrawal cannot be renewed; Procedure to Requirement is not an allowed pair.<br>The medical report, the provisional permit (valid 6 months, in Spain only) and the posted licence are outputs that cannot be expressed.<br>The DGT page lists a different cost for people over 70; fee variants and amounts cannot be expressed.<br>Holders resident in another EU state must renew there; this redirection to another state cannot be expressed. |

```yaml
procedure: driving-licence-renewal
domain: vehicles
coverage: "partial"
missing:
  - "Validity periods by licence class and age, and shorter periods on medical grounds, cannot be expressed."
  - "The 3-month advance window and the ban on driving while expired cannot be expressed."
  - "A licence with no points left or a court or administrative withdrawal cannot be renewed; Procedure to Requirement is not an allowed pair."
  - "The medical report, the provisional permit (valid 6 months, in Spain only) and the posted licence are outputs that cannot be expressed."
  - "The DGT page lists a different cost for people over 70; fee variants and amounts cannot be expressed."
  - "Holders resident in another EU state must renew there; this redirection to another state cannot be expressed."
nodes:
  - {id: driving-licence-renewal, type: Procedure}
  - {id: dgt, type: Agency}
  - {id: driving-licence-expiring, type: LifeEvent}
  - {id: rd-818-2009-art-12, type: Article}
  - {id: rd-818-2009, type: Norm}
  - {id: rd-818-2009-art-13, type: Article}
  - {id: pass-medical-check, type: Step}
  - {id: dni, type: Document}
  - {id: photo, type: Document}
  - {id: medical-fee, type: FormOrFee}
  - {id: in-person, type: Channel}
  - {id: dgt-renewal, type: OfficialPage}
  - {id: file-renewal, type: Step}
  - {id: renewal-application, type: FormOrFee}
  - {id: aptitude-report, type: Document}
  - {id: dgt-fee-4-3, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: renew-from-abroad, type: Step}
  - {id: consular-medical-report, type: Document}
  - {id: holder-in-non-eu-country, type: Requirement}
edges:
  - {from: driving-licence-renewal, relation: competence_of, to: dgt}
  - {from: driving-licence-expiring, relation: involves, to: driving-licence-renewal}
  - {from: driving-licence-renewal, relation: regulated_by, to: rd-818-2009-art-12}
  - {from: rd-818-2009-art-12, relation: part_of, to: rd-818-2009}
  - {from: driving-licence-renewal, relation: regulated_by, to: rd-818-2009-art-13}
  - {from: rd-818-2009-art-13, relation: part_of, to: rd-818-2009}
  - {from: driving-licence-renewal, relation: has_step, to: pass-medical-check}
  - {from: pass-medical-check, relation: requires, to: dni}
  - {from: pass-medical-check, relation: requires, to: photo}
  - {from: pass-medical-check, relation: requires, to: medical-fee}
  - {from: pass-medical-check, relation: via, to: in-person}
  - {from: pass-medical-check, relation: done_at, to: dgt-renewal}
  - {from: driving-licence-renewal, relation: has_step, to: file-renewal}
  - {from: pass-medical-check, relation: precedes, to: file-renewal}
  - {from: file-renewal, relation: requires, to: renewal-application}
  - {from: file-renewal, relation: requires, to: aptitude-report}
  - {from: file-renewal, relation: requires, to: dgt-fee-4-3}
  - {from: file-renewal, relation: via, to: online}
  - {from: file-renewal, relation: via, to: in-person}
  - {from: file-renewal, relation: done_at, to: dgt-renewal}
  - {from: driving-licence-renewal, relation: has_step, to: renew-from-abroad}
  - {from: renew-from-abroad, relation: requires, to: renewal-application}
  - {from: renew-from-abroad, relation: requires, to: photo}
  - {from: renew-from-abroad, relation: requires, to: consular-medical-report}
  - {from: renew-from-abroad, relation: applies_if, to: holder-in-non-eu-country}
  - {from: renew-from-abroad, relation: done_at, to: dgt-renewal}
```

### Driving licence duplicate (*Duplicado del permiso de conducción*)

A copy of a licence still in force can be requested after loss, theft, damage or a change of personal data; it keeps the original expiry date. A provisional permit covers driving in Spain until the licence arrives by post, in about a month and a half.

- **Competent agency:** Dirección General de Tráfico (DGT), Spain's traffic authority
- **Regulating norm:** [Real Decreto 818/2009, Reglamento General de Conductores, art. 11](https://www.boe.es/buscar/act.php?id=BOE-A-2009-9481)
- **Official page:** [DGT: Duplicado por deterioro, pérdida, robo o cambio de datos](https://www.dgt.es/nuestros-servicios/permisos-de-conducir/ha-caducado-o-necesitas-una-copia-de-tu-permiso/duplicado-por-deterioro-perdida-robo-o-cambio-de-datos/)

| Node | Type | What it is |
|---|---|---|
| `driving-licence-duplicate` | `Procedure` | Driving licence duplicate |
| `dgt` | `Agency` | Dirección General de Tráfico |
| `driving-licence-lost-or-changed` | `LifeEvent` | A driving licence is lost, stolen, damaged or outdated |
| `rd-818-2009-art-11` | `Article` | Duplicates of the licence |
| `rd-818-2009` | `Norm` | [Real Decreto 818/2009, Reglamento General de Conductores](https://www.boe.es/buscar/act.php?id=BOE-A-2009-9481) |
| `request-duplicate` | `Step` | Request a duplicate for loss, theft or damage |
| `duplicate-application` | `FormOrFee` | Official duplicate application |
| `dni` | `Document` | Identity document (DNI, NIE or equivalent) |
| `photo` | `Document` | Recent colour photograph (32 by 26 mm) |
| `dgt-fee-4-4` | `FormOrFee` | DGT fee 4.4 |
| `licence-lost-stolen-or-damaged` | `Requirement` | The licence was lost, stolen or damaged |
| `online` | `Channel` | Online |
| `by-phone` | `Channel` | By phone |
| `in-person` | `Channel` | In person |
| `dgt-duplicate` | `OfficialPage` | [DGT: Duplicado por deterioro, pérdida, robo o cambio de datos](https://www.dgt.es/nuestros-servicios/permisos-de-conducir/ha-caducado-o-necesitas-una-copia-de-tu-permiso/duplicado-por-deterioro-perdida-robo-o-cambio-de-datos/) |
| `request-data-change-duplicate` | `Step` | Request a duplicate because personal data changed |
| `original-licence` | `Document` | Original driving licence |
| `data-change-proof` | `Document` | Document proving the change of data |
| `personal-data-changed` | `Requirement` | The holder's personal data changed |
| `return-found-original` | `Step` | Hand in the old licence at a traffic office |
| `old-licence-found` | `Requirement` | The lost or stolen licence is found after the duplicate is issued |

Edges:

- `driving-licence-duplicate` `competence_of` → `dgt`
- `driving-licence-lost-or-changed` `involves` → `driving-licence-duplicate`
- `driving-licence-duplicate` `regulated_by` → `rd-818-2009-art-11`
- `rd-818-2009-art-11` `part_of` → `rd-818-2009`
- `driving-licence-duplicate` `has_step` → `request-duplicate`, `request-data-change-duplicate`, `return-found-original`
- `request-duplicate` `requires` → `duplicate-application`, `dni`, `photo`, `dgt-fee-4-4`
- `request-duplicate` `applies_if` → `licence-lost-stolen-or-damaged`
- `request-duplicate` `via` → `online`, `by-phone`, `in-person`
- `request-duplicate` `done_at` → `dgt-duplicate`
- `request-data-change-duplicate` `requires` → `duplicate-application`, `dni`, `photo`, `original-licence`, `data-change-proof`
- `request-data-change-duplicate` `applies_if` → `personal-data-changed`
- `request-data-change-duplicate` `via` → `online`, `in-person`
- `request-data-change-duplicate` `done_at` → `dgt-duplicate`
- `return-found-original` `requires` → `original-licence`
- `return-found-original` `applies_if` → `old-licence-found`
- `return-found-original` `via` → `in-person`
- `return-found-original` `done_at` → `dgt-duplicate`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The licence must still be in force, otherwise a renewal is required instead; Procedure to Requirement is not an allowed pair and an alternative procedure cannot be expressed.<br>The original is attached only when the reason is damage or a data change, not loss or theft; a condition on a required document (Document to Requirement) is not an allowed pair.<br>No fee applies to a name change into a co-official language or a change for reasons of sex; a condition on a fee is not an allowed pair.<br>The provisional permit and the posted licence are outputs that cannot be expressed.<br>Holders resident in another EU state must apply there; this redirection cannot be expressed.<br>Fee amounts and delivery times cannot be expressed. |

```yaml
procedure: driving-licence-duplicate
domain: vehicles
coverage: "partial"
missing:
  - "The licence must still be in force, otherwise a renewal is required instead; Procedure to Requirement is not an allowed pair and an alternative procedure cannot be expressed."
  - "The original is attached only when the reason is damage or a data change, not loss or theft; a condition on a required document (Document to Requirement) is not an allowed pair."
  - "No fee applies to a name change into a co-official language or a change for reasons of sex; a condition on a fee is not an allowed pair."
  - "The provisional permit and the posted licence are outputs that cannot be expressed."
  - "Holders resident in another EU state must apply there; this redirection cannot be expressed."
  - "Fee amounts and delivery times cannot be expressed."
nodes:
  - {id: driving-licence-duplicate, type: Procedure}
  - {id: dgt, type: Agency}
  - {id: driving-licence-lost-or-changed, type: LifeEvent}
  - {id: rd-818-2009-art-11, type: Article}
  - {id: rd-818-2009, type: Norm}
  - {id: request-duplicate, type: Step}
  - {id: duplicate-application, type: FormOrFee}
  - {id: dni, type: Document}
  - {id: photo, type: Document}
  - {id: dgt-fee-4-4, type: FormOrFee}
  - {id: licence-lost-stolen-or-damaged, type: Requirement}
  - {id: online, type: Channel}
  - {id: by-phone, type: Channel}
  - {id: in-person, type: Channel}
  - {id: dgt-duplicate, type: OfficialPage}
  - {id: request-data-change-duplicate, type: Step}
  - {id: original-licence, type: Document}
  - {id: data-change-proof, type: Document}
  - {id: personal-data-changed, type: Requirement}
  - {id: return-found-original, type: Step}
  - {id: old-licence-found, type: Requirement}
edges:
  - {from: driving-licence-duplicate, relation: competence_of, to: dgt}
  - {from: driving-licence-lost-or-changed, relation: involves, to: driving-licence-duplicate}
  - {from: driving-licence-duplicate, relation: regulated_by, to: rd-818-2009-art-11}
  - {from: rd-818-2009-art-11, relation: part_of, to: rd-818-2009}
  - {from: driving-licence-duplicate, relation: has_step, to: request-duplicate}
  - {from: request-duplicate, relation: requires, to: duplicate-application}
  - {from: request-duplicate, relation: requires, to: dni}
  - {from: request-duplicate, relation: requires, to: photo}
  - {from: request-duplicate, relation: requires, to: dgt-fee-4-4}
  - {from: request-duplicate, relation: applies_if, to: licence-lost-stolen-or-damaged}
  - {from: request-duplicate, relation: via, to: online}
  - {from: request-duplicate, relation: via, to: by-phone}
  - {from: request-duplicate, relation: via, to: in-person}
  - {from: request-duplicate, relation: done_at, to: dgt-duplicate}
  - {from: driving-licence-duplicate, relation: has_step, to: request-data-change-duplicate}
  - {from: request-data-change-duplicate, relation: requires, to: duplicate-application}
  - {from: request-data-change-duplicate, relation: requires, to: dni}
  - {from: request-data-change-duplicate, relation: requires, to: photo}
  - {from: request-data-change-duplicate, relation: requires, to: original-licence}
  - {from: request-data-change-duplicate, relation: requires, to: data-change-proof}
  - {from: request-data-change-duplicate, relation: applies_if, to: personal-data-changed}
  - {from: request-data-change-duplicate, relation: via, to: online}
  - {from: request-data-change-duplicate, relation: via, to: in-person}
  - {from: request-data-change-duplicate, relation: done_at, to: dgt-duplicate}
  - {from: driving-licence-duplicate, relation: has_step, to: return-found-original}
  - {from: return-found-original, relation: requires, to: original-licence}
  - {from: return-found-original, relation: applies_if, to: old-licence-found}
  - {from: return-found-original, relation: via, to: in-person}
  - {from: return-found-original, relation: done_at, to: dgt-duplicate}
```

## Personal taxation

### Annual personal income tax return (*Declaración anual del Impuesto sobre la Renta de las Personas Físicas (modelo 100)*)

Yearly self-assessment of personal income tax, prepared from a draft in Renta WEB. For tax year 2025 the filing window was 8 April to 30 June 2026, with direct debit of an amount due only until 25 June. Employment income up to 22,000 euros (15,876 in some cases, such as several payers) does not by itself oblige to file, but anyone registered as self-employed at any time in the year must file.

- **Competent agency:** Agencia Estatal de Administración Tributaria (AEAT), the Spanish state tax agency
- **Regulating norm:** [Ley 35/2006, del Impuesto sobre la Renta de las Personas Físicas, art. 96](https://www.boe.es/buscar/act.php?id=BOE-A-2006-20764)
- **Regulating norm:** [Ley 35/2006, del Impuesto sobre la Renta de las Personas Físicas, art. 97](https://www.boe.es/buscar/act.php?id=BOE-A-2006-20764)
- **Regulating norm:** [Real Decreto 439/2007, Reglamento del IRPF, art. 62](https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820)
- **Regulating norm:** [Orden HAC/277/2026, modelos y plazos de IRPF ejercicio 2025, art. 7](https://www.boe.es/buscar/act.php?id=BOE-A-2026-7041)
- **Regulating norm:** [Orden HAC/277/2026, modelos y plazos de IRPF ejercicio 2025, art. 6](https://www.boe.es/buscar/act.php?id=BOE-A-2026-7041)
- **Regulating norm:** [Orden HAC/277/2026, modelos y plazos de IRPF ejercicio 2025, art. 8](https://www.boe.es/buscar/act.php?id=BOE-A-2026-7041)
- **Regulating norm:** [Orden HAC/277/2026, modelos y plazos de IRPF ejercicio 2025, art. 12](https://www.boe.es/buscar/act.php?id=BOE-A-2026-7041)
- **Official page:** [Cómo sé si tengo que presentar declaración y cómo presentarla](https://sede.agenciatributaria.gob.es/Sede/irpf/tengo-que-presentar-declaracion/se-si-tengo-que-presentar-presentarla.html)
- **Official page:** [Modelo 100: gestiones](https://sede.agenciatributaria.gob.es/Sede/irpf/tengo-que-presentar-declaracion/modelo-100-i-sobre-r-anual.html)
- **Official page:** [Calendario campaña de Renta: junio](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/calendario-campana-renta/junio.html)

| Node | Type | What it is |
|---|---|---|
| `income-tax-return` | `Procedure` | Annual personal income tax return |
| `aeat` | `Agency` | Spanish state tax agency |
| `law-35-2006-art-96` | `Article` | Art. 96: who must file |
| `law-35-2006` | `Norm` | [Ley 35/2006, del Impuesto sobre la Renta de las Personas Físicas](https://www.boe.es/buscar/act.php?id=BOE-A-2006-20764) |
| `law-35-2006-art-97` | `Article` | Art. 97: self-assessment and payment |
| `rd-439-2007-art-62` | `Article` | Art. 62: payment in two instalments |
| `rd-439-2007` | `Norm` | [Real Decreto 439/2007, Reglamento del IRPF](https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820) |
| `order-hac-277-2026-art-7` | `Article` | Art. 7: filing period for tax year 2025 |
| `order-hac-277-2026` | `Norm` | [Orden HAC/277/2026, modelos y plazos de IRPF ejercicio 2025](https://www.boe.es/buscar/act.php?id=BOE-A-2026-7041) |
| `page-how-to-file` | `OfficialPage` | [Cómo sé si tengo que presentar declaración y cómo presentarla](https://sede.agenciatributaria.gob.es/Sede/irpf/tengo-que-presentar-declaracion/se-si-tengo-que-presentar-presentarla.html) |
| `page-modelo-100` | `OfficialPage` | [Modelo 100: gestiones](https://sede.agenciatributaria.gob.es/Sede/irpf/tengo-que-presentar-declaracion/modelo-100-i-sobre-r-anual.html) |
| `page-calendar-june` | `OfficialPage` | [Calendario campaña de Renta: junio](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/calendario-campana-renta/junio.html) |
| `identify-renta` | `Step` | Identify yourself to access the Renta service |
| `electronic-identification` | `Document` | Accepted electronic identification (certificate, Cl@ve or, for Renta WEB, a reference number) |
| `online` | `Channel` | Online |
| `review-draft` | `Step` | Check tax data and draft, then correct or complete it |
| `by-phone` | `Channel` | By phone |
| `in-person` | `Channel` | In person |
| `submit-return` | `Step` | Confirm and file the return |
| `modelo-100` | `FormOrFee` | Modelo 100, annual personal income tax return |
| `pay-amount-due` | `Step` | Pay the amount due, in full or as first instalment, by direct debit or other means |
| `result-payable` | `Requirement` | The return results in an amount to pay |
| `pay-second-instalment` | `Step` | Pay the second instalment if it was not direct debited |
| `split-without-second-debit` | `Requirement` | Payment was split and the second instalment is not direct debited |
| `modelo-102` | `FormOrFee` | Modelo 102, second instalment payment document |
| `self-employed-registration` | `Procedure` | Registration as self-employed |
| `order-hac-277-2026-art-6` | `Article` | Art. 6: ways to amend, confirm and file |
| `order-hac-277-2026-art-8` | `Article` | Art. 8: identification systems |
| `order-hac-277-2026-art-12` | `Article` | Art. 12: direct debit and second instalment |

Edges:

- `income-tax-return` `competence_of` → `aeat`
- `law-35-2006-art-96` `part_of` → `law-35-2006`
- `income-tax-return` `regulated_by` → `law-35-2006-art-96`, `law-35-2006-art-97`, `rd-439-2007-art-62`, `order-hac-277-2026-art-7`, `order-hac-277-2026-art-6`, `order-hac-277-2026-art-8`, `order-hac-277-2026-art-12`
- `law-35-2006-art-97` `part_of` → `law-35-2006`
- `rd-439-2007-art-62` `part_of` → `rd-439-2007`
- `order-hac-277-2026-art-7` `part_of` → `order-hac-277-2026`
- `income-tax-return` `has_step` → `identify-renta`, `review-draft`, `submit-return`, `pay-amount-due`, `pay-second-instalment`
- `identify-renta` `done_at` → `page-how-to-file`
- `identify-renta` `requires` → `electronic-identification`
- `identify-renta` `via` → `online`
- `review-draft` `done_at` → `page-how-to-file`
- `review-draft` `via` → `online`, `by-phone`, `in-person`
- `submit-return` `done_at` → `page-modelo-100`
- `submit-return` `requires` → `modelo-100`
- `submit-return` `via` → `online`, `by-phone`, `in-person`
- `pay-amount-due` `done_at` → `page-calendar-june`
- `pay-amount-due` `applies_if` → `result-payable`
- `pay-amount-due` `via` → `online`, `in-person`
- `pay-second-instalment` `applies_if` → `split-without-second-debit`
- `pay-second-instalment` `requires` → `modelo-102`
- `identify-renta` `precedes` → `review-draft`
- `review-draft` `precedes` → `submit-return`
- `submit-return` `precedes` → `pay-amount-due`
- `pay-amount-due` `precedes` → `pay-second-instalment`
- `self-employed-registration` `triggers_obligation` → `income-tax-return`
- `order-hac-277-2026-art-6` `part_of` → `order-hac-277-2026`
- `order-hac-277-2026-art-8` `part_of` → `order-hac-277-2026`
- `order-hac-277-2026-art-12` `part_of` → `order-hac-277-2026`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The thresholds and cases that oblige a person to file are conditions on the whole procedure; the pair Procedure to Requirement does not exist.<br>The filing window and the earlier direct-debit cut-off (deadlines) cannot be expressed.<br>The 60/40 split amounts and the 5 November 2026 date of the second instalment cannot be expressed.<br>Choosing individual or joint taxation is an alternative that changes the result and cannot be expressed.<br>Cl@ve, electronic certificate and reference number are alternatives; a single Document node cannot express that any one suffices.<br>The draft and tax data produced by one step and used by the next cannot be expressed.<br>Asking for deferral of the amount due at filing time would need a step of this procedure to point to tax-debt-deferral; the pair Step to Procedure does not exist.<br>A change of tax address reported inside the return would need the pair Step to Procedure, which does not exist. |

```yaml
procedure: income-tax-return
domain: personal-taxation
coverage: "partial"
missing:
  - "The thresholds and cases that oblige a person to file are conditions on the whole procedure; the pair Procedure to Requirement does not exist."
  - "The filing window and the earlier direct-debit cut-off (deadlines) cannot be expressed."
  - "The 60/40 split amounts and the 5 November 2026 date of the second instalment cannot be expressed."
  - "Choosing individual or joint taxation is an alternative that changes the result and cannot be expressed."
  - "Cl@ve, electronic certificate and reference number are alternatives; a single Document node cannot express that any one suffices."
  - "The draft and tax data produced by one step and used by the next cannot be expressed."
  - "Asking for deferral of the amount due at filing time would need a step of this procedure to point to tax-debt-deferral; the pair Step to Procedure does not exist."
  - "A change of tax address reported inside the return would need the pair Step to Procedure, which does not exist."
nodes:
  - {id: income-tax-return, type: Procedure}
  - {id: aeat, type: Agency}
  - {id: law-35-2006-art-96, type: Article}
  - {id: law-35-2006, type: Norm}
  - {id: law-35-2006-art-97, type: Article}
  - {id: rd-439-2007-art-62, type: Article}
  - {id: rd-439-2007, type: Norm}
  - {id: order-hac-277-2026-art-7, type: Article}
  - {id: order-hac-277-2026, type: Norm}
  - {id: page-how-to-file, type: OfficialPage}
  - {id: page-modelo-100, type: OfficialPage}
  - {id: page-calendar-june, type: OfficialPage}
  - {id: identify-renta, type: Step}
  - {id: electronic-identification, type: Document}
  - {id: online, type: Channel}
  - {id: review-draft, type: Step}
  - {id: by-phone, type: Channel}
  - {id: in-person, type: Channel}
  - {id: submit-return, type: Step}
  - {id: modelo-100, type: FormOrFee}
  - {id: pay-amount-due, type: Step}
  - {id: result-payable, type: Requirement}
  - {id: pay-second-instalment, type: Step}
  - {id: split-without-second-debit, type: Requirement}
  - {id: modelo-102, type: FormOrFee}
  - {id: self-employed-registration, type: Procedure}
  - {id: order-hac-277-2026-art-6, type: Article}
  - {id: order-hac-277-2026-art-8, type: Article}
  - {id: order-hac-277-2026-art-12, type: Article}
edges:
  - {from: income-tax-return, relation: competence_of, to: aeat}
  - {from: law-35-2006-art-96, relation: part_of, to: law-35-2006}
  - {from: income-tax-return, relation: regulated_by, to: law-35-2006-art-96}
  - {from: law-35-2006-art-97, relation: part_of, to: law-35-2006}
  - {from: income-tax-return, relation: regulated_by, to: law-35-2006-art-97}
  - {from: rd-439-2007-art-62, relation: part_of, to: rd-439-2007}
  - {from: income-tax-return, relation: regulated_by, to: rd-439-2007-art-62}
  - {from: order-hac-277-2026-art-7, relation: part_of, to: order-hac-277-2026}
  - {from: income-tax-return, relation: regulated_by, to: order-hac-277-2026-art-7}
  - {from: income-tax-return, relation: has_step, to: identify-renta}
  - {from: identify-renta, relation: done_at, to: page-how-to-file}
  - {from: identify-renta, relation: requires, to: electronic-identification}
  - {from: identify-renta, relation: via, to: online}
  - {from: income-tax-return, relation: has_step, to: review-draft}
  - {from: review-draft, relation: done_at, to: page-how-to-file}
  - {from: review-draft, relation: via, to: online}
  - {from: review-draft, relation: via, to: by-phone}
  - {from: review-draft, relation: via, to: in-person}
  - {from: income-tax-return, relation: has_step, to: submit-return}
  - {from: submit-return, relation: done_at, to: page-modelo-100}
  - {from: submit-return, relation: requires, to: modelo-100}
  - {from: submit-return, relation: via, to: online}
  - {from: submit-return, relation: via, to: by-phone}
  - {from: submit-return, relation: via, to: in-person}
  - {from: income-tax-return, relation: has_step, to: pay-amount-due}
  - {from: pay-amount-due, relation: done_at, to: page-calendar-june}
  - {from: pay-amount-due, relation: applies_if, to: result-payable}
  - {from: pay-amount-due, relation: via, to: online}
  - {from: income-tax-return, relation: has_step, to: pay-second-instalment}
  - {from: pay-second-instalment, relation: applies_if, to: split-without-second-debit}
  - {from: pay-second-instalment, relation: requires, to: modelo-102}
  - {from: identify-renta, relation: precedes, to: review-draft}
  - {from: review-draft, relation: precedes, to: submit-return}
  - {from: submit-return, relation: precedes, to: pay-amount-due}
  - {from: pay-amount-due, relation: precedes, to: pay-second-instalment}
  - {from: self-employed-registration, relation: triggers_obligation, to: income-tax-return}
  - {from: order-hac-277-2026-art-6, relation: part_of, to: order-hac-277-2026}
  - {from: income-tax-return, relation: regulated_by, to: order-hac-277-2026-art-6}
  - {from: order-hac-277-2026-art-8, relation: part_of, to: order-hac-277-2026}
  - {from: income-tax-return, relation: regulated_by, to: order-hac-277-2026-art-8}
  - {from: order-hac-277-2026-art-12, relation: part_of, to: order-hac-277-2026}
  - {from: income-tax-return, relation: regulated_by, to: order-hac-277-2026-art-12}
  - {from: pay-amount-due, relation: via, to: in-person}
```

### Correction of a filed income tax return (*Autoliquidación rectificativa del IRPF*)

A filed return is rectified, completed or changed by filing a rectifying self-assessment in Renta WEB, possible until the time-bar for assessment or refund runs out. If the only ground is that the applied rule breaches a higher-ranking rule, a rectification request can be made instead.

- **Competent agency:** Agencia Estatal de Administración Tributaria (AEAT), the Spanish state tax agency
- **Regulating norm:** [Real Decreto 439/2007, Reglamento del IRPF, art. 67 bis](https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820)
- **Regulating norm:** [Ley 58/2003, General Tributaria, art. 120](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186)
- **Official page:** [Modificación de una declaración de Renta 2025 ya presentada](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/modificacion-declaracion-renta-2025-presentada.html)
- **Official page:** [Autoliquidación rectificativa a ingresar un mayor importe](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/modificacion-declaracion-renta-2025-presentada/resultado-autoliquidacion-rectificativa-ingresar-mayor-importe.html)
- **Official page:** [Cambios de opción de tributación](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/modificacion-declaracion-renta-2025-presentada/cambios-opcion.html)
- **Official page:** [Anulación de la declaración presentada por un no obligado](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/modificacion-declaracion-renta-2025-presentada/solicitud-anulacion-declaracion-presentada-no-declarar.html)

| Node | Type | What it is |
|---|---|---|
| `income-tax-return-correction` | `Procedure` | Correction of a filed income tax return |
| `aeat` | `Agency` | Spanish state tax agency |
| `rd-439-2007-art-67-bis` | `Article` | Art. 67 bis: rectifying self-assessment |
| `rd-439-2007` | `Norm` | [Real Decreto 439/2007, Reglamento del IRPF](https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820) |
| `law-58-2003-art-120` | `Article` | Art. 120: self-assessments and their rectification |
| `law-58-2003` | `Norm` | [Ley 58/2003, General Tributaria](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186) |
| `page-modify` | `OfficialPage` | [Modificación de una declaración de Renta 2025 ya presentada](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/modificacion-declaracion-renta-2025-presentada.html) |
| `page-higher` | `OfficialPage` | [Autoliquidación rectificativa a ingresar un mayor importe](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/modificacion-declaracion-renta-2025-presentada/resultado-autoliquidacion-rectificativa-ingresar-mayor-importe.html) |
| `page-option` | `OfficialPage` | [Cambios de opción de tributación](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/modificacion-declaracion-renta-2025-presentada/cambios-opcion.html) |
| `page-annul` | `OfficialPage` | [Anulación de la declaración presentada por un no obligado](https://sede.agenciatributaria.gob.es/Sede/irpf/campana-renta/modificacion-declaracion-renta-2025-presentada/solicitud-anulacion-declaracion-presentada-no-declarar.html) |
| `open-filed-return` | `Step` | Open the filed return in Renta WEB |
| `electronic-identification` | `Document` | Accepted electronic identification (certificate, Cl@ve or, for Renta WEB, a reference number) |
| `online` | `Channel` | Online |
| `amend-data` | `Step` | Add or fix data and choose to modify the filed return |
| `state-reason` | `Step` | State the reason for the correction |
| `more-to-pay-or-less-refund` | `Requirement` | The new result is more to pay or a smaller refund |
| `switch-taxation-option` | `Step` | Change between individual and joint taxation |
| `filing-period-open` | `Requirement` | The filing period has not ended (general rule) |
| `mark-as-not-filed` | `Step` | Ask for the original return to be treated as not filed |
| `not-obliged-to-file` | `Requirement` | The person was not obliged to file |
| `submit-correction` | `Step` | File the rectifying return |
| `modelo-100` | `FormOrFee` | Modelo 100, annual personal income tax return |
| `pay-difference` | `Step` | Pay the additional amount |
| `additional-amount-due` | `Requirement` | The correction leaves an additional amount to pay |
| `request-rectification` | `Step` | Request rectification instead of filing a rectifying return |
| `higher-rank-ground-only` | `Requirement` | The only ground is a breach of a higher-ranking legal rule |
| `income-tax-return` | `Procedure` | Annual personal income tax return |

Edges:

- `income-tax-return-correction` `competence_of` → `aeat`
- `rd-439-2007-art-67-bis` `part_of` → `rd-439-2007`
- `income-tax-return-correction` `regulated_by` → `rd-439-2007-art-67-bis`, `law-58-2003-art-120`
- `law-58-2003-art-120` `part_of` → `law-58-2003`
- `income-tax-return-correction` `has_step` → `open-filed-return`, `amend-data`, `state-reason`, `switch-taxation-option`, `mark-as-not-filed`, `submit-correction`, `pay-difference`, `request-rectification`
- `open-filed-return` `done_at` → `page-modify`
- `open-filed-return` `requires` → `electronic-identification`
- `open-filed-return` `via` → `online`
- `amend-data` `done_at` → `page-modify`
- `state-reason` `done_at` → `page-higher`
- `state-reason` `applies_if` → `more-to-pay-or-less-refund`
- `switch-taxation-option` `done_at` → `page-option`
- `switch-taxation-option` `applies_if` → `filing-period-open`
- `mark-as-not-filed` `done_at` → `page-annul`
- `mark-as-not-filed` `applies_if` → `not-obliged-to-file`
- `submit-correction` `done_at` → `page-modify`
- `submit-correction` `requires` → `modelo-100`
- `submit-correction` `via` → `online`
- `pay-difference` `done_at` → `page-higher`
- `pay-difference` `applies_if` → `additional-amount-due`
- `request-rectification` `applies_if` → `higher-rank-ground-only`
- `open-filed-return` `precedes` → `amend-data`
- `amend-data` `precedes` → `submit-correction`
- `submit-correction` `precedes` → `pay-difference`
- `income-tax-return-correction` `requires` → `income-tax-return`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The time limit (before the limitation period expires) and the late-filing status after the campaign cannot be expressed.<br>Rectifying return and rectification request are alternative routes chosen by the ground for correction; the alternative cannot be expressed.<br>The resulting refund, or cancellation and recalculation of pending instalments, are effects that cannot be expressed.<br>The irrevocability of the individual or joint option after the filing period is a prohibition that cannot be expressed. |

```yaml
procedure: income-tax-return-correction
domain: personal-taxation
coverage: "partial"
missing:
  - "The time limit (before the limitation period expires) and the late-filing status after the campaign cannot be expressed."
  - "Rectifying return and rectification request are alternative routes chosen by the ground for correction; the alternative cannot be expressed."
  - "The resulting refund, or cancellation and recalculation of pending instalments, are effects that cannot be expressed."
  - "The irrevocability of the individual or joint option after the filing period is a prohibition that cannot be expressed."
nodes:
  - {id: income-tax-return-correction, type: Procedure}
  - {id: aeat, type: Agency}
  - {id: rd-439-2007-art-67-bis, type: Article}
  - {id: rd-439-2007, type: Norm}
  - {id: law-58-2003-art-120, type: Article}
  - {id: law-58-2003, type: Norm}
  - {id: page-modify, type: OfficialPage}
  - {id: page-higher, type: OfficialPage}
  - {id: page-option, type: OfficialPage}
  - {id: page-annul, type: OfficialPage}
  - {id: open-filed-return, type: Step}
  - {id: electronic-identification, type: Document}
  - {id: online, type: Channel}
  - {id: amend-data, type: Step}
  - {id: state-reason, type: Step}
  - {id: more-to-pay-or-less-refund, type: Requirement}
  - {id: switch-taxation-option, type: Step}
  - {id: filing-period-open, type: Requirement}
  - {id: mark-as-not-filed, type: Step}
  - {id: not-obliged-to-file, type: Requirement}
  - {id: submit-correction, type: Step}
  - {id: modelo-100, type: FormOrFee}
  - {id: pay-difference, type: Step}
  - {id: additional-amount-due, type: Requirement}
  - {id: request-rectification, type: Step}
  - {id: higher-rank-ground-only, type: Requirement}
  - {id: income-tax-return, type: Procedure}
edges:
  - {from: income-tax-return-correction, relation: competence_of, to: aeat}
  - {from: rd-439-2007-art-67-bis, relation: part_of, to: rd-439-2007}
  - {from: income-tax-return-correction, relation: regulated_by, to: rd-439-2007-art-67-bis}
  - {from: law-58-2003-art-120, relation: part_of, to: law-58-2003}
  - {from: income-tax-return-correction, relation: regulated_by, to: law-58-2003-art-120}
  - {from: income-tax-return-correction, relation: has_step, to: open-filed-return}
  - {from: open-filed-return, relation: done_at, to: page-modify}
  - {from: open-filed-return, relation: requires, to: electronic-identification}
  - {from: open-filed-return, relation: via, to: online}
  - {from: income-tax-return-correction, relation: has_step, to: amend-data}
  - {from: amend-data, relation: done_at, to: page-modify}
  - {from: income-tax-return-correction, relation: has_step, to: state-reason}
  - {from: state-reason, relation: done_at, to: page-higher}
  - {from: state-reason, relation: applies_if, to: more-to-pay-or-less-refund}
  - {from: income-tax-return-correction, relation: has_step, to: switch-taxation-option}
  - {from: switch-taxation-option, relation: done_at, to: page-option}
  - {from: switch-taxation-option, relation: applies_if, to: filing-period-open}
  - {from: income-tax-return-correction, relation: has_step, to: mark-as-not-filed}
  - {from: mark-as-not-filed, relation: done_at, to: page-annul}
  - {from: mark-as-not-filed, relation: applies_if, to: not-obliged-to-file}
  - {from: income-tax-return-correction, relation: has_step, to: submit-correction}
  - {from: submit-correction, relation: done_at, to: page-modify}
  - {from: submit-correction, relation: requires, to: modelo-100}
  - {from: submit-correction, relation: via, to: online}
  - {from: income-tax-return-correction, relation: has_step, to: pay-difference}
  - {from: pay-difference, relation: done_at, to: page-higher}
  - {from: pay-difference, relation: applies_if, to: additional-amount-due}
  - {from: income-tax-return-correction, relation: has_step, to: request-rectification}
  - {from: request-rectification, relation: applies_if, to: higher-rank-ground-only}
  - {from: open-filed-return, relation: precedes, to: amend-data}
  - {from: amend-data, relation: precedes, to: submit-correction}
  - {from: submit-correction, relation: precedes, to: pay-difference}
  - {from: income-tax-return-correction, relation: requires, to: income-tax-return}
```

### Deferral or instalment plan for a tax debt (*Aplazamiento y fraccionamiento de deudas tributarias*)

A taxpayer with a temporary cash shortage asks to postpone or split a tax debt. In the voluntary period the request goes within the payment deadline; in the enforcement period, any time before notice of the decision to sell seized assets. No guarantee is required while the accumulated debt does not exceed 50,000 euros. Some debts, such as withholdings owed by the withholder, cannot be deferred, and late-payment interest accrues.

- **Competent agency:** Agencia Estatal de Administración Tributaria (AEAT), the Spanish state tax agency
- **Regulating norm:** [Ley 58/2003, General Tributaria, art. 65](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186)
- **Regulating norm:** [Ley 58/2003, General Tributaria, art. 82](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186)
- **Regulating norm:** [Real Decreto 939/2005, Reglamento General de Recaudación, art. 46](https://www.boe.es/buscar/act.php?id=BOE-A-2005-14803)
- **Regulating norm:** [Real Decreto 939/2005, Reglamento General de Recaudación, art. 51](https://www.boe.es/buscar/act.php?id=BOE-A-2005-14803)
- **Regulating norm:** [Orden HFP/311/2023, límite exento de garantía en aplazamientos, art. 2](https://www.boe.es/buscar/act.php?id=BOE-A-2023-8119)
- **Official page:** [Aplazar y fraccionar deudas](https://sede.agenciatributaria.gob.es/Sede/deudas-apremios-embargos-subastas/pagar-aplazar-consultar/aplazar-fraccionar-deudas.html)
- **Official page:** [Qué necesito para pagar, aplazar y consultar](https://sede.agenciatributaria.gob.es/Sede/deudas-apremios-embargos-subastas/pagar-aplazar-consultar/que-necesito-pagar-aplazar-consultar.html)

| Node | Type | What it is |
|---|---|---|
| `tax-debt-deferral` | `Procedure` | Deferral or instalment plan for a tax debt |
| `aeat` | `Agency` | Spanish state tax agency |
| `law-58-2003-art-65` | `Article` | Art. 65: deferral and instalments |
| `law-58-2003` | `Norm` | [Ley 58/2003, General Tributaria](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186) |
| `law-58-2003-art-82` | `Article` | Art. 82: guarantees |
| `rd-939-2005-art-46` | `Article` | Art. 46: content of the request |
| `rd-939-2005` | `Norm` | [Real Decreto 939/2005, Reglamento General de Recaudación](https://www.boe.es/buscar/act.php?id=BOE-A-2005-14803) |
| `rd-939-2005-art-51` | `Article` | Art. 51: processing |
| `order-hfp-311-2023-art-2` | `Article` | Art. 2: guarantee exemption up to 50,000 euros |
| `order-hfp-311-2023` | `Norm` | [Orden HFP/311/2023, límite exento de garantía en aplazamientos](https://www.boe.es/buscar/act.php?id=BOE-A-2023-8119) |
| `page-defer` | `OfficialPage` | [Aplazar y fraccionar deudas](https://sede.agenciatributaria.gob.es/Sede/deudas-apremios-embargos-subastas/pagar-aplazar-consultar/aplazar-fraccionar-deudas.html) |
| `page-needs` | `OfficialPage` | [Qué necesito para pagar, aplazar y consultar](https://sede.agenciatributaria.gob.es/Sede/deudas-apremios-embargos-subastas/pagar-aplazar-consultar/que-necesito-pagar-aplazar-consultar.html) |
| `identify-debts` | `Step` | Identify yourself in the debt service |
| `electronic-identification` | `Document` | Accepted electronic identification (certificate, Cl@ve or, for Renta WEB, a reference number) |
| `online` | `Channel` | Online |
| `submit-deferral-request` | `Step` | File the request naming the debt, reasons and proposed schedule |
| `hardship-evidence` | `Document` | Justification of temporary financial difficulty |
| `direct-debit-order` | `Document` | Bank direct debit order, where compulsory |
| `attach-self-assessment` | `Step` | Attach the self-assessment behind the debt |
| `self-assessment-not-held` | `Requirement` | The debt comes from a self-assessment the administration does not already hold |
| `self-assessment-form` | `Document` | Completed official self-assessment form |
| `offer-guarantee` | `Step` | Offer a guarantee or justify a waiver |
| `debt-over-50000` | `Requirement` | The accumulated debt exceeds 50,000 euros |
| `guarantee-commitment` | `Document` | Commitment of bank guarantee or surety insurance, or the documents for another guarantee or waiver |
| `pay-proposed-instalments` | `Step` | Pay the proposed instalments while the request is processed |
| `schedule-proposed` | `Requirement` | The request proposes payment dates, or the agency sets a provisional schedule |
| `acknowledge-pending-notifications` | `Step` | Acknowledge pending notifications before using the online service |
| `notification-pending-acknowledgement` | `Requirement` | A notification is pending acknowledgement |

Edges:

- `tax-debt-deferral` `competence_of` → `aeat`
- `law-58-2003-art-65` `part_of` → `law-58-2003`
- `tax-debt-deferral` `regulated_by` → `law-58-2003-art-65`, `law-58-2003-art-82`, `rd-939-2005-art-46`, `rd-939-2005-art-51`, `order-hfp-311-2023-art-2`
- `law-58-2003-art-82` `part_of` → `law-58-2003`
- `rd-939-2005-art-46` `part_of` → `rd-939-2005`
- `rd-939-2005-art-51` `part_of` → `rd-939-2005`
- `order-hfp-311-2023-art-2` `part_of` → `order-hfp-311-2023`
- `tax-debt-deferral` `has_step` → `identify-debts`, `submit-deferral-request`, `attach-self-assessment`, `offer-guarantee`, `pay-proposed-instalments`
- `identify-debts` `done_at` → `page-needs`
- `identify-debts` `requires` → `electronic-identification`
- `identify-debts` `via` → `online`
- `submit-deferral-request` `done_at` → `page-defer`
- `submit-deferral-request` `via` → `online`
- `submit-deferral-request` `requires` → `hardship-evidence`, `direct-debit-order`
- `attach-self-assessment` `applies_if` → `self-assessment-not-held`
- `attach-self-assessment` `requires` → `self-assessment-form`
- `offer-guarantee` `applies_if` → `debt-over-50000`
- `offer-guarantee` `requires` → `guarantee-commitment`
- `pay-proposed-instalments` `applies_if` → `schedule-proposed`
- `identify-debts` `precedes` → `submit-deferral-request`
- `submit-deferral-request` `precedes` → `pay-proposed-instalments`
- `tax-debt-deferral` `has_step` → `acknowledge-pending-notifications`
- `acknowledge-pending-notifications` `applies_if` → `notification-pending-acknowledgement`
- `acknowledge-pending-notifications` `precedes` → `submit-deferral-request`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The transitory financial difficulty and the excluded kinds of debt are conditions on the whole procedure; the pair Procedure to Requirement does not exist.<br>The request deadlines, which depend on the collection period, cannot be expressed.<br>The 50,000 euro threshold is an amount that cannot be expressed other than as free text.<br>Bank guarantee, other guarantee and waiver are alternatives, each with its own documents; the alternative cannot be expressed.<br>Interest accrual, the effect of a voluntary-period request on enforcement, and the grant or refusal decision cannot be expressed. |

```yaml
procedure: tax-debt-deferral
domain: personal-taxation
coverage: "partial"
missing:
  - "The transitory financial difficulty and the excluded kinds of debt are conditions on the whole procedure; the pair Procedure to Requirement does not exist."
  - "The request deadlines, which depend on the collection period, cannot be expressed."
  - "The 50,000 euro threshold is an amount that cannot be expressed other than as free text."
  - "Bank guarantee, other guarantee and waiver are alternatives, each with its own documents; the alternative cannot be expressed."
  - "Interest accrual, the effect of a voluntary-period request on enforcement, and the grant or refusal decision cannot be expressed."
nodes:
  - {id: tax-debt-deferral, type: Procedure}
  - {id: aeat, type: Agency}
  - {id: law-58-2003-art-65, type: Article}
  - {id: law-58-2003, type: Norm}
  - {id: law-58-2003-art-82, type: Article}
  - {id: rd-939-2005-art-46, type: Article}
  - {id: rd-939-2005, type: Norm}
  - {id: rd-939-2005-art-51, type: Article}
  - {id: order-hfp-311-2023-art-2, type: Article}
  - {id: order-hfp-311-2023, type: Norm}
  - {id: page-defer, type: OfficialPage}
  - {id: page-needs, type: OfficialPage}
  - {id: identify-debts, type: Step}
  - {id: electronic-identification, type: Document}
  - {id: online, type: Channel}
  - {id: submit-deferral-request, type: Step}
  - {id: hardship-evidence, type: Document}
  - {id: direct-debit-order, type: Document}
  - {id: attach-self-assessment, type: Step}
  - {id: self-assessment-not-held, type: Requirement}
  - {id: self-assessment-form, type: Document}
  - {id: offer-guarantee, type: Step}
  - {id: debt-over-50000, type: Requirement}
  - {id: guarantee-commitment, type: Document}
  - {id: pay-proposed-instalments, type: Step}
  - {id: schedule-proposed, type: Requirement}
  - {id: acknowledge-pending-notifications, type: Step}
  - {id: notification-pending-acknowledgement, type: Requirement}
edges:
  - {from: tax-debt-deferral, relation: competence_of, to: aeat}
  - {from: law-58-2003-art-65, relation: part_of, to: law-58-2003}
  - {from: tax-debt-deferral, relation: regulated_by, to: law-58-2003-art-65}
  - {from: law-58-2003-art-82, relation: part_of, to: law-58-2003}
  - {from: tax-debt-deferral, relation: regulated_by, to: law-58-2003-art-82}
  - {from: rd-939-2005-art-46, relation: part_of, to: rd-939-2005}
  - {from: tax-debt-deferral, relation: regulated_by, to: rd-939-2005-art-46}
  - {from: rd-939-2005-art-51, relation: part_of, to: rd-939-2005}
  - {from: tax-debt-deferral, relation: regulated_by, to: rd-939-2005-art-51}
  - {from: order-hfp-311-2023-art-2, relation: part_of, to: order-hfp-311-2023}
  - {from: tax-debt-deferral, relation: regulated_by, to: order-hfp-311-2023-art-2}
  - {from: tax-debt-deferral, relation: has_step, to: identify-debts}
  - {from: identify-debts, relation: done_at, to: page-needs}
  - {from: identify-debts, relation: requires, to: electronic-identification}
  - {from: identify-debts, relation: via, to: online}
  - {from: tax-debt-deferral, relation: has_step, to: submit-deferral-request}
  - {from: submit-deferral-request, relation: done_at, to: page-defer}
  - {from: submit-deferral-request, relation: via, to: online}
  - {from: submit-deferral-request, relation: requires, to: hardship-evidence}
  - {from: submit-deferral-request, relation: requires, to: direct-debit-order}
  - {from: tax-debt-deferral, relation: has_step, to: attach-self-assessment}
  - {from: attach-self-assessment, relation: applies_if, to: self-assessment-not-held}
  - {from: attach-self-assessment, relation: requires, to: self-assessment-form}
  - {from: tax-debt-deferral, relation: has_step, to: offer-guarantee}
  - {from: offer-guarantee, relation: applies_if, to: debt-over-50000}
  - {from: offer-guarantee, relation: requires, to: guarantee-commitment}
  - {from: tax-debt-deferral, relation: has_step, to: pay-proposed-instalments}
  - {from: pay-proposed-instalments, relation: applies_if, to: schedule-proposed}
  - {from: identify-debts, relation: precedes, to: submit-deferral-request}
  - {from: submit-deferral-request, relation: precedes, to: pay-proposed-instalments}
  - {from: tax-debt-deferral, relation: has_step, to: acknowledge-pending-notifications}
  - {from: acknowledge-pending-notifications, relation: applies_if, to: notification-pending-acknowledgement}
  - {from: acknowledge-pending-notifications, relation: precedes, to: submit-deferral-request}
```

### Change of tax address (*Comunicación del cambio de domicilio fiscal*)

The taxpayer tells the tax agency their new habitual residence; until then the change has no effect towards the administration. Persons outside the business census have three months and use modelo 030, or use the income tax return if its filing period ends first. Persons who must be in the business census have one month and use modelo 036.

- **Competent agency:** Agencia Estatal de Administración Tributaria (AEAT), the Spanish state tax agency
- **Regulating norm:** [Ley 58/2003, General Tributaria, art. 48](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186)
- **Regulating norm:** [Real Decreto 1065/2007, Reglamento General de gestión e inspección tributaria, art. 17](https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984)
- **Regulating norm:** [Orden EHA/3695/2007, modelo 030, art. 4](https://www.boe.es/buscar/act.php?id=BOE-A-2007-21842)
- **Regulating norm:** [Orden EHA/3695/2007, modelo 030, art. 7](https://www.boe.es/buscar/act.php?id=BOE-A-2007-21842)
- **Official page:** [Cómo comunicar el cambio de mi domicilio fiscal](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/domicilio-ciudadanos/comunicar-cambio-domicilio-fiscal.html)
- **Official page:** [Cómo y dónde presentar la declaración censal (modelo 030)](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-datos-personales-domicilio/presentar-declaracion-censal.html)
- **Official page:** [Censos, NIF y domicilio fiscal](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal.html)

| Node | Type | What it is |
|---|---|---|
| `tax-address-change` | `Procedure` | Change of tax address |
| `aeat` | `Agency` | Spanish state tax agency |
| `law-58-2003-art-48` | `Article` | Art. 48: tax address |
| `law-58-2003` | `Norm` | [Ley 58/2003, General Tributaria](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186) |
| `rd-1065-2007-art-17` | `Article` | Art. 17: duty and time limit to report it |
| `rd-1065-2007` | `Norm` | [Real Decreto 1065/2007, Reglamento General de gestión e inspección tributaria](https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984) |
| `order-eha-3695-2007-art-4` | `Article` | Art. 4: how and where to file modelo 030 |
| `order-eha-3695-2007` | `Norm` | [Orden EHA/3695/2007, modelo 030](https://www.boe.es/buscar/act.php?id=BOE-A-2007-21842) |
| `order-eha-3695-2007-art-7` | `Article` | Art. 7: reporting by telephone |
| `page-address` | `OfficialPage` | [Cómo comunicar el cambio de mi domicilio fiscal](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/domicilio-ciudadanos/comunicar-cambio-domicilio-fiscal.html) |
| `page-030-filing` | `OfficialPage` | [Cómo y dónde presentar la declaración censal (modelo 030)](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/tramites-censales-relacionados-datos-personales-domicilio/presentar-declaracion-censal.html) |
| `page-census` | `OfficialPage` | [Censos, NIF y domicilio fiscal](https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal.html) |
| `file-modelo-030` | `Step` | Report the new address with modelo 030 or Mis datos censales |
| `outside-business-census` | `Requirement` | The person does not belong to the business and withholders census |
| `modelo-030` | `FormOrFee` | Modelo 030, census declaration for personal data and address |
| `online` | `Channel` | Online |
| `file-030-on-paper` | `Step` | Hand in or post the printed modelo 030 to the tax office |
| `in-person` | `Channel` | In person |
| `by-post` | `Channel` | By post |
| `report-by-phone` | `Step` | Report the change by telephone with an appointment |
| `by-phone` | `Channel` | By phone |
| `file-modelo-036` | `Step` | Report the new address with a census modification (modelo 036) |
| `in-business-census` | `Requirement` | The person must be in the business, professional and withholders census |
| `modelo-036` | `FormOrFee` | Modelo 036, business census declaration |
| `change-of-residence` | `LifeEvent` | Moving to a new habitual residence |

Edges:

- `tax-address-change` `competence_of` → `aeat`
- `law-58-2003-art-48` `part_of` → `law-58-2003`
- `tax-address-change` `regulated_by` → `law-58-2003-art-48`, `rd-1065-2007-art-17`, `order-eha-3695-2007-art-4`, `order-eha-3695-2007-art-7`
- `rd-1065-2007-art-17` `part_of` → `rd-1065-2007`
- `order-eha-3695-2007-art-4` `part_of` → `order-eha-3695-2007`
- `order-eha-3695-2007-art-7` `part_of` → `order-eha-3695-2007`
- `tax-address-change` `has_step` → `file-modelo-030`, `file-030-on-paper`, `report-by-phone`, `file-modelo-036`
- `file-modelo-030` `done_at` → `page-address`
- `file-modelo-030` `applies_if` → `outside-business-census`
- `file-modelo-030` `requires` → `modelo-030`
- `file-modelo-030` `via` → `online`
- `file-030-on-paper` `done_at` → `page-030-filing`
- `file-030-on-paper` `applies_if` → `outside-business-census`
- `file-030-on-paper` `requires` → `modelo-030`
- `file-030-on-paper` `via` → `in-person`, `by-post`
- `report-by-phone` `applies_if` → `outside-business-census`
- `report-by-phone` `via` → `by-phone`
- `file-modelo-036` `done_at` → `page-census`
- `file-modelo-036` `applies_if` → `in-business-census`
- `file-modelo-036` `requires` → `modelo-036`
- `file-modelo-036` `via` → `online`
- `change-of-residence` `involves` → `tax-address-change`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The three-month and one-month deadlines cannot be expressed.<br>Reporting the address in the income tax return, when its filing period ends first, would need the pair Step to Procedure, which does not exist.<br>Spouses signing a single modelo 030 is a variant that cannot be expressed.<br>Modelo 030, telephone and Mis datos censales are alternative ways; the alternative cannot be expressed.<br>The lack of effect towards the administration until the change is reported cannot be expressed. |

```yaml
procedure: tax-address-change
domain: personal-taxation
coverage: "partial"
missing:
  - "The three-month and one-month deadlines cannot be expressed."
  - "Reporting the address in the income tax return, when its filing period ends first, would need the pair Step to Procedure, which does not exist."
  - "Spouses signing a single modelo 030 is a variant that cannot be expressed."
  - "Modelo 030, telephone and Mis datos censales are alternative ways; the alternative cannot be expressed."
  - "The lack of effect towards the administration until the change is reported cannot be expressed."
nodes:
  - {id: tax-address-change, type: Procedure}
  - {id: aeat, type: Agency}
  - {id: law-58-2003-art-48, type: Article}
  - {id: law-58-2003, type: Norm}
  - {id: rd-1065-2007-art-17, type: Article}
  - {id: rd-1065-2007, type: Norm}
  - {id: order-eha-3695-2007-art-4, type: Article}
  - {id: order-eha-3695-2007, type: Norm}
  - {id: order-eha-3695-2007-art-7, type: Article}
  - {id: page-address, type: OfficialPage}
  - {id: page-030-filing, type: OfficialPage}
  - {id: page-census, type: OfficialPage}
  - {id: file-modelo-030, type: Step}
  - {id: outside-business-census, type: Requirement}
  - {id: modelo-030, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: file-030-on-paper, type: Step}
  - {id: in-person, type: Channel}
  - {id: by-post, type: Channel}
  - {id: report-by-phone, type: Step}
  - {id: by-phone, type: Channel}
  - {id: file-modelo-036, type: Step}
  - {id: in-business-census, type: Requirement}
  - {id: modelo-036, type: FormOrFee}
  - {id: change-of-residence, type: LifeEvent}
edges:
  - {from: tax-address-change, relation: competence_of, to: aeat}
  - {from: law-58-2003-art-48, relation: part_of, to: law-58-2003}
  - {from: tax-address-change, relation: regulated_by, to: law-58-2003-art-48}
  - {from: rd-1065-2007-art-17, relation: part_of, to: rd-1065-2007}
  - {from: tax-address-change, relation: regulated_by, to: rd-1065-2007-art-17}
  - {from: order-eha-3695-2007-art-4, relation: part_of, to: order-eha-3695-2007}
  - {from: tax-address-change, relation: regulated_by, to: order-eha-3695-2007-art-4}
  - {from: order-eha-3695-2007-art-7, relation: part_of, to: order-eha-3695-2007}
  - {from: tax-address-change, relation: regulated_by, to: order-eha-3695-2007-art-7}
  - {from: tax-address-change, relation: has_step, to: file-modelo-030}
  - {from: file-modelo-030, relation: done_at, to: page-address}
  - {from: file-modelo-030, relation: applies_if, to: outside-business-census}
  - {from: file-modelo-030, relation: requires, to: modelo-030}
  - {from: file-modelo-030, relation: via, to: online}
  - {from: tax-address-change, relation: has_step, to: file-030-on-paper}
  - {from: file-030-on-paper, relation: done_at, to: page-030-filing}
  - {from: file-030-on-paper, relation: applies_if, to: outside-business-census}
  - {from: file-030-on-paper, relation: requires, to: modelo-030}
  - {from: file-030-on-paper, relation: via, to: in-person}
  - {from: file-030-on-paper, relation: via, to: by-post}
  - {from: tax-address-change, relation: has_step, to: report-by-phone}
  - {from: report-by-phone, relation: applies_if, to: outside-business-census}
  - {from: report-by-phone, relation: via, to: by-phone}
  - {from: tax-address-change, relation: has_step, to: file-modelo-036}
  - {from: file-modelo-036, relation: done_at, to: page-census}
  - {from: file-modelo-036, relation: applies_if, to: in-business-census}
  - {from: file-modelo-036, relation: requires, to: modelo-036}
  - {from: file-modelo-036, relation: via, to: online}
  - {from: change-of-residence, relation: involves, to: tax-address-change}
```

## Employment

### Registering as a jobseeker (*Inscripción como demandante de empleo*)

Registration with the public employment service for the person's home address: the regional service, or SEPE in Ceuta and Melilla. It must be kept up for as long as any unemployment benefit is being paid, otherwise payment is suspended.

- **Competent agency:** Servicio público de empleo autonómico (regional public employment service); Servicio Público de Empleo Estatal, SEPE (state public employment service), in Ceuta and Melilla
- **Regulating norm:** [Ley 3/2023, de Empleo, arts. 3 and 58](https://www.boe.es/buscar/act.php?id=BOE-A-2023-5365)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, Ley General de la Seguridad Social, art. 299](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Official page:** [SEPE FAQ: how to apply for the jobseeker card](https://www.sepe.es/HomeSepe/preguntas-frecuentes/detalle-pregunta?detail=/preguntas/prestaciones-por-desempleo/las-10-preguntas-mas-frecuentes/como-solicito-la-tarjeta-de-demanda-de-empleo)
- **Official page:** [SEPE FAQ on unemployment benefits](https://www.sepe.es/HomeSepe/preguntas-frecuentes/preguntas-frecuentes-prestaciones-desempleo.html)

| Node | Type | What it is |
|---|---|---|
| `jobseeker-registration` | `Procedure` | Registering as a jobseeker |
| `job-loss` | `LifeEvent` | Losing a job |
| `register-at-employment-office` | `Step` | Register in person at the employment office for the home address |
| `renew-jobseeker-registration` | `Step` | Renew the registration on the dates the employment service sets |
| `identity-document` | `Document` | Identity document |
| `residence-or-work-permit` | `Document` | Residence or work permit (foreigners) |
| `social-security-card` | `Document` | Social Security card |
| `qualification-certificates` | `Document` | Proof of professional or academic qualifications, if any |
| `in-person` | `Channel` | In person |
| `regional-employment-service` | `Agency` | Regional public employment service |
| `sepe` | `Agency` | Servicio Público de Empleo Estatal |
| `law-3-2023` | `Norm` | [Ley 3/2023, de Empleo](https://www.boe.es/buscar/act.php?id=BOE-A-2023-5365) |
| `law-3-2023-art-3` | `Article` | Art. 3, basic concepts including jobseekers and the activity agreement |
| `law-3-2023-art-58` | `Article` | Art. 58, commitments of jobseekers |
| `rdl-8-2015` | `Norm` | [Real Decreto Legislativo 8/2015](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724) |
| `rdl-8-2015-art-299` | `Article` | Art. 299, duties of jobseekers and benefit claimants |
| `sepe-jobseeker-card-faq` | `OfficialPage` | [SEPE FAQ on the jobseeker card](https://www.sepe.es/HomeSepe/preguntas-frecuentes/detalle-pregunta?detail=/preguntas/prestaciones-por-desempleo/las-10-preguntas-mas-frecuentes/como-solicito-la-tarjeta-de-demanda-de-empleo) |
| `sepe-unemployment-faq` | `OfficialPage` | [SEPE FAQ on unemployment benefits](https://www.sepe.es/HomeSepe/preguntas-frecuentes/preguntas-frecuentes-prestaciones-desempleo.html) |

Edges:

- `job-loss` `involves` → `jobseeker-registration`
- `jobseeker-registration` `has_step` → `register-at-employment-office`, `renew-jobseeker-registration`
- `register-at-employment-office` `precedes` → `renew-jobseeker-registration`
- `register-at-employment-office` `requires` → `identity-document`, `residence-or-work-permit`, `social-security-card`, `qualification-certificates`
- `register-at-employment-office` `via` → `in-person`
- `register-at-employment-office` `done_at` → `sepe-jobseeker-card-faq`
- `renew-jobseeker-registration` `done_at` → `sepe-unemployment-faq`
- `jobseeker-registration` `competence_of` → `regional-employment-service`, `sepe`
- `jobseeker-registration` `regulated_by` → `law-3-2023-art-3`, `law-3-2023-art-58`, `rdl-8-2015-art-299`
- `law-3-2023-art-3` `part_of` → `law-3-2023`
- `law-3-2023-art-58` `part_of` → `law-3-2023`
- `rdl-8-2015-art-299` `part_of` → `rdl-8-2015`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Which employment service is competent depends on the home address; a condition on competence_of (Procedure -> Agency) cannot be expressed.<br>The residence or work permit is needed only by foreigners, and the Social Security card from them only if they worked in Spain before; a condition on a single document has no allowed pair.<br>The duty to renew the registration on set dates, and suspension of benefit payment if it lapses, cannot be expressed.<br>A registration lapsed for less than 180 days is reactivated by the services themselves when a benefit is resumed; this automatic alternative to the steps cannot be expressed.<br>Collective registration without attending the office in temporary layoff procedures is an alternative way of doing the step that cannot be expressed. |

```yaml
procedure: jobseeker-registration
domain: employment
coverage: "partial"
missing:
  - "Which employment service is competent depends on the home address; a condition on competence_of (Procedure -> Agency) cannot be expressed."
  - "The residence or work permit is needed only by foreigners, and the Social Security card from them only if they worked in Spain before; a condition on a single document has no allowed pair."
  - "The duty to renew the registration on set dates, and suspension of benefit payment if it lapses, cannot be expressed."
  - "A registration lapsed for less than 180 days is reactivated by the services themselves when a benefit is resumed; this automatic alternative to the steps cannot be expressed."
  - "Collective registration without attending the office in temporary layoff procedures is an alternative way of doing the step that cannot be expressed."
nodes:
  - {id: jobseeker-registration, type: Procedure}
  - {id: job-loss, type: LifeEvent}
  - {id: register-at-employment-office, type: Step}
  - {id: renew-jobseeker-registration, type: Step}
  - {id: identity-document, type: Document}
  - {id: residence-or-work-permit, type: Document}
  - {id: social-security-card, type: Document}
  - {id: qualification-certificates, type: Document}
  - {id: in-person, type: Channel}
  - {id: regional-employment-service, type: Agency}
  - {id: sepe, type: Agency}
  - {id: law-3-2023, type: Norm}
  - {id: law-3-2023-art-3, type: Article}
  - {id: law-3-2023-art-58, type: Article}
  - {id: rdl-8-2015, type: Norm}
  - {id: rdl-8-2015-art-299, type: Article}
  - {id: sepe-jobseeker-card-faq, type: OfficialPage}
  - {id: sepe-unemployment-faq, type: OfficialPage}
edges:
  - {from: job-loss, relation: involves, to: jobseeker-registration}
  - {from: jobseeker-registration, relation: has_step, to: register-at-employment-office}
  - {from: jobseeker-registration, relation: has_step, to: renew-jobseeker-registration}
  - {from: register-at-employment-office, relation: precedes, to: renew-jobseeker-registration}
  - {from: register-at-employment-office, relation: requires, to: identity-document}
  - {from: register-at-employment-office, relation: requires, to: residence-or-work-permit}
  - {from: register-at-employment-office, relation: requires, to: social-security-card}
  - {from: register-at-employment-office, relation: requires, to: qualification-certificates}
  - {from: register-at-employment-office, relation: via, to: in-person}
  - {from: register-at-employment-office, relation: done_at, to: sepe-jobseeker-card-faq}
  - {from: renew-jobseeker-registration, relation: done_at, to: sepe-unemployment-faq}
  - {from: jobseeker-registration, relation: competence_of, to: regional-employment-service}
  - {from: jobseeker-registration, relation: competence_of, to: sepe}
  - {from: jobseeker-registration, relation: regulated_by, to: law-3-2023-art-3}
  - {from: jobseeker-registration, relation: regulated_by, to: law-3-2023-art-58}
  - {from: law-3-2023-art-3, relation: part_of, to: law-3-2023}
  - {from: law-3-2023-art-58, relation: part_of, to: law-3-2023}
  - {from: jobseeker-registration, relation: regulated_by, to: rdl-8-2015-art-299}
  - {from: rdl-8-2015-art-299, relation: part_of, to: rdl-8-2015}
```

### Claiming the contributory unemployment benefit (*Prestación contributiva por desempleo*)

Benefit for employees who become legally unemployed with at least 360 days of unemployment contributions in the previous six years. Claim within 15 working days (counted after any paid untaken holiday); a late claim loses the days of delay. The daily amount is 70% of the base for the first 180 days and 60% afterwards, within legal limits.

- **Competent agency:** Servicio Público de Empleo Estatal, SEPE (state public employment service)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, Ley General de la Seguridad Social, arts. 266 to 269](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Official page:** [SEPE: contributory benefit after more than a year of work](https://www.sepe.es/HomeSepe/prestaciones-desempleo/prestacion-contributiva/prestacion-contributiva-mas-de-un-anyo.html)

| Node | Type | What it is |
|---|---|---|
| `unemployment-contributory-benefit` | `Procedure` | Claiming the contributory unemployment benefit |
| `jobseeker-registration` | `Procedure` | Registering as a jobseeker |
| `job-loss` | `LifeEvent` | Losing a job |
| `book-benefit-office-appointment` | `Step` | Book an appointment at the benefit office |
| `claim-contributory-benefit` | `Step` | Submit the claim with its documents |
| `provide-company-certificate` | `Step` | Provide the employer's certificate |
| `applying-at-benefit-office` | `Requirement` | The claim is filed at the benefit office |
| `certificate-not-sent-by-employer` | `Requirement` | The employer has not sent the company certificate to SEPE |
| `contributory-benefit-application-form` | `FormOrFee` | Official application form for the contributory benefit |
| `identity-document` | `Document` | Identity document of the claimant and dependent children |
| `bank-account-document` | `Document` | Bank document showing an account held by the claimant |
| `family-register` | `Document` | Family register book or civil registry certificate |
| `company-certificate` | `Document` | Company certificates for the last six months |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `by-post` | `Channel` | By post |
| `by-phone` | `Channel` | By phone |
| `sepe` | `Agency` | Servicio Público de Empleo Estatal |
| `rdl-8-2015` | `Norm` | [Real Decreto Legislativo 8/2015](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724) |
| `rdl-8-2015-art-266` | `Article` | Art. 266, entitlement requirements |
| `rdl-8-2015-art-267` | `Article` | Art. 267, legal situation of unemployment |
| `rdl-8-2015-art-268` | `Article` | Art. 268, claim and start of the right |
| `rdl-8-2015-art-269` | `Article` | Art. 269, duration |
| `sepe-contributory-benefit-page` | `OfficialPage` | [SEPE page on the contributory benefit](https://www.sepe.es/HomeSepe/prestaciones-desempleo/prestacion-contributiva/prestacion-contributiva-mas-de-un-anyo.html) |
| `public-registry-office` | `Channel` | In person at any public registry office |

Edges:

- `job-loss` `involves` → `unemployment-contributory-benefit`
- `unemployment-contributory-benefit` `requires` → `jobseeker-registration`
- `unemployment-contributory-benefit` `has_step` → `book-benefit-office-appointment`, `claim-contributory-benefit`, `provide-company-certificate`
- `book-benefit-office-appointment` `precedes` → `claim-contributory-benefit`
- `book-benefit-office-appointment` `applies_if` → `applying-at-benefit-office`
- `book-benefit-office-appointment` `via` → `online`, `by-phone`
- `claim-contributory-benefit` `requires` → `contributory-benefit-application-form`, `identity-document`, `bank-account-document`, `family-register`
- `claim-contributory-benefit` `via` → `online`, `in-person`, `by-post`
- `provide-company-certificate` `applies_if` → `certificate-not-sent-by-employer`
- `provide-company-certificate` `requires` → `company-certificate`
- `book-benefit-office-appointment` `done_at` → `sepe-contributory-benefit-page`
- `claim-contributory-benefit` `done_at` → `sepe-contributory-benefit-page`
- `provide-company-certificate` `done_at` → `sepe-contributory-benefit-page`
- `unemployment-contributory-benefit` `competence_of` → `sepe`
- `unemployment-contributory-benefit` `regulated_by` → `rdl-8-2015-art-266`, `rdl-8-2015-art-267`, `rdl-8-2015-art-268`, `rdl-8-2015-art-269`
- `rdl-8-2015-art-266` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-267` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-268` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-269` `part_of` → `rdl-8-2015`
- `claim-contributory-benefit` `via` → `public-registry-office`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Entitlement conditions (360 days contributed, legal unemployment, below ordinary retirement age, no incompatible work or pension) apply to the whole procedure; applies_if is allowed only from a Step.<br>The 15 working day deadline, its later start after paid untaken holiday, and the loss of days for a late claim cannot be expressed.<br>Duration scaled to days contributed, the amount percentages and the monthly payment cannot be expressed.<br>Identity can be shown with alternative documents that differ by nationality; alternatives between documents cannot be expressed.<br>The family register book or birth certificate relates to the children listed on the claim; a condition on a single document has no allowed pair.<br>The activity agreement is included in the application form; a document signed or produced within a step cannot be expressed.<br>Seafarers have their claim handled by the Instituto Social de la Marina; a condition on competence_of cannot be expressed. |

```yaml
procedure: unemployment-contributory-benefit
domain: employment
coverage: "partial"
missing:
  - "Entitlement conditions (360 days contributed, legal unemployment, below ordinary retirement age, no incompatible work or pension) apply to the whole procedure; applies_if is allowed only from a Step."
  - "The 15 working day deadline, its later start after paid untaken holiday, and the loss of days for a late claim cannot be expressed."
  - "Duration scaled to days contributed, the amount percentages and the monthly payment cannot be expressed."
  - "Identity can be shown with alternative documents that differ by nationality; alternatives between documents cannot be expressed."
  - "The family register book or birth certificate relates to the children listed on the claim; a condition on a single document has no allowed pair."
  - "The activity agreement is included in the application form; a document signed or produced within a step cannot be expressed."
  - "Seafarers have their claim handled by the Instituto Social de la Marina; a condition on competence_of cannot be expressed."
nodes:
  - {id: unemployment-contributory-benefit, type: Procedure}
  - {id: jobseeker-registration, type: Procedure}
  - {id: job-loss, type: LifeEvent}
  - {id: book-benefit-office-appointment, type: Step}
  - {id: claim-contributory-benefit, type: Step}
  - {id: provide-company-certificate, type: Step}
  - {id: applying-at-benefit-office, type: Requirement}
  - {id: certificate-not-sent-by-employer, type: Requirement}
  - {id: contributory-benefit-application-form, type: FormOrFee}
  - {id: identity-document, type: Document}
  - {id: bank-account-document, type: Document}
  - {id: family-register, type: Document}
  - {id: company-certificate, type: Document}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: by-post, type: Channel}
  - {id: by-phone, type: Channel}
  - {id: sepe, type: Agency}
  - {id: rdl-8-2015, type: Norm}
  - {id: rdl-8-2015-art-266, type: Article}
  - {id: rdl-8-2015-art-267, type: Article}
  - {id: rdl-8-2015-art-268, type: Article}
  - {id: rdl-8-2015-art-269, type: Article}
  - {id: sepe-contributory-benefit-page, type: OfficialPage}
  - {id: public-registry-office, type: Channel}
edges:
  - {from: job-loss, relation: involves, to: unemployment-contributory-benefit}
  - {from: unemployment-contributory-benefit, relation: requires, to: jobseeker-registration}
  - {from: unemployment-contributory-benefit, relation: has_step, to: book-benefit-office-appointment}
  - {from: unemployment-contributory-benefit, relation: has_step, to: claim-contributory-benefit}
  - {from: unemployment-contributory-benefit, relation: has_step, to: provide-company-certificate}
  - {from: book-benefit-office-appointment, relation: precedes, to: claim-contributory-benefit}
  - {from: book-benefit-office-appointment, relation: applies_if, to: applying-at-benefit-office}
  - {from: book-benefit-office-appointment, relation: via, to: online}
  - {from: book-benefit-office-appointment, relation: via, to: by-phone}
  - {from: claim-contributory-benefit, relation: requires, to: contributory-benefit-application-form}
  - {from: claim-contributory-benefit, relation: requires, to: identity-document}
  - {from: claim-contributory-benefit, relation: requires, to: bank-account-document}
  - {from: claim-contributory-benefit, relation: requires, to: family-register}
  - {from: claim-contributory-benefit, relation: via, to: online}
  - {from: claim-contributory-benefit, relation: via, to: in-person}
  - {from: claim-contributory-benefit, relation: via, to: by-post}
  - {from: provide-company-certificate, relation: applies_if, to: certificate-not-sent-by-employer}
  - {from: provide-company-certificate, relation: requires, to: company-certificate}
  - {from: book-benefit-office-appointment, relation: done_at, to: sepe-contributory-benefit-page}
  - {from: claim-contributory-benefit, relation: done_at, to: sepe-contributory-benefit-page}
  - {from: provide-company-certificate, relation: done_at, to: sepe-contributory-benefit-page}
  - {from: unemployment-contributory-benefit, relation: competence_of, to: sepe}
  - {from: unemployment-contributory-benefit, relation: regulated_by, to: rdl-8-2015-art-266}
  - {from: unemployment-contributory-benefit, relation: regulated_by, to: rdl-8-2015-art-267}
  - {from: unemployment-contributory-benefit, relation: regulated_by, to: rdl-8-2015-art-268}
  - {from: unemployment-contributory-benefit, relation: regulated_by, to: rdl-8-2015-art-269}
  - {from: rdl-8-2015-art-266, relation: part_of, to: rdl-8-2015}
  - {from: rdl-8-2015-art-267, relation: part_of, to: rdl-8-2015}
  - {from: rdl-8-2015-art-268, relation: part_of, to: rdl-8-2015}
  - {from: rdl-8-2015-art-269, relation: part_of, to: rdl-8-2015}
  - {from: claim-contributory-benefit, relation: via, to: public-registry-office}
```

### Claiming the unemployment assistance benefit after the contributory one runs out (*Subsidio por desempleo por agotamiento de la prestación contributiva*)

Means- or family-tested support for someone who has used up the contributory benefit. It can only be claimed in the six months after exhaustion (from the next day if claimed within 15 working days), is granted in three-month periods that must be renewed, and pays 95%, then 90%, then 80% of the IPREM reference index.

- **Competent agency:** Servicio Público de Empleo Estatal, SEPE (state public employment service)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, Ley General de la Seguridad Social, arts. 274 to 276](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Official page:** [SEPE: unemployment assistance benefits](https://www.sepe.es/HomeSepe/prestaciones-desempleo/subsidio-desempleo.html)
- **Official page:** [SEPE: assistance after exhausting the contributory benefit](https://www.sepe.es/HomeSepe/prestaciones-desempleo/subsidio-desempleo/subsidio-agotamiento-prestacion-contributiva.html)

| Node | Type | What it is |
|---|---|---|
| `unemployment-assistance-benefit` | `Procedure` | Claiming assistance after the contributory benefit |
| `jobseeker-registration` | `Procedure` | Registering as a jobseeker |
| `contributory-benefit-exhausted` | `LifeEvent` | The contributory benefit runs out |
| `claim-assistance-benefit` | `Step` | Submit the claim with its documents and income declaration |
| `request-assistance-extension` | `Step` | Request the next three-month extension with proof that the conditions still hold |
| `assistance-duration-remaining` | `Requirement` | Three months have been paid and the maximum duration is not used up |
| `assistance-application-form` | `FormOrFee` | Official application form, including the sworn income declaration |
| `identity-document` | `Document` | Identity document of the claimant, partner and dependent children |
| `bank-account-document` | `Document` | Bank document showing an account held by the claimant |
| `family-register` | `Document` | Family register book or civil registry certificate |
| `income-tax-return-copy` | `Document` | Personal income tax return for the last tax year |
| `extension-supporting-documents` | `Document` | Documents showing the access conditions are still met |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `by-post` | `Channel` | By post |
| `sepe` | `Agency` | Servicio Público de Empleo Estatal |
| `rdl-8-2015` | `Norm` | [Real Decreto Legislativo 8/2015](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724) |
| `rdl-8-2015-art-274` | `Article` | Art. 274, beneficiaries |
| `rdl-8-2015-art-275` | `Article` | Art. 275, lack of income and family responsibilities |
| `rdl-8-2015-art-276` | `Article` | Art. 276, claim, start and extension |
| `sepe-assistance-index-page` | `OfficialPage` | [SEPE list of assistance benefits](https://www.sepe.es/HomeSepe/prestaciones-desempleo/subsidio-desempleo.html) |
| `sepe-exhaustion-assistance-page` | `OfficialPage` | [SEPE page on assistance after exhaustion](https://www.sepe.es/HomeSepe/prestaciones-desempleo/subsidio-desempleo/subsidio-agotamiento-prestacion-contributiva.html) |

Edges:

- `contributory-benefit-exhausted` `involves` → `unemployment-assistance-benefit`
- `unemployment-assistance-benefit` `requires` → `jobseeker-registration`
- `unemployment-assistance-benefit` `has_step` → `claim-assistance-benefit`, `request-assistance-extension`
- `claim-assistance-benefit` `precedes` → `request-assistance-extension`
- `claim-assistance-benefit` `requires` → `assistance-application-form`, `identity-document`, `bank-account-document`, `family-register`, `income-tax-return-copy`
- `claim-assistance-benefit` `via` → `online`, `in-person`, `by-post`
- `request-assistance-extension` `applies_if` → `assistance-duration-remaining`
- `request-assistance-extension` `requires` → `extension-supporting-documents`
- `claim-assistance-benefit` `done_at` → `sepe-exhaustion-assistance-page`, `sepe-assistance-index-page`
- `request-assistance-extension` `done_at` → `sepe-exhaustion-assistance-page`
- `unemployment-assistance-benefit` `competence_of` → `sepe`
- `unemployment-assistance-benefit` `regulated_by` → `rdl-8-2015-art-274`, `rdl-8-2015-art-275`, `rdl-8-2015-art-276`
- `rdl-8-2015-art-274` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-275` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-276` `part_of` → `rdl-8-2015`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Having exhausted the contributory benefit is a prerequisite only of this variant; a conditional requires between procedures (Procedure -> Procedure with a condition) cannot be expressed.<br>Conditions on the whole procedure (lack of income or family responsibilities, extra rule for people under 45) cannot be expressed: applies_if is allowed only from a Step.<br>The six month and 15 working day windows, and the 15 working day window for each renewal, cannot be expressed.<br>Maximum duration by age, family responsibilities and prior benefit length, and the amount percentages, cannot be expressed.<br>The other assistance variants (insufficient contributions, over 52, returned emigrants, violence victims, agricultural schemes) have their own conditions; alternative variants of one procedure cannot be expressed.<br>The renewal step repeats every three months; repetition cannot be expressed.<br>Identity can be shown with alternative documents that differ by nationality; alternatives between documents cannot be expressed. |

```yaml
procedure: unemployment-assistance-benefit
domain: employment
coverage: "partial"
missing:
  - "Having exhausted the contributory benefit is a prerequisite only of this variant; a conditional requires between procedures (Procedure -> Procedure with a condition) cannot be expressed."
  - "Conditions on the whole procedure (lack of income or family responsibilities, extra rule for people under 45) cannot be expressed: applies_if is allowed only from a Step."
  - "The six month and 15 working day windows, and the 15 working day window for each renewal, cannot be expressed."
  - "Maximum duration by age, family responsibilities and prior benefit length, and the amount percentages, cannot be expressed."
  - "The other assistance variants (insufficient contributions, over 52, returned emigrants, violence victims, agricultural schemes) have their own conditions; alternative variants of one procedure cannot be expressed."
  - "The renewal step repeats every three months; repetition cannot be expressed."
  - "Identity can be shown with alternative documents that differ by nationality; alternatives between documents cannot be expressed."
nodes:
  - {id: unemployment-assistance-benefit, type: Procedure}
  - {id: jobseeker-registration, type: Procedure}
  - {id: contributory-benefit-exhausted, type: LifeEvent}
  - {id: claim-assistance-benefit, type: Step}
  - {id: request-assistance-extension, type: Step}
  - {id: assistance-duration-remaining, type: Requirement}
  - {id: assistance-application-form, type: FormOrFee}
  - {id: identity-document, type: Document}
  - {id: bank-account-document, type: Document}
  - {id: family-register, type: Document}
  - {id: income-tax-return-copy, type: Document}
  - {id: extension-supporting-documents, type: Document}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: by-post, type: Channel}
  - {id: sepe, type: Agency}
  - {id: rdl-8-2015, type: Norm}
  - {id: rdl-8-2015-art-274, type: Article}
  - {id: rdl-8-2015-art-275, type: Article}
  - {id: rdl-8-2015-art-276, type: Article}
  - {id: sepe-assistance-index-page, type: OfficialPage}
  - {id: sepe-exhaustion-assistance-page, type: OfficialPage}
edges:
  - {from: contributory-benefit-exhausted, relation: involves, to: unemployment-assistance-benefit}
  - {from: unemployment-assistance-benefit, relation: requires, to: jobseeker-registration}
  - {from: unemployment-assistance-benefit, relation: has_step, to: claim-assistance-benefit}
  - {from: unemployment-assistance-benefit, relation: has_step, to: request-assistance-extension}
  - {from: claim-assistance-benefit, relation: precedes, to: request-assistance-extension}
  - {from: claim-assistance-benefit, relation: requires, to: assistance-application-form}
  - {from: claim-assistance-benefit, relation: requires, to: identity-document}
  - {from: claim-assistance-benefit, relation: requires, to: bank-account-document}
  - {from: claim-assistance-benefit, relation: requires, to: family-register}
  - {from: claim-assistance-benefit, relation: requires, to: income-tax-return-copy}
  - {from: claim-assistance-benefit, relation: via, to: online}
  - {from: claim-assistance-benefit, relation: via, to: in-person}
  - {from: claim-assistance-benefit, relation: via, to: by-post}
  - {from: request-assistance-extension, relation: applies_if, to: assistance-duration-remaining}
  - {from: request-assistance-extension, relation: requires, to: extension-supporting-documents}
  - {from: claim-assistance-benefit, relation: done_at, to: sepe-exhaustion-assistance-page}
  - {from: claim-assistance-benefit, relation: done_at, to: sepe-assistance-index-page}
  - {from: request-assistance-extension, relation: done_at, to: sepe-exhaustion-assistance-page}
  - {from: unemployment-assistance-benefit, relation: competence_of, to: sepe}
  - {from: unemployment-assistance-benefit, relation: regulated_by, to: rdl-8-2015-art-274}
  - {from: unemployment-assistance-benefit, relation: regulated_by, to: rdl-8-2015-art-275}
  - {from: unemployment-assistance-benefit, relation: regulated_by, to: rdl-8-2015-art-276}
  - {from: rdl-8-2015-art-274, relation: part_of, to: rdl-8-2015}
  - {from: rdl-8-2015-art-275, relation: part_of, to: rdl-8-2015}
  - {from: rdl-8-2015-art-276, relation: part_of, to: rdl-8-2015}
```

### Claiming the birth and childcare benefit (*Prestación por nacimiento y cuidado de menor*)

Social Security allowance of 100% of the contribution-based daily rate paid during leave for a birth, adoption or foster care, for employees (the self-employed are also covered). Each parent has 20 weeks, 34 for a single parent, the first six compulsory and right after the birth. The regulation gives the authority 30 days to decide.

- **Competent agency:** Instituto Nacional de la Seguridad Social, INSS (national social security institute)
- **Regulating norm:** [Real Decreto Legislativo 8/2015, Ley General de la Seguridad Social, arts. 177 and 178](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724)
- **Regulating norm:** [Real Decreto 295/2009, prestaciones económicas por maternidad y paternidad, art. 14](https://www.boe.es/buscar/act.php?id=BOE-A-2009-4724)
- **Regulating norm:** [Real Decreto Legislativo 2/2015, Estatuto de los Trabajadores, art. 48](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430)
- **Official page:** [Seguridad Social: birth and child care](https://www.seg-social.es/wps/portal/wss/internet/Trabajadores/PrestacionesPensionesTrabajadores/6b96a085-4dc0-47af-b2cb-97e00716791e)
- **Official page:** [Seguridad Social: leave periods under the Workers' Statute](https://www.seg-social.es/wps/portal/wss/internet/Trabajadores/PrestacionesPensionesTrabajadores/6b96a085-4dc0-47af-b2cb-97e00716791e/0b5879ed-1156-4676-b38c-7229dcba9c49/descansoet)
- **Official page:** [Seguridad Social: applying for the birth and childcare benefit](https://www.seg-social.es/wps/portal/wss/internet/Pensionistas/Servicios/34887/40968/675dcd57-75d3-4a97-926a-1ba60fa72d32)

| Node | Type | What it is |
|---|---|---|
| `birth-and-childcare-benefit` | `Procedure` | Claiming the birth and childcare benefit |
| `birth-or-adoption` | `LifeEvent` | Birth, adoption or foster care of a child |
| `claim-birth-benefit` | `Step` | Submit the claim with leave start date, planned distribution and employer data |
| `birth-benefit-application-form` | `FormOrFee` | Official application form for the birth and childcare benefit |
| `maternity-report` | `Document` | Maternity report from the public health service |
| `family-register` | `Document` | Family register book or civil registry proof of the child |
| `company-leave-certificate` | `Document` | Company certificate with the start date of the leave |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `by-post` | `Channel` | By post |
| `inss` | `Agency` | Instituto Nacional de la Seguridad Social |
| `rdl-8-2015` | `Norm` | [Real Decreto Legislativo 8/2015](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724) |
| `rd-295-2009` | `Norm` | [Real Decreto 295/2009](https://www.boe.es/buscar/act.php?id=BOE-A-2009-4724) |
| `rdl-2-2015` | `Norm` | [Estatuto de los Trabajadores](https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430) |
| `rdl-8-2015-art-177` | `Article` | Art. 177, protected situations |
| `rdl-8-2015-art-178` | `Article` | Art. 178, beneficiaries |
| `rd-295-2009-art-14` | `Article` | Art. 14, claim and documents |
| `rdl-2-2015-art-48` | `Article` | Art. 48, suspension of the contract |
| `ss-birth-benefit-page` | `OfficialPage` | [Seguridad Social page on the benefit](https://www.seg-social.es/wps/portal/wss/internet/Trabajadores/PrestacionesPensionesTrabajadores/6b96a085-4dc0-47af-b2cb-97e00716791e) |
| `ss-birth-leave-page` | `OfficialPage` | [Seguridad Social page on leave periods](https://www.seg-social.es/wps/portal/wss/internet/Trabajadores/PrestacionesPensionesTrabajadores/6b96a085-4dc0-47af-b2cb-97e00716791e/0b5879ed-1156-4676-b38c-7229dcba9c49/descansoet) |
| `ss-birth-application-page` | `OfficialPage` | [Seguridad Social page on applying](https://www.seg-social.es/wps/portal/wss/internet/Pensionistas/Servicios/34887/40968/675dcd57-75d3-4a97-926a-1ba60fa72d32) |
| `receive-decision-notification` | `Step` | Receive the decision, notified only electronically |
| `electronic-notification` | `Channel` | Electronic notification |

Edges:

- `birth-or-adoption` `involves` → `birth-and-childcare-benefit`
- `birth-and-childcare-benefit` `has_step` → `claim-birth-benefit`
- `claim-birth-benefit` `requires` → `birth-benefit-application-form`, `maternity-report`, `family-register`, `company-leave-certificate`
- `claim-birth-benefit` `via` → `online`, `in-person`, `by-post`
- `claim-birth-benefit` `done_at` → `ss-birth-application-page`, `ss-birth-benefit-page`, `ss-birth-leave-page`
- `birth-and-childcare-benefit` `competence_of` → `inss`
- `birth-and-childcare-benefit` `regulated_by` → `rdl-8-2015-art-177`, `rdl-8-2015-art-178`, `rd-295-2009-art-14`, `rdl-2-2015-art-48`
- `rdl-8-2015-art-177` `part_of` → `rdl-8-2015`
- `rdl-8-2015-art-178` `part_of` → `rdl-8-2015`
- `rd-295-2009-art-14` `part_of` → `rd-295-2009`
- `rdl-2-2015-art-48` `part_of` → `rdl-2-2015`
- `birth-and-childcare-benefit` `has_step` → `receive-decision-notification`
- `claim-birth-benefit` `precedes` → `receive-decision-notification`
- `receive-decision-notification` `via` → `electronic-notification`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Minimum contribution periods by age, and the requirement to be registered at the start of each leave period, apply to the whole procedure; applies_if is allowed only from a Step.<br>Leave lengths, the split between compulsory and flexible weeks and the age limits of the child for using them cannot be expressed.<br>The amount and the 30 day decision period cannot be expressed.<br>The maternity report, civil registry proof and company certificate are each needed only in some cases (birth, data not already held by the authority); a condition on a single document has no allowed pair.<br>The maternity report is produced by the public health service, and the company certificate by the employer; who produces a document cannot be expressed.<br>Adoption and foster care need different documents from a birth; alternatives between sets of documents cannot be expressed.<br>Workers lacking only the minimum contribution period can get a non-contributory allowance instead; an alternative outcome cannot be expressed.<br>Seafarers are handled by the Instituto Social de la Marina; a condition on competence_of cannot be expressed. |

```yaml
procedure: birth-and-childcare-benefit
domain: employment
coverage: "partial"
missing:
  - "Minimum contribution periods by age, and the requirement to be registered at the start of each leave period, apply to the whole procedure; applies_if is allowed only from a Step."
  - "Leave lengths, the split between compulsory and flexible weeks and the age limits of the child for using them cannot be expressed."
  - "The amount and the 30 day decision period cannot be expressed."
  - "The maternity report, civil registry proof and company certificate are each needed only in some cases (birth, data not already held by the authority); a condition on a single document has no allowed pair."
  - "The maternity report is produced by the public health service, and the company certificate by the employer; who produces a document cannot be expressed."
  - "Adoption and foster care need different documents from a birth; alternatives between sets of documents cannot be expressed."
  - "Workers lacking only the minimum contribution period can get a non-contributory allowance instead; an alternative outcome cannot be expressed."
  - "Seafarers are handled by the Instituto Social de la Marina; a condition on competence_of cannot be expressed."
nodes:
  - {id: birth-and-childcare-benefit, type: Procedure}
  - {id: birth-or-adoption, type: LifeEvent}
  - {id: claim-birth-benefit, type: Step}
  - {id: birth-benefit-application-form, type: FormOrFee}
  - {id: maternity-report, type: Document}
  - {id: family-register, type: Document}
  - {id: company-leave-certificate, type: Document}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: by-post, type: Channel}
  - {id: inss, type: Agency}
  - {id: rdl-8-2015, type: Norm}
  - {id: rd-295-2009, type: Norm}
  - {id: rdl-2-2015, type: Norm}
  - {id: rdl-8-2015-art-177, type: Article}
  - {id: rdl-8-2015-art-178, type: Article}
  - {id: rd-295-2009-art-14, type: Article}
  - {id: rdl-2-2015-art-48, type: Article}
  - {id: ss-birth-benefit-page, type: OfficialPage}
  - {id: ss-birth-leave-page, type: OfficialPage}
  - {id: ss-birth-application-page, type: OfficialPage}
  - {id: receive-decision-notification, type: Step}
  - {id: electronic-notification, type: Channel}
edges:
  - {from: birth-or-adoption, relation: involves, to: birth-and-childcare-benefit}
  - {from: birth-and-childcare-benefit, relation: has_step, to: claim-birth-benefit}
  - {from: claim-birth-benefit, relation: requires, to: birth-benefit-application-form}
  - {from: claim-birth-benefit, relation: requires, to: maternity-report}
  - {from: claim-birth-benefit, relation: requires, to: family-register}
  - {from: claim-birth-benefit, relation: requires, to: company-leave-certificate}
  - {from: claim-birth-benefit, relation: via, to: online}
  - {from: claim-birth-benefit, relation: via, to: in-person}
  - {from: claim-birth-benefit, relation: via, to: by-post}
  - {from: claim-birth-benefit, relation: done_at, to: ss-birth-application-page}
  - {from: claim-birth-benefit, relation: done_at, to: ss-birth-benefit-page}
  - {from: claim-birth-benefit, relation: done_at, to: ss-birth-leave-page}
  - {from: birth-and-childcare-benefit, relation: competence_of, to: inss}
  - {from: birth-and-childcare-benefit, relation: regulated_by, to: rdl-8-2015-art-177}
  - {from: birth-and-childcare-benefit, relation: regulated_by, to: rdl-8-2015-art-178}
  - {from: birth-and-childcare-benefit, relation: regulated_by, to: rd-295-2009-art-14}
  - {from: birth-and-childcare-benefit, relation: regulated_by, to: rdl-2-2015-art-48}
  - {from: rdl-8-2015-art-177, relation: part_of, to: rdl-8-2015}
  - {from: rdl-8-2015-art-178, relation: part_of, to: rdl-8-2015}
  - {from: rd-295-2009-art-14, relation: part_of, to: rd-295-2009}
  - {from: rdl-2-2015-art-48, relation: part_of, to: rdl-2-2015}
  - {from: birth-and-childcare-benefit, relation: has_step, to: receive-decision-notification}
  - {from: claim-birth-benefit, relation: precedes, to: receive-decision-notification}
  - {from: receive-decision-notification, relation: via, to: electronic-notification}
```

## Housing

### Lodging a tenancy deposit, Comunidad de Madrid (*Depósito de fianzas de arrendamiento en la Comunidad de Madrid, régimen general*)

In the Comunidad de Madrid the landlord of a home or other urban property must lodge the tenant's cash deposit with the regional social housing agency within 30 days of the contract. The landlord fills in a self-assessment online and pays by card, from a Banco Santander account or at one of its branches; the contract itself does not have to be attached. Lodging carries no fee and earns no interest. Other regions have their own rules.

- **Competent agency:** Agencia de Vivienda Social de la Comunidad de Madrid, under the Consejería de Vivienda, Transportes e Infraestructuras (regional)
- **Regulating norm:** [Ley 29/1994, de 24 de noviembre, de Arrendamientos Urbanos, art. 36](https://www.boe.es/buscar/act.php?id=BOE-A-1994-26003)
- **Regulating norm:** [Decreto 181/1996, de 5 de diciembre (régimen de depósito de fianzas de arrendamientos en la Comunidad de Madrid), art. 4](https://www.bocm.es/boletin/CM_Orden_BOCM/2016/11/24/BOCM-20161124-20.PDF)
- **Regulating norm:** [Decreto 181/1996, de 5 de diciembre (régimen de depósito de fianzas de arrendamientos en la Comunidad de Madrid), art. 6](https://www.bocm.es/boletin/CM_Orden_BOCM/2016/11/24/BOCM-20161124-20.PDF)
- **Regulating norm:** [Decreto 181/1996, de 5 de diciembre (régimen de depósito de fianzas de arrendamientos en la Comunidad de Madrid), art. 8](https://www.bocm.es/boletin/CM_Orden_BOCM/2016/11/24/BOCM-20161124-20.PDF)
- **Official page:** [Depósito de fianzas en Régimen General](https://sede.comunidad.madrid/impuestos-tasas-precios-publicos/deposito-fianzas-regimen-general)
- **Official page:** [Fianzas de arrendamiento](https://www.comunidad.madrid/vivienda/fianzas-arrendamiento)
- **Official page:** [Resolución 2170/2017, modelos de solicitud de fianzas de arrendamientos (BOCM)](https://www.bocm.es/boletin/CM_Orden_BOCM/2017/08/01/BOCM-20170801-7.PDF)

| Node | Type | What it is |
|---|---|---|
| `tenancy-deposit-lodging` | `Procedure` | Lodging a tenancy deposit, general regime, Comunidad de Madrid |
| `letting-a-property` | `LifeEvent` | Letting a home or other urban property |
| `agencia-vivienda-social-madrid` | `Agency` | Agencia de Vivienda Social de la Comunidad de Madrid |
| `consejeria-vivienda-madrid` | `Agency` | Consejería de Vivienda, Transportes e Infraestructuras |
| `lau-art-36` | `Article` | Cash deposit required when a lease is signed |
| `lau` | `Norm` | [Ley 29/1994, de 24 de noviembre, de Arrendamientos Urbanos](https://www.boe.es/buscar/act.php?id=BOE-A-1994-26003) |
| `decreto-181-1996-art-4` | `Article` | Where and when the deposit is lodged (wording of Decreto 111/2016) |
| `decreto-181-1996` | `Norm` | [Decreto 181/1996, de 5 de diciembre (régimen de depósito de fianzas de arrendamientos en la Comunidad de Madrid)](https://www.bocm.es/boletin/CM_Orden_BOCM/2016/11/24/BOCM-20161124-20.PDF) |
| `decreto-181-1996-art-6` | `Article` | Surcharge for late payment (wording of Decreto 111/2016) |
| `decreto-181-1996-art-8` | `Article` | Proof of the deposit and contents of the form (wording of Decreto 111/2016) |
| `madrid-deposit-procedure-page` | `OfficialPage` | [Depósito de fianzas en Régimen General](https://sede.comunidad.madrid/impuestos-tasas-precios-publicos/deposito-fianzas-regimen-general) |
| `madrid-deposit-information-page` | `OfficialPage` | [Fianzas de arrendamiento](https://www.comunidad.madrid/vivienda/fianzas-arrendamiento) |
| `bocm-deposit-forms-page` | `OfficialPage` | [Resolución 2170/2017, modelos de solicitud de fianzas de arrendamientos (BOCM)](https://www.bocm.es/boletin/CM_Orden_BOCM/2017/08/01/BOCM-20170801-7.PDF) |
| `complete-deposit-form` | `Step` | Complete and file the self-assessment for the deposit |
| `modelo-251` | `FormOrFee` | Modelo 251, deposit of tenancy deposits |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `pay-through-gateway` | `Step` | Pay through the payment gateway of the application |
| `has-card-or-santander-account` | `Requirement` | The landlord has a credit card or an account at Banco Santander to pay with |
| `pay-at-bank-branch` | `Step` | Print the form and pay at a Banco Santander branch |
| `no-card-or-santander-account` | `Requirement` | The landlord has no credit card and no account at Banco Santander |
| `offset-earlier-deposit` | `Step` | Move an earlier deposit to the new contract and pay or recover the difference |
| `earlier-deposit-same-landlord` | `Requirement` | A deposit is already lodged for an earlier contract of the same landlord |
| `update-deposit` | `Step` | Update the lodged amount |
| `deposit-amount-changed` | `Requirement` | The deposit amount of the contract has gone up or down with the rent |
| `modelo-252` | `FormOrFee` | Modelo 252, offsetting or updating tenancy deposits |
| `book-registry-appointment` | `Step` | Book an appointment at the registry office |
| `office-requires-appointment` | `Requirement` | The paper filing is at a registry office that requires an appointment |
| `tenancy-deposit-refund` | `Procedure` | Refund of the lodged deposit |
| `tenancy-deposit-holder-change` | `Procedure` | Change of the holder of a lodged deposit |

Edges:

- `letting-a-property` `involves` → `tenancy-deposit-lodging`
- `tenancy-deposit-lodging` `competence_of` → `agencia-vivienda-social-madrid`, `consejeria-vivienda-madrid`
- `tenancy-deposit-lodging` `regulated_by` → `lau-art-36`, `decreto-181-1996-art-4`, `decreto-181-1996-art-6`, `decreto-181-1996-art-8`
- `lau-art-36` `part_of` → `lau`
- `decreto-181-1996-art-4` `part_of` → `decreto-181-1996`
- `decreto-181-1996-art-6` `part_of` → `decreto-181-1996`
- `decreto-181-1996-art-8` `part_of` → `decreto-181-1996`
- `tenancy-deposit-lodging` `has_step` → `complete-deposit-form`, `pay-through-gateway`, `pay-at-bank-branch`, `offset-earlier-deposit`, `update-deposit`, `book-registry-appointment`
- `complete-deposit-form` `requires` → `modelo-251`
- `complete-deposit-form` `via` → `online`, `in-person`
- `complete-deposit-form` `done_at` → `madrid-deposit-procedure-page`, `madrid-deposit-information-page`, `bocm-deposit-forms-page`
- `book-registry-appointment` `applies_if` → `office-requires-appointment`
- `book-registry-appointment` `done_at` → `madrid-deposit-procedure-page`
- `pay-through-gateway` `applies_if` → `has-card-or-santander-account`
- `pay-through-gateway` `via` → `online`
- `pay-through-gateway` `done_at` → `madrid-deposit-procedure-page`
- `pay-at-bank-branch` `applies_if` → `no-card-or-santander-account`
- `pay-at-bank-branch` `requires` → `modelo-251`
- `pay-at-bank-branch` `via` → `in-person`
- `pay-at-bank-branch` `done_at` → `madrid-deposit-procedure-page`
- `offset-earlier-deposit` `applies_if` → `earlier-deposit-same-landlord`
- `offset-earlier-deposit` `requires` → `modelo-252`
- `offset-earlier-deposit` `via` → `online`
- `offset-earlier-deposit` `done_at` → `madrid-deposit-procedure-page`, `madrid-deposit-information-page`, `bocm-deposit-forms-page`
- `update-deposit` `applies_if` → `deposit-amount-changed`
- `update-deposit` `requires` → `modelo-252`
- `update-deposit` `via` → `online`
- `update-deposit` `done_at` → `madrid-deposit-procedure-page`, `madrid-deposit-information-page`, `bocm-deposit-forms-page`
- `complete-deposit-form` `precedes` → `pay-through-gateway`, `pay-at-bank-branch`
- `tenancy-deposit-refund` `requires` → `tenancy-deposit-lodging`
- `tenancy-deposit-holder-change` `requires` → `tenancy-deposit-lodging`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The deposit is one month of rent for a home and two months for other uses: an amount that depends on the use cannot be expressed.<br>The 30-day limit from the day after the contract is signed (the procedure page says business days, the information page and the decree just days) cannot be expressed as a deadline.<br>Late payment carries a 2% surcharge, or 5% after more than a year: effects of missing a deadline cannot be expressed.<br>Lodging is compulsory for landlords and sublandlords: who must carry out a procedure cannot be expressed.<br>A garage space let on its own needs no deposit, and public administrations among others are exempt: Procedure to Requirement is not an allowed pair.<br>Landlords with five or more contracts whose deposits reach 6,000 euros may use a special agreed regime instead, and utility companies must: an alternative procedure cannot be expressed.<br>Companies and others bound to deal electronically may not file in person: a condition on a Channel cannot be expressed.<br>Paying from a bank account through the gateway needs prior electronic identification: a Document cannot carry its own condition.<br>The receipt that proves the deposit is the outcome of the procedure: what a step produces cannot be expressed.<br>The national provision that lets regions require lodging is an additional provision of the law, not an article: it cannot be an Article node. |

```yaml
procedure: tenancy-deposit-lodging
domain: housing
coverage: "partial"
missing:
  - "The deposit is one month of rent for a home and two months for other uses: an amount that depends on the use cannot be expressed."
  - "The 30-day limit from the day after the contract is signed (the procedure page says business days, the information page and the decree just days) cannot be expressed as a deadline."
  - "Late payment carries a 2% surcharge, or 5% after more than a year: effects of missing a deadline cannot be expressed."
  - "Lodging is compulsory for landlords and sublandlords: who must carry out a procedure cannot be expressed."
  - "A garage space let on its own needs no deposit, and public administrations among others are exempt: Procedure to Requirement is not an allowed pair."
  - "Landlords with five or more contracts whose deposits reach 6,000 euros may use a special agreed regime instead, and utility companies must: an alternative procedure cannot be expressed."
  - "Companies and others bound to deal electronically may not file in person: a condition on a Channel cannot be expressed."
  - "Paying from a bank account through the gateway needs prior electronic identification: a Document cannot carry its own condition."
  - "The receipt that proves the deposit is the outcome of the procedure: what a step produces cannot be expressed."
  - "The national provision that lets regions require lodging is an additional provision of the law, not an article: it cannot be an Article node."
nodes:
  - {id: tenancy-deposit-lodging, type: Procedure}
  - {id: letting-a-property, type: LifeEvent}
  - {id: agencia-vivienda-social-madrid, type: Agency}
  - {id: consejeria-vivienda-madrid, type: Agency}
  - {id: lau-art-36, type: Article}
  - {id: lau, type: Norm}
  - {id: decreto-181-1996-art-4, type: Article}
  - {id: decreto-181-1996, type: Norm}
  - {id: decreto-181-1996-art-6, type: Article}
  - {id: decreto-181-1996-art-8, type: Article}
  - {id: madrid-deposit-procedure-page, type: OfficialPage}
  - {id: madrid-deposit-information-page, type: OfficialPage}
  - {id: bocm-deposit-forms-page, type: OfficialPage}
  - {id: complete-deposit-form, type: Step}
  - {id: modelo-251, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: pay-through-gateway, type: Step}
  - {id: has-card-or-santander-account, type: Requirement}
  - {id: pay-at-bank-branch, type: Step}
  - {id: no-card-or-santander-account, type: Requirement}
  - {id: offset-earlier-deposit, type: Step}
  - {id: earlier-deposit-same-landlord, type: Requirement}
  - {id: update-deposit, type: Step}
  - {id: deposit-amount-changed, type: Requirement}
  - {id: modelo-252, type: FormOrFee}
  - {id: book-registry-appointment, type: Step}
  - {id: office-requires-appointment, type: Requirement}
  - {id: tenancy-deposit-refund, type: Procedure}
  - {id: tenancy-deposit-holder-change, type: Procedure}
edges:
  - {from: letting-a-property, relation: involves, to: tenancy-deposit-lodging}
  - {from: tenancy-deposit-lodging, relation: competence_of, to: agencia-vivienda-social-madrid}
  - {from: tenancy-deposit-lodging, relation: competence_of, to: consejeria-vivienda-madrid}
  - {from: tenancy-deposit-lodging, relation: regulated_by, to: lau-art-36}
  - {from: tenancy-deposit-lodging, relation: regulated_by, to: decreto-181-1996-art-4}
  - {from: tenancy-deposit-lodging, relation: regulated_by, to: decreto-181-1996-art-6}
  - {from: tenancy-deposit-lodging, relation: regulated_by, to: decreto-181-1996-art-8}
  - {from: lau-art-36, relation: part_of, to: lau}
  - {from: decreto-181-1996-art-4, relation: part_of, to: decreto-181-1996}
  - {from: decreto-181-1996-art-6, relation: part_of, to: decreto-181-1996}
  - {from: decreto-181-1996-art-8, relation: part_of, to: decreto-181-1996}
  - {from: tenancy-deposit-lodging, relation: has_step, to: complete-deposit-form}
  - {from: tenancy-deposit-lodging, relation: has_step, to: pay-through-gateway}
  - {from: tenancy-deposit-lodging, relation: has_step, to: pay-at-bank-branch}
  - {from: tenancy-deposit-lodging, relation: has_step, to: offset-earlier-deposit}
  - {from: tenancy-deposit-lodging, relation: has_step, to: update-deposit}
  - {from: tenancy-deposit-lodging, relation: has_step, to: book-registry-appointment}
  - {from: complete-deposit-form, relation: requires, to: modelo-251}
  - {from: complete-deposit-form, relation: via, to: online}
  - {from: complete-deposit-form, relation: via, to: in-person}
  - {from: complete-deposit-form, relation: done_at, to: madrid-deposit-procedure-page}
  - {from: complete-deposit-form, relation: done_at, to: madrid-deposit-information-page}
  - {from: complete-deposit-form, relation: done_at, to: bocm-deposit-forms-page}
  - {from: book-registry-appointment, relation: applies_if, to: office-requires-appointment}
  - {from: book-registry-appointment, relation: done_at, to: madrid-deposit-procedure-page}
  - {from: pay-through-gateway, relation: applies_if, to: has-card-or-santander-account}
  - {from: pay-through-gateway, relation: via, to: online}
  - {from: pay-through-gateway, relation: done_at, to: madrid-deposit-procedure-page}
  - {from: pay-at-bank-branch, relation: applies_if, to: no-card-or-santander-account}
  - {from: pay-at-bank-branch, relation: requires, to: modelo-251}
  - {from: pay-at-bank-branch, relation: via, to: in-person}
  - {from: pay-at-bank-branch, relation: done_at, to: madrid-deposit-procedure-page}
  - {from: offset-earlier-deposit, relation: applies_if, to: earlier-deposit-same-landlord}
  - {from: offset-earlier-deposit, relation: requires, to: modelo-252}
  - {from: offset-earlier-deposit, relation: via, to: online}
  - {from: offset-earlier-deposit, relation: done_at, to: madrid-deposit-procedure-page}
  - {from: offset-earlier-deposit, relation: done_at, to: madrid-deposit-information-page}
  - {from: offset-earlier-deposit, relation: done_at, to: bocm-deposit-forms-page}
  - {from: update-deposit, relation: applies_if, to: deposit-amount-changed}
  - {from: update-deposit, relation: requires, to: modelo-252}
  - {from: update-deposit, relation: via, to: online}
  - {from: update-deposit, relation: done_at, to: madrid-deposit-procedure-page}
  - {from: update-deposit, relation: done_at, to: madrid-deposit-information-page}
  - {from: update-deposit, relation: done_at, to: bocm-deposit-forms-page}
  - {from: complete-deposit-form, relation: precedes, to: pay-through-gateway}
  - {from: complete-deposit-form, relation: precedes, to: pay-at-bank-branch}
  - {from: tenancy-deposit-refund, relation: requires, to: tenancy-deposit-lodging}
  - {from: tenancy-deposit-holder-change, relation: requires, to: tenancy-deposit-lodging}
```

### Transfer tax on buying a second-hand home, Comunidad de Madrid (*Impuesto sobre Transmisiones Patrimoniales Onerosas (modelo 600)*)

The buyer self-assesses the tax on form 600 within 30 business days of the deed or contract, online or at an office by appointment. The general rate for real estate is 6%, with a 10% reduction of the tax due for a habitual home worth up to 250,000 euros and a 4% rate for large families. The base is the Cadastre reference value, or the declared value or price if higher.

- **Competent agency:** Comunidad de Madrid (regional tax administration)
- **Regulating norm:** [Real Decreto Legislativo 1/1993, de 24 de septiembre (texto refundido de la Ley del Impuesto sobre Transmisiones Patrimoniales y Actos Jurídicos Documentados), art. 7](https://www.boe.es/buscar/act.php?id=BOE-A-1993-25359)
- **Regulating norm:** [Real Decreto Legislativo 1/1993, de 24 de septiembre (texto refundido de la Ley del Impuesto sobre Transmisiones Patrimoniales y Actos Jurídicos Documentados), art. 8](https://www.boe.es/buscar/act.php?id=BOE-A-1993-25359)
- **Regulating norm:** [Real Decreto Legislativo 1/1993, de 24 de septiembre (texto refundido de la Ley del Impuesto sobre Transmisiones Patrimoniales y Actos Jurídicos Documentados), art. 10](https://www.boe.es/buscar/act.php?id=BOE-A-1993-25359)
- **Regulating norm:** [Real Decreto 828/1995, de 29 de mayo (Reglamento del Impuesto sobre Transmisiones Patrimoniales y Actos Jurídicos Documentados), art. 102](https://www.boe.es/buscar/act.php?id=BOE-A-1995-15071)
- **Official page:** [Transmisiones Patrimoniales Onerosas](https://www.comunidad.madrid/atencion-contribuyente/transmisiones-patrimoniales-onerosas)

| Node | Type | What it is |
|---|---|---|
| `resale-home-transfer-tax` | `Procedure` | Transfer tax on buying a second-hand home, Comunidad de Madrid |
| `home-purchase` | `LifeEvent` | Buying a home |
| `comunidad-madrid` | `Agency` | Comunidad de Madrid, tax administration |
| `rdl-1-1993-art-7` | `Article` | Transfers subject to the tax |
| `rdl-1-1993` | `Norm` | [Real Decreto Legislativo 1/1993, de 24 de septiembre (texto refundido de la Ley del Impuesto sobre Transmisiones Patrimoniales y Actos Jurídicos Documentados)](https://www.boe.es/buscar/act.php?id=BOE-A-1993-25359) |
| `rdl-1-1993-art-8` | `Article` | The acquirer is the taxpayer |
| `rdl-1-1993-art-10` | `Article` | Tax base: reference value of real estate |
| `rd-828-1995-art-102` | `Article` | Filing deadline |
| `rd-828-1995` | `Norm` | [Real Decreto 828/1995, de 29 de mayo (Reglamento del Impuesto sobre Transmisiones Patrimoniales y Actos Jurídicos Documentados)](https://www.boe.es/buscar/act.php?id=BOE-A-1995-15071) |
| `madrid-transfer-tax-page` | `OfficialPage` | [Transmisiones Patrimoniales Onerosas](https://www.comunidad.madrid/atencion-contribuyente/transmisiones-patrimoniales-onerosas) |
| `self-assess-and-pay-transfer-tax` | `Step` | Complete form 600 and pay the tax |
| `modelo-600` | `FormOrFee` | Modelo 600, self-assessment of the transfer tax |
| `sale-not-subject-to-vat` | `Requirement` | The sale is not subject to VAT, as in a second-hand sale by a private person |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `file-transfer-tax-return` | `Step` | File the self-assessment with the deed or contract |
| `acquisition-deed` | `Document` | Public deed (first copy and simple copy) or other document of the sale |

Edges:

- `home-purchase` `involves` → `resale-home-transfer-tax`
- `resale-home-transfer-tax` `competence_of` → `comunidad-madrid`
- `resale-home-transfer-tax` `regulated_by` → `rdl-1-1993-art-7`, `rdl-1-1993-art-8`, `rdl-1-1993-art-10`, `rd-828-1995-art-102`
- `rdl-1-1993-art-7` `part_of` → `rdl-1-1993`
- `rdl-1-1993-art-8` `part_of` → `rdl-1-1993`
- `rdl-1-1993-art-10` `part_of` → `rdl-1-1993`
- `rd-828-1995-art-102` `part_of` → `rd-828-1995`
- `resale-home-transfer-tax` `has_step` → `self-assess-and-pay-transfer-tax`, `file-transfer-tax-return`
- `self-assess-and-pay-transfer-tax` `requires` → `modelo-600`
- `self-assess-and-pay-transfer-tax` `applies_if` → `sale-not-subject-to-vat`
- `self-assess-and-pay-transfer-tax` `via` → `online`, `in-person`
- `self-assess-and-pay-transfer-tax` `done_at` → `madrid-transfer-tax-page`
- `file-transfer-tax-return` `requires` → `acquisition-deed`, `modelo-600`
- `file-transfer-tax-return` `applies_if` → `sale-not-subject-to-vat`
- `file-transfer-tax-return` `via` → `online`, `in-person`
- `file-transfer-tax-return` `done_at` → `madrid-transfer-tax-page`
- `self-assess-and-pay-transfer-tax` `precedes` → `file-transfer-tax-return`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The 30 business day deadline counted from the deed cannot be expressed.<br>The 6% general rate, the 10% reduction and the 4% large-family rate, with their conditions, cannot be expressed.<br>The tax base rule (the highest of reference value, declared value and price) cannot be expressed.<br>The taxpayer is the buyer: who must carry out a step cannot be expressed.<br>The region competent is the one where the property is: territorial competence of an Agency cannot be expressed. |

```yaml
procedure: resale-home-transfer-tax
domain: housing
coverage: "partial"
missing:
  - "The 30 business day deadline counted from the deed cannot be expressed."
  - "The 6% general rate, the 10% reduction and the 4% large-family rate, with their conditions, cannot be expressed."
  - "The tax base rule (the highest of reference value, declared value and price) cannot be expressed."
  - "The taxpayer is the buyer: who must carry out a step cannot be expressed."
  - "The region competent is the one where the property is: territorial competence of an Agency cannot be expressed."
nodes:
  - {id: resale-home-transfer-tax, type: Procedure}
  - {id: home-purchase, type: LifeEvent}
  - {id: comunidad-madrid, type: Agency}
  - {id: rdl-1-1993-art-7, type: Article}
  - {id: rdl-1-1993, type: Norm}
  - {id: rdl-1-1993-art-8, type: Article}
  - {id: rdl-1-1993-art-10, type: Article}
  - {id: rd-828-1995-art-102, type: Article}
  - {id: rd-828-1995, type: Norm}
  - {id: madrid-transfer-tax-page, type: OfficialPage}
  - {id: self-assess-and-pay-transfer-tax, type: Step}
  - {id: modelo-600, type: FormOrFee}
  - {id: sale-not-subject-to-vat, type: Requirement}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: file-transfer-tax-return, type: Step}
  - {id: acquisition-deed, type: Document}
edges:
  - {from: home-purchase, relation: involves, to: resale-home-transfer-tax}
  - {from: resale-home-transfer-tax, relation: competence_of, to: comunidad-madrid}
  - {from: resale-home-transfer-tax, relation: regulated_by, to: rdl-1-1993-art-7}
  - {from: rdl-1-1993-art-7, relation: part_of, to: rdl-1-1993}
  - {from: resale-home-transfer-tax, relation: regulated_by, to: rdl-1-1993-art-8}
  - {from: rdl-1-1993-art-8, relation: part_of, to: rdl-1-1993}
  - {from: resale-home-transfer-tax, relation: regulated_by, to: rdl-1-1993-art-10}
  - {from: rdl-1-1993-art-10, relation: part_of, to: rdl-1-1993}
  - {from: resale-home-transfer-tax, relation: regulated_by, to: rd-828-1995-art-102}
  - {from: rd-828-1995-art-102, relation: part_of, to: rd-828-1995}
  - {from: resale-home-transfer-tax, relation: has_step, to: self-assess-and-pay-transfer-tax}
  - {from: self-assess-and-pay-transfer-tax, relation: requires, to: modelo-600}
  - {from: self-assess-and-pay-transfer-tax, relation: applies_if, to: sale-not-subject-to-vat}
  - {from: self-assess-and-pay-transfer-tax, relation: via, to: online}
  - {from: self-assess-and-pay-transfer-tax, relation: via, to: in-person}
  - {from: self-assess-and-pay-transfer-tax, relation: done_at, to: madrid-transfer-tax-page}
  - {from: resale-home-transfer-tax, relation: has_step, to: file-transfer-tax-return}
  - {from: file-transfer-tax-return, relation: requires, to: acquisition-deed}
  - {from: file-transfer-tax-return, relation: requires, to: modelo-600}
  - {from: file-transfer-tax-return, relation: applies_if, to: sale-not-subject-to-vat}
  - {from: file-transfer-tax-return, relation: via, to: online}
  - {from: file-transfer-tax-return, relation: via, to: in-person}
  - {from: file-transfer-tax-return, relation: done_at, to: madrid-transfer-tax-page}
  - {from: self-assess-and-pay-transfer-tax, relation: precedes, to: file-transfer-tax-return}
```

### Declaring a change of owner to the Cadastre (*Declaración catastral por alteración de la titularidad (modelo 900D)*)

Whoever acquires a property must declare it to the Cadastre within two months. No declaration is needed when the deed is public or registration has been requested and the cadastral reference was proven, because notaries and registrars pass the information on, or when the seller has asked in time to be removed as owner.

- **Competent agency:** Dirección General del Catastro (state)
- **Regulating norm:** [Real Decreto Legislativo 1/2004, de 5 de marzo (texto refundido de la Ley del Catastro Inmobiliario), art. 13](https://www.boe.es/buscar/act.php?id=BOE-A-2004-4163)
- **Regulating norm:** [Real Decreto Legislativo 1/2004, de 5 de marzo (texto refundido de la Ley del Catastro Inmobiliario), art. 14](https://www.boe.es/buscar/act.php?id=BOE-A-2004-4163)
- **Regulating norm:** [Real Decreto Legislativo 1/2004, de 5 de marzo (texto refundido de la Ley del Catastro Inmobiliario), art. 16](https://www.boe.es/buscar/act.php?id=BOE-A-2004-4163)
- **Official page:** [Portal del Catastro: Procedimientos y trámites](https://www.catastro.hacienda.gob.es/es-ES/procedimientos_tramites.html)
- **Official page:** [Portal del Catastro: Preguntas frecuentes](https://www.catastro.hacienda.gob.es/es-es/faqs.html)

| Node | Type | What it is |
|---|---|---|
| `cadastral-ownership-change` | `Procedure` | Declaring a change of owner to the Cadastre |
| `home-purchase` | `LifeEvent` | Buying a home |
| `cadastre` | `Agency` | Dirección General del Catastro |
| `rdl-1-2004-art-13` | `Article` | Duty to declare |
| `rdl-1-2004` | `Norm` | [Real Decreto Legislativo 1/2004, de 5 de marzo (texto refundido de la Ley del Catastro Inmobiliario)](https://www.boe.es/buscar/act.php?id=BOE-A-2004-4163) |
| `rdl-1-2004-art-14` | `Article` | Communications by notaries and registrars |
| `rdl-1-2004-art-16` | `Article` | Acts to be declared or communicated |
| `cadastre-procedures-page` | `OfficialPage` | [Portal del Catastro: Procedimientos y trámites](https://www.catastro.hacienda.gob.es/es-ES/procedimientos_tramites.html) |
| `cadastre-faq-page` | `OfficialPage` | [Portal del Catastro: Preguntas frecuentes](https://www.catastro.hacienda.gob.es/es-es/faqs.html) |
| `file-cadastral-declaration` | `Step` | File the declaration of the acquisition |
| `proof-of-acquisition` | `Document` | Deed, registry certificate or note, court ruling or private contract showing the acquisition |
| `modelo-900d` | `FormOrFee` | Modelo 900D, cadastral declaration |
| `not-exempt-from-cadastral-declaration` | `Requirement` | The acquisition is not covered by an exemption (notary or registrar communication with a proven cadastral reference, or the seller's removal request) |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |

Edges:

- `home-purchase` `involves` → `cadastral-ownership-change`
- `cadastral-ownership-change` `competence_of` → `cadastre`
- `cadastral-ownership-change` `regulated_by` → `rdl-1-2004-art-13`, `rdl-1-2004-art-14`, `rdl-1-2004-art-16`
- `rdl-1-2004-art-13` `part_of` → `rdl-1-2004`
- `rdl-1-2004-art-14` `part_of` → `rdl-1-2004`
- `rdl-1-2004-art-16` `part_of` → `rdl-1-2004`
- `cadastral-ownership-change` `has_step` → `file-cadastral-declaration`
- `file-cadastral-declaration` `requires` → `proof-of-acquisition`, `modelo-900d`
- `file-cadastral-declaration` `applies_if` → `not-exempt-from-cadastral-declaration`
- `file-cadastral-declaration` `via` → `online`, `in-person`
- `file-cadastral-declaration` `done_at` → `cadastre-procedures-page`, `cadastre-faq-page`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The two-month deadline from the day after the acquisition cannot be expressed.<br>The exemption is a set of alternative and combined conditions: a Requirement is a single node with no and/or structure.<br>Notaries and registrars communicating the change to the Cadastre is a step by a third party that replaces the procedure: neither the actor nor the replacement can be expressed.<br>Electronic filing is compulsory for some declarants: a condition on a Channel cannot be expressed.<br>A representative must also prove representation: a Document cannot carry its own condition. |

```yaml
procedure: cadastral-ownership-change
domain: housing
coverage: "partial"
missing:
  - "The two-month deadline from the day after the acquisition cannot be expressed."
  - "The exemption is a set of alternative and combined conditions: a Requirement is a single node with no and/or structure."
  - "Notaries and registrars communicating the change to the Cadastre is a step by a third party that replaces the procedure: neither the actor nor the replacement can be expressed."
  - "Electronic filing is compulsory for some declarants: a condition on a Channel cannot be expressed."
  - "A representative must also prove representation: a Document cannot carry its own condition."
nodes:
  - {id: cadastral-ownership-change, type: Procedure}
  - {id: home-purchase, type: LifeEvent}
  - {id: cadastre, type: Agency}
  - {id: rdl-1-2004-art-13, type: Article}
  - {id: rdl-1-2004, type: Norm}
  - {id: rdl-1-2004-art-14, type: Article}
  - {id: rdl-1-2004-art-16, type: Article}
  - {id: cadastre-procedures-page, type: OfficialPage}
  - {id: cadastre-faq-page, type: OfficialPage}
  - {id: file-cadastral-declaration, type: Step}
  - {id: proof-of-acquisition, type: Document}
  - {id: modelo-900d, type: FormOrFee}
  - {id: not-exempt-from-cadastral-declaration, type: Requirement}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
edges:
  - {from: home-purchase, relation: involves, to: cadastral-ownership-change}
  - {from: cadastral-ownership-change, relation: competence_of, to: cadastre}
  - {from: cadastral-ownership-change, relation: regulated_by, to: rdl-1-2004-art-13}
  - {from: rdl-1-2004-art-13, relation: part_of, to: rdl-1-2004}
  - {from: cadastral-ownership-change, relation: regulated_by, to: rdl-1-2004-art-14}
  - {from: rdl-1-2004-art-14, relation: part_of, to: rdl-1-2004}
  - {from: cadastral-ownership-change, relation: regulated_by, to: rdl-1-2004-art-16}
  - {from: rdl-1-2004-art-16, relation: part_of, to: rdl-1-2004}
  - {from: cadastral-ownership-change, relation: has_step, to: file-cadastral-declaration}
  - {from: file-cadastral-declaration, relation: requires, to: proof-of-acquisition}
  - {from: file-cadastral-declaration, relation: requires, to: modelo-900d}
  - {from: file-cadastral-declaration, relation: applies_if, to: not-exempt-from-cadastral-declaration}
  - {from: file-cadastral-declaration, relation: via, to: online}
  - {from: file-cadastral-declaration, relation: via, to: in-person}
  - {from: file-cadastral-declaration, relation: done_at, to: cadastre-procedures-page}
  - {from: file-cadastral-declaration, relation: done_at, to: cadastre-faq-page}
```

### Registration in the municipal register, city of Madrid (*Alta y cambio de domicilio en el Padrón Municipal*)

Everyone living in Spain must be registered in the municipal register (padrón) of the municipality where they habitually live. In Madrid the request is made online with electronic identification, or at a citizen service office by appointment, which can be booked online, by phone or at an office. The city has up to three months to decide.

- **Competent agency:** Ayuntamiento de Madrid (municipal; Servicio de Padrón de Habitantes)
- **Regulating norm:** [Ley 7/1985, de 2 de abril, Reguladora de las Bases del Régimen Local, art. 15](https://www.boe.es/buscar/act.php?id=BOE-A-1985-5392)
- **Regulating norm:** [Ley 7/1985, de 2 de abril, Reguladora de las Bases del Régimen Local, art. 16](https://www.boe.es/buscar/act.php?id=BOE-A-1985-5392)
- **Official page:** [Padrón Municipal. Empadronamiento (altas y cambios de domicilio)](https://sede.madrid.es/portal/site/tramites/menuitem.62876cb64654a55e2dbd7003a8a409a0/?vgnextoid=3e3debb41f6e2410VgnVCM2000000c205a0aRCRD&vgnextchannel=d6e537c190180210VgnVCM100000c90da8c0RCRD&vgnextfmt=default)
- **Official page:** [Trámites de Padrón con cita previa](https://www.madrid.es/portales/munimadrid/es/Inicio/Sistema-municipal-de-cita-previa/Proteccion-de-datos-y-regulacion/Tramites-de-Padron-y-censo-electoral-con-cita-previa/?vgnextfmt=default&vgnextoid=3da7968042610810VgnVCM1000001d4a900aRCRD&vgnextchannel=ccb1bd2618d30810VgnVCM1000001d4a900aRCRD)
- **Official page:** [Padrón Municipal de Habitantes, hoja padronal](https://sede.madrid.es/UnidadesDescentralizadas/UDCEstadistica/TramitesMunicipales/Ficheros/Hoja_padronal.pdf)

| Node | Type | What it is |
|---|---|---|
| `municipal-register-registration` | `Procedure` | Registration in the municipal register, city of Madrid |
| `moving-home` | `LifeEvent` | Moving home |
| `ayuntamiento-madrid` | `Agency` | Ayuntamiento de Madrid |
| `lbrl-art-15` | `Article` | Duty to register where one habitually lives |
| `lbrl-7-1985` | `Norm` | [Ley 7/1985, de 2 de abril, Reguladora de las Bases del Régimen Local](https://www.boe.es/buscar/act.php?id=BOE-A-1985-5392) |
| `lbrl-art-16` | `Article` | The municipal register and its mandatory data |
| `madrid-padron-page` | `OfficialPage` | [Padrón Municipal. Empadronamiento (altas y cambios de domicilio)](https://sede.madrid.es/portal/site/tramites/menuitem.62876cb64654a55e2dbd7003a8a409a0/?vgnextoid=3e3debb41f6e2410VgnVCM2000000c205a0aRCRD&vgnextchannel=d6e537c190180210VgnVCM100000c90da8c0RCRD&vgnextfmt=default) |
| `madrid-padron-appointment-page` | `OfficialPage` | [Trámites de Padrón con cita previa](https://www.madrid.es/portales/munimadrid/es/Inicio/Sistema-municipal-de-cita-previa/Proteccion-de-datos-y-regulacion/Tramites-de-Padron-y-censo-electoral-con-cita-previa/?vgnextfmt=default&vgnextoid=3da7968042610810VgnVCM1000001d4a900aRCRD&vgnextchannel=ccb1bd2618d30810VgnVCM1000001d4a900aRCRD) |
| `madrid-padron-sheet-page` | `OfficialPage` | [Padrón Municipal de Habitantes, hoja padronal](https://sede.madrid.es/UnidadesDescentralizadas/UDCEstadistica/TramitesMunicipales/Ficheros/Hoja_padronal.pdf) |
| `book-register-appointment` | `Step` | Book an appointment at a citizen service office |
| `attends-in-person` | `Requirement` | The person chooses to do the procedure in person |
| `online` | `Channel` | Online |
| `by-phone` | `Channel` | By phone |
| `submit-register-request` | `Step` | Submit the registration or change-of-address request |
| `identity-document` | `Document` | DNI, NIE, passport or residence permit, depending on nationality and age |
| `proof-of-home-use` | `Document` | Proof of the right to use the home (lease, deed, land registry note or the holder's authorisation) |
| `municipal-register-sheet` | `FormOrFee` | Hoja padronal, the registration request form |
| `in-person` | `Channel` | In person |
| `provide-consents` | `Step` | Other people give the consents the request needs, within 5 calendar days |
| `consent-required` | `Requirement` | The request needs the consent of other people |
| `declare-former-residents` | `Step` | Sign a sworn statement about registered people who no longer live at the address |
| `former-residents-declaration` | `FormOrFee` | Declaración responsable para el empadronamiento |
| `former-residents-registered` | `Requirement` | People registered at the address no longer live there |
| `apostille-foreign-documents` | `Step` | Obtain an apostille for foreign documents |
| `documents-issued-outside-eu` | `Requirement` | A document was issued outside the European Union |

Edges:

- `moving-home` `involves` → `municipal-register-registration`
- `municipal-register-registration` `competence_of` → `ayuntamiento-madrid`
- `municipal-register-registration` `regulated_by` → `lbrl-art-15`, `lbrl-art-16`
- `lbrl-art-15` `part_of` → `lbrl-7-1985`
- `lbrl-art-16` `part_of` → `lbrl-7-1985`
- `municipal-register-registration` `has_step` → `book-register-appointment`, `submit-register-request`, `provide-consents`, `declare-former-residents`
- `book-register-appointment` `applies_if` → `attends-in-person`
- `book-register-appointment` `via` → `online`, `by-phone`, `in-person`
- `book-register-appointment` `done_at` → `madrid-padron-page`, `madrid-padron-appointment-page`, `madrid-padron-sheet-page`
- `submit-register-request` `requires` → `identity-document`, `proof-of-home-use`, `municipal-register-sheet`
- `submit-register-request` `via` → `online`, `in-person`
- `submit-register-request` `done_at` → `madrid-padron-page`, `madrid-padron-appointment-page`, `madrid-padron-sheet-page`
- `provide-consents` `applies_if` → `consent-required`
- `provide-consents` `via` → `online`
- `provide-consents` `done_at` → `madrid-padron-page`
- `declare-former-residents` `requires` → `former-residents-declaration`
- `declare-former-residents` `applies_if` → `former-residents-registered`
- `declare-former-residents` `via` → `online`, `in-person`
- `declare-former-residents` `done_at` → `madrid-padron-page`
- `book-register-appointment` `precedes` → `submit-register-request`
- `submit-register-request` `precedes` → `provide-consents`
- `municipal-register-registration` `has_step` → `apostille-foreign-documents`
- `apostille-foreign-documents` `applies_if` → `documents-issued-outside-eu`
- `apostille-foreign-documents` `precedes` → `submit-register-request`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The three-month limit for the city to decide and the 5-day limit for consents cannot be expressed as deadlines.<br>Which documents are needed depends on nationality, age and the title to the home: a Document cannot carry its own condition or alternatives.<br>Non-EU nationals without long-term residence must renew every two years or the entry lapses: recurrence and expiry cannot be expressed.<br>The duty to register applies to everyone living in the municipality: Procedure to Requirement is not an allowed pair.<br>The city starts a removal file for registered people who no longer live at the address: an action by the agency on third parties cannot be expressed.<br>Appointments are limited to one address each and one per person every 30 days, in the name of an adult taking part: limits on a channel or step cannot be expressed.<br>The new entry cancels any earlier municipal registration: an effect on an existing registration cannot be expressed. |

```yaml
procedure: municipal-register-registration
domain: housing
coverage: "partial"
missing:
  - "The three-month limit for the city to decide and the 5-day limit for consents cannot be expressed as deadlines."
  - "Which documents are needed depends on nationality, age and the title to the home: a Document cannot carry its own condition or alternatives."
  - "Non-EU nationals without long-term residence must renew every two years or the entry lapses: recurrence and expiry cannot be expressed."
  - "The duty to register applies to everyone living in the municipality: Procedure to Requirement is not an allowed pair."
  - "The city starts a removal file for registered people who no longer live at the address: an action by the agency on third parties cannot be expressed."
  - "Appointments are limited to one address each and one per person every 30 days, in the name of an adult taking part: limits on a channel or step cannot be expressed."
  - "The new entry cancels any earlier municipal registration: an effect on an existing registration cannot be expressed."
nodes:
  - {id: municipal-register-registration, type: Procedure}
  - {id: moving-home, type: LifeEvent}
  - {id: ayuntamiento-madrid, type: Agency}
  - {id: lbrl-art-15, type: Article}
  - {id: lbrl-7-1985, type: Norm}
  - {id: lbrl-art-16, type: Article}
  - {id: madrid-padron-page, type: OfficialPage}
  - {id: madrid-padron-appointment-page, type: OfficialPage}
  - {id: madrid-padron-sheet-page, type: OfficialPage}
  - {id: book-register-appointment, type: Step}
  - {id: attends-in-person, type: Requirement}
  - {id: online, type: Channel}
  - {id: by-phone, type: Channel}
  - {id: submit-register-request, type: Step}
  - {id: identity-document, type: Document}
  - {id: proof-of-home-use, type: Document}
  - {id: municipal-register-sheet, type: FormOrFee}
  - {id: in-person, type: Channel}
  - {id: provide-consents, type: Step}
  - {id: consent-required, type: Requirement}
  - {id: declare-former-residents, type: Step}
  - {id: former-residents-declaration, type: FormOrFee}
  - {id: former-residents-registered, type: Requirement}
  - {id: apostille-foreign-documents, type: Step}
  - {id: documents-issued-outside-eu, type: Requirement}
edges:
  - {from: moving-home, relation: involves, to: municipal-register-registration}
  - {from: municipal-register-registration, relation: competence_of, to: ayuntamiento-madrid}
  - {from: municipal-register-registration, relation: regulated_by, to: lbrl-art-15}
  - {from: lbrl-art-15, relation: part_of, to: lbrl-7-1985}
  - {from: municipal-register-registration, relation: regulated_by, to: lbrl-art-16}
  - {from: lbrl-art-16, relation: part_of, to: lbrl-7-1985}
  - {from: municipal-register-registration, relation: has_step, to: book-register-appointment}
  - {from: book-register-appointment, relation: applies_if, to: attends-in-person}
  - {from: book-register-appointment, relation: via, to: online}
  - {from: book-register-appointment, relation: via, to: by-phone}
  - {from: book-register-appointment, relation: via, to: in-person}
  - {from: book-register-appointment, relation: done_at, to: madrid-padron-page}
  - {from: book-register-appointment, relation: done_at, to: madrid-padron-appointment-page}
  - {from: book-register-appointment, relation: done_at, to: madrid-padron-sheet-page}
  - {from: municipal-register-registration, relation: has_step, to: submit-register-request}
  - {from: submit-register-request, relation: requires, to: identity-document}
  - {from: submit-register-request, relation: requires, to: proof-of-home-use}
  - {from: submit-register-request, relation: requires, to: municipal-register-sheet}
  - {from: submit-register-request, relation: via, to: online}
  - {from: submit-register-request, relation: via, to: in-person}
  - {from: submit-register-request, relation: done_at, to: madrid-padron-page}
  - {from: submit-register-request, relation: done_at, to: madrid-padron-appointment-page}
  - {from: submit-register-request, relation: done_at, to: madrid-padron-sheet-page}
  - {from: municipal-register-registration, relation: has_step, to: provide-consents}
  - {from: provide-consents, relation: applies_if, to: consent-required}
  - {from: provide-consents, relation: via, to: online}
  - {from: provide-consents, relation: done_at, to: madrid-padron-page}
  - {from: municipal-register-registration, relation: has_step, to: declare-former-residents}
  - {from: declare-former-residents, relation: requires, to: former-residents-declaration}
  - {from: declare-former-residents, relation: applies_if, to: former-residents-registered}
  - {from: declare-former-residents, relation: via, to: online}
  - {from: declare-former-residents, relation: via, to: in-person}
  - {from: declare-former-residents, relation: done_at, to: madrid-padron-page}
  - {from: book-register-appointment, relation: precedes, to: submit-register-request}
  - {from: submit-register-request, relation: precedes, to: provide-consents}
  - {from: municipal-register-registration, relation: has_step, to: apostille-foreign-documents}
  - {from: apostille-foreign-documents, relation: applies_if, to: documents-issued-outside-eu}
  - {from: apostille-foreign-documents, relation: precedes, to: submit-register-request}
```

## Family

### Birth registration in the Civil Registry (*Inscripción de nacimiento en el Registro Civil*)

Records a birth, with its date, time, place, the child's identity, sex and parentage. Health centres send the declaration electronically within 72 hours of the birth; where that is not done or the case requires appearing in person, those obliged declare it at the Civil Registry within ten days.

- **Competent agency:** Registro Civil (Civil Registry office, municipal or consular)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 44](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 45](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 46](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 47](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Official page:** [Solicitud de inscripción de nacimiento](https://www.mjusticia.gob.es/ciudadania/tramites/solicitud-inscripcion-nacimiento)
- **Official page:** [Declaración de Nacimiento en el Registro Civil (Acceso para centros sanitarios)](https://www.mjusticia.gob.es/ciudadania/tramites/inscripcion-nacimiento-hospitales)
- **Official page:** [Inscripción de Nacimiento (sede electrónica)](https://sede.mjusticia.gob.es/es/tramites/inscripcion-nacimiento)
- **Official page:** [Inscripción de nacimiento en el Registro Civil español](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/familia/menores/nacimiento)

| Node | Type | What it is |
|---|---|---|
| `birth-registration` | `Procedure` | Birth registration in the Civil Registry |
| `birth` | `LifeEvent` | A child is born |
| `registro-civil` | `Agency` | Registro Civil (Civil Registry) |
| `birth-report` | `Document` | Medical birth report (parte facultativo de nacimiento) |
| `birth-declaration-form` | `FormOrFee` | Official birth declaration form signed by the declarant or both parents |
| `parents-identity-document` | `Document` | Identity documents of the parents and declarants |
| `proof-of-marriage` | `Document` | Family book or marriage certificate, where the parents are married |
| `firstborn-birth-certificate` | `Document` | Birth certificate of the first child or its family book page, where applicable |
| `marriage-certificate-with-separation-note` | `Document` | Marriage certificate with the separation or divorce note |
| `separation-or-divorce-judgment` | `Document` | Final separation or divorce judgment (certified copy) |
| `born-in-health-centre` | `Requirement` | Born in a health centre able to send the declaration electronically, in a case that does not require appearing at the registry |
| `not-sent-by-health-centre` | `Requirement` | Born outside a health centre, or the declaration was not sent within 72 hours or cannot be sent from the centre |
| `previous-marriage-presumption` | `Requirement` | The mother or gestating parent has a previous marriage whose presumption of paternity must be rebutted |
| `de-facto-separation` | `Requirement` | The previous marriage ended only in de facto separation |
| `declaration-deadline-passed` | `Requirement` | The declaration deadline has passed |
| `submitted-documents-defective` | `Requirement` | The documents sent contain an error, omission or inaccuracy |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `lrc-art-44` | `Article` | What is registered and how the registration is made |
| `lrc` | `Norm` | [Ley 20/2011, de 21 de julio, del Registro Civil](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628) |
| `lrc-art-45` | `Article` | Who must promote the birth registration |
| `lrc-art-46` | `Article` | Notification of the birth by health centres |
| `lrc-art-47` | `Article` | Declaration by others obliged, deadline and late registration |
| `justice-birth-application-page` | `OfficialPage` | [Solicitud de inscripción de nacimiento](https://www.mjusticia.gob.es/ciudadania/tramites/solicitud-inscripcion-nacimiento) |
| `justice-birth-hospitals-page` | `OfficialPage` | [Declaración de Nacimiento en el Registro Civil (Acceso para centros sanitarios)](https://www.mjusticia.gob.es/ciudadania/tramites/inscripcion-nacimiento-hospitales) |
| `justice-birth-e-office-page` | `OfficialPage` | [Inscripción de Nacimiento (sede electrónica)](https://sede.mjusticia.gob.es/es/tramites/inscripcion-nacimiento) |
| `pag-birth-page` | `OfficialPage` | [Inscripción de nacimiento en el Registro Civil español](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/familia/menores/nacimiento) |
| `send-declaration-from-health-centre` | `Step` | Health centre sends the signed declaration and birth report to the Civil Registry within 72 hours |
| `declare-birth-at-registry` | `Step` | Declare the birth at the Civil Registry office |
| `rebut-paternity-presumption` | `Step` | Rebut the presumption of paternity of a previous marriage |
| `attend-with-two-witnesses` | `Step` | Attend the registry with two witnesses |
| `resolve-late-registration` | `Step` | Obtain a resolution in a registry file before a late declaration is registered |
| `correct-submitted-documents` | `Step` | Go to the registry to correct the documents sent |
| `receive-birth-certificate` | `Step` | Receive the literal birth certificate, preferably electronically |
| `update-family-book` | `Step` | Have the family book updated with the birth |
| `family-book-update-wanted` | `Requirement` | The parents ask for their family book to be updated |

Edges:

- `birth` `involves` → `birth-registration`
- `birth-registration` `competence_of` → `registro-civil`
- `birth-registration` `regulated_by` → `lrc-art-44`, `lrc-art-45`, `lrc-art-46`, `lrc-art-47`
- `lrc-art-44` `part_of` → `lrc`
- `lrc-art-45` `part_of` → `lrc`
- `lrc-art-46` `part_of` → `lrc`
- `lrc-art-47` `part_of` → `lrc`
- `birth-registration` `has_step` → `send-declaration-from-health-centre`, `declare-birth-at-registry`, `rebut-paternity-presumption`, `attend-with-two-witnesses`, `resolve-late-registration`, `correct-submitted-documents`, `receive-birth-certificate`, `update-family-book`
- `send-declaration-from-health-centre` `applies_if` → `born-in-health-centre`
- `send-declaration-from-health-centre` `requires` → `birth-report`, `birth-declaration-form`, `parents-identity-document`, `proof-of-marriage`, `firstborn-birth-certificate`
- `send-declaration-from-health-centre` `via` → `online`
- `send-declaration-from-health-centre` `done_at` → `justice-birth-hospitals-page`, `justice-birth-e-office-page`, `justice-birth-application-page`
- `declare-birth-at-registry` `applies_if` → `not-sent-by-health-centre`
- `declare-birth-at-registry` `requires` → `birth-report`, `birth-declaration-form`, `parents-identity-document`, `proof-of-marriage`
- `declare-birth-at-registry` `via` → `in-person`
- `declare-birth-at-registry` `done_at` → `justice-birth-application-page`, `pag-birth-page`
- `rebut-paternity-presumption` `applies_if` → `previous-marriage-presumption`
- `rebut-paternity-presumption` `requires` → `marriage-certificate-with-separation-note`, `separation-or-divorce-judgment`
- `rebut-paternity-presumption` `via` → `in-person`
- `rebut-paternity-presumption` `done_at` → `justice-birth-application-page`
- `attend-with-two-witnesses` `applies_if` → `de-facto-separation`
- `attend-with-two-witnesses` `via` → `in-person`
- `attend-with-two-witnesses` `done_at` → `justice-birth-application-page`
- `resolve-late-registration` `applies_if` → `declaration-deadline-passed`
- `resolve-late-registration` `via` → `in-person`
- `resolve-late-registration` `done_at` → `pag-birth-page`, `justice-birth-application-page`
- `correct-submitted-documents` `applies_if` → `submitted-documents-defective`
- `correct-submitted-documents` `done_at` → `justice-birth-application-page`
- `receive-birth-certificate` `done_at` → `justice-birth-application-page`
- `update-family-book` `applies_if` → `family-book-update-wanted`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Declaration deadlines (72 hours for the health centre; ten days otherwise, up to 30 with just cause) cannot be expressed.<br>Who must promote the registration (health centre, attending staff, parents, nearest relative) and who may apply depending on marriage cannot be expressed.<br>Proof of marriage and the first child's certificate apply only in some cases: a Document cannot carry its own condition.<br>Non-marital children need both parents' declaration for both lines of parentage: a condition on who signs cannot be expressed.<br>In-person cases such as a minor parent, supported decision measures, an absent or dead parent, foreign parents of different nationalities or a mother who has renounced the child are only partly drawn: one condition per step cannot list these alternatives with their effects.<br>The registry where the birth is recorded (place of birth, parents' domicile within the deadline, consular office, first known place of stay) and the transitional regime of the new registry model cannot be expressed.<br>The data entered (name, order of surnames, parentage, time of birth) cannot be expressed as data items.<br>The procedure is free of charge: a cost of zero cannot be expressed.<br>A foreigner acquiring Spanish nationality must first have the birth registered if not already: a condition on a prerequisite procedure cannot be expressed.<br>The ministry links a data declaration sheet headed Registro Civil Central without saying in which case it is used. |

```yaml
procedure: birth-registration
domain: family
coverage: "partial"
missing:
  - "Declaration deadlines (72 hours for the health centre; ten days otherwise, up to 30 with just cause) cannot be expressed."
  - "Who must promote the registration (health centre, attending staff, parents, nearest relative) and who may apply depending on marriage cannot be expressed."
  - "Proof of marriage and the first child's certificate apply only in some cases: a Document cannot carry its own condition."
  - "Non-marital children need both parents' declaration for both lines of parentage: a condition on who signs cannot be expressed."
  - "In-person cases such as a minor parent, supported decision measures, an absent or dead parent, foreign parents of different nationalities or a mother who has renounced the child are only partly drawn: one condition per step cannot list these alternatives with their effects."
  - "The registry where the birth is recorded (place of birth, parents' domicile within the deadline, consular office, first known place of stay) and the transitional regime of the new registry model cannot be expressed."
  - "The data entered (name, order of surnames, parentage, time of birth) cannot be expressed as data items."
  - "The procedure is free of charge: a cost of zero cannot be expressed."
  - "A foreigner acquiring Spanish nationality must first have the birth registered if not already: a condition on a prerequisite procedure cannot be expressed."
  - "The ministry links a data declaration sheet headed Registro Civil Central without saying in which case it is used."
nodes:
  - {id: birth-registration, type: Procedure}
  - {id: birth, type: LifeEvent}
  - {id: registro-civil, type: Agency}
  - {id: birth-report, type: Document}
  - {id: birth-declaration-form, type: FormOrFee}
  - {id: parents-identity-document, type: Document}
  - {id: proof-of-marriage, type: Document}
  - {id: firstborn-birth-certificate, type: Document}
  - {id: marriage-certificate-with-separation-note, type: Document}
  - {id: separation-or-divorce-judgment, type: Document}
  - {id: born-in-health-centre, type: Requirement}
  - {id: not-sent-by-health-centre, type: Requirement}
  - {id: previous-marriage-presumption, type: Requirement}
  - {id: de-facto-separation, type: Requirement}
  - {id: declaration-deadline-passed, type: Requirement}
  - {id: submitted-documents-defective, type: Requirement}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: lrc-art-44, type: Article}
  - {id: lrc, type: Norm}
  - {id: lrc-art-45, type: Article}
  - {id: lrc-art-46, type: Article}
  - {id: lrc-art-47, type: Article}
  - {id: justice-birth-application-page, type: OfficialPage}
  - {id: justice-birth-hospitals-page, type: OfficialPage}
  - {id: justice-birth-e-office-page, type: OfficialPage}
  - {id: pag-birth-page, type: OfficialPage}
  - {id: send-declaration-from-health-centre, type: Step}
  - {id: declare-birth-at-registry, type: Step}
  - {id: rebut-paternity-presumption, type: Step}
  - {id: attend-with-two-witnesses, type: Step}
  - {id: resolve-late-registration, type: Step}
  - {id: correct-submitted-documents, type: Step}
  - {id: receive-birth-certificate, type: Step}
  - {id: update-family-book, type: Step}
  - {id: family-book-update-wanted, type: Requirement}
edges:
  - {from: birth, relation: involves, to: birth-registration}
  - {from: birth-registration, relation: competence_of, to: registro-civil}
  - {from: birth-registration, relation: regulated_by, to: lrc-art-44}
  - {from: lrc-art-44, relation: part_of, to: lrc}
  - {from: birth-registration, relation: regulated_by, to: lrc-art-45}
  - {from: lrc-art-45, relation: part_of, to: lrc}
  - {from: birth-registration, relation: regulated_by, to: lrc-art-46}
  - {from: lrc-art-46, relation: part_of, to: lrc}
  - {from: birth-registration, relation: regulated_by, to: lrc-art-47}
  - {from: lrc-art-47, relation: part_of, to: lrc}
  - {from: birth-registration, relation: has_step, to: send-declaration-from-health-centre}
  - {from: birth-registration, relation: has_step, to: declare-birth-at-registry}
  - {from: birth-registration, relation: has_step, to: rebut-paternity-presumption}
  - {from: birth-registration, relation: has_step, to: attend-with-two-witnesses}
  - {from: birth-registration, relation: has_step, to: resolve-late-registration}
  - {from: birth-registration, relation: has_step, to: correct-submitted-documents}
  - {from: birth-registration, relation: has_step, to: receive-birth-certificate}
  - {from: send-declaration-from-health-centre, relation: applies_if, to: born-in-health-centre}
  - {from: send-declaration-from-health-centre, relation: requires, to: birth-report}
  - {from: send-declaration-from-health-centre, relation: requires, to: birth-declaration-form}
  - {from: send-declaration-from-health-centre, relation: requires, to: parents-identity-document}
  - {from: send-declaration-from-health-centre, relation: requires, to: proof-of-marriage}
  - {from: send-declaration-from-health-centre, relation: requires, to: firstborn-birth-certificate}
  - {from: send-declaration-from-health-centre, relation: via, to: online}
  - {from: send-declaration-from-health-centre, relation: done_at, to: justice-birth-hospitals-page}
  - {from: send-declaration-from-health-centre, relation: done_at, to: justice-birth-e-office-page}
  - {from: send-declaration-from-health-centre, relation: done_at, to: justice-birth-application-page}
  - {from: declare-birth-at-registry, relation: applies_if, to: not-sent-by-health-centre}
  - {from: declare-birth-at-registry, relation: requires, to: birth-report}
  - {from: declare-birth-at-registry, relation: requires, to: birth-declaration-form}
  - {from: declare-birth-at-registry, relation: requires, to: parents-identity-document}
  - {from: declare-birth-at-registry, relation: requires, to: proof-of-marriage}
  - {from: declare-birth-at-registry, relation: via, to: in-person}
  - {from: declare-birth-at-registry, relation: done_at, to: justice-birth-application-page}
  - {from: declare-birth-at-registry, relation: done_at, to: pag-birth-page}
  - {from: rebut-paternity-presumption, relation: applies_if, to: previous-marriage-presumption}
  - {from: rebut-paternity-presumption, relation: requires, to: marriage-certificate-with-separation-note}
  - {from: rebut-paternity-presumption, relation: requires, to: separation-or-divorce-judgment}
  - {from: rebut-paternity-presumption, relation: via, to: in-person}
  - {from: rebut-paternity-presumption, relation: done_at, to: justice-birth-application-page}
  - {from: attend-with-two-witnesses, relation: applies_if, to: de-facto-separation}
  - {from: attend-with-two-witnesses, relation: via, to: in-person}
  - {from: attend-with-two-witnesses, relation: done_at, to: justice-birth-application-page}
  - {from: resolve-late-registration, relation: applies_if, to: declaration-deadline-passed}
  - {from: resolve-late-registration, relation: via, to: in-person}
  - {from: resolve-late-registration, relation: done_at, to: pag-birth-page}
  - {from: resolve-late-registration, relation: done_at, to: justice-birth-application-page}
  - {from: correct-submitted-documents, relation: applies_if, to: submitted-documents-defective}
  - {from: correct-submitted-documents, relation: done_at, to: justice-birth-application-page}
  - {from: receive-birth-certificate, relation: done_at, to: justice-birth-application-page}
  - {from: birth-registration, relation: has_step, to: update-family-book}
  - {from: update-family-book, relation: applies_if, to: family-book-update-wanted}
```

### Marriage file and marriage registration (*Expediente o acta matrimonial e inscripción del matrimonio*)

Before a civil marriage, the couple prove capacity and absence of impediments through a file at the Civil Registry (or a deed before a notary), which ends in a resolution authorising or refusing the marriage. The marriage is then celebrated and registered.

- **Competent agency:** Registro Civil (Civil Registry office of the domicile of either party, or consular office); a notary may handle the alternative deed
- **Regulating norm:** [Real Decreto de 24 de julio de 1889 (Código Civil), art. 51](https://www.boe.es/buscar/act.php?id=BOE-A-1889-4763)
- **Regulating norm:** [Real Decreto de 24 de julio de 1889 (Código Civil), art. 56](https://www.boe.es/buscar/act.php?id=BOE-A-1889-4763)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 58](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 59](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Official page:** [Expediente registral y acta de autorización matrimonial](https://www.mjusticia.gob.es/ciudadania/tramites/expediente-registral-acta-autorizacion-matrimonial)
- **Official page:** [Matrimonio](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/familia/pareja/matrimonio)

| Node | Type | What it is |
|---|---|---|
| `marriage-file` | `Procedure` | Marriage file and marriage registration |
| `marriage` | `LifeEvent` | Two people decide to marry |
| `registro-civil` | `Agency` | Registro Civil (Civil Registry) |
| `marriage-authorisation-request` | `FormOrFee` | Request for authorisation signed by both parties |
| `identity-document` | `Document` | DNI, NIE or passport of both parties |
| `literal-birth-certificate` | `Document` | Literal birth certificate, when the receiving body cannot consult it |
| `previous-marriage-certificate` | `Document` | Literal certificate of any previous marriage, when it cannot be consulted |
| `proof-of-dissolution` | `Document` | Proof that previous marriages were dissolved |
| `municipal-register-certificate` | `Document` | Municipal register certificate (certificado de empadronamiento) |
| `witness-identification` | `Document` | Identification of the witnesses |
| `common-children-data` | `Document` | Identifying data of common children |
| `power-of-attorney` | `Document` | Power of attorney for marriage by proxy |
| `medical-opinion` | `Document` | Medical opinion on capacity to consent |
| `emancipation-or-dispensation` | `Document` | Proof of emancipation or dispensation |
| `previously-married` | `Requirement` | One of the parties was married before |
| `common-children` | `Requirement` | The parties have children in common |
| `marriage-by-proxy` | `Requirement` | The marriage is by proxy |
| `consent-capacity-in-doubt` | `Requirement` | A health condition clearly and substantially may prevent consent despite support measures |
| `minor-or-impediment` | `Requirement` | Emancipation or a dispensation is needed |
| `marrying-abroad-certificate-required` | `Requirement` | Marrying abroad or in a religious form where a certificate of capacity is demanded |
| `in-person` | `Channel` | In person |
| `by-post` | `Channel` | By post |
| `codigo-civil-art-51` | `Article` | Who is competent to check the requirements and to celebrate the marriage |
| `codigo-civil` | `Norm` | [Real Decreto de 24 de julio de 1889 (Código Civil)](https://www.boe.es/buscar/act.php?id=BOE-A-1889-4763) |
| `codigo-civil-art-56` | `Article` | Prior proof of capacity and absence of impediments |
| `lrc-art-58` | `Article` | Marriage authorisation procedure |
| `lrc` | `Norm` | [Ley 20/2011, de 21 de julio, del Registro Civil](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628) |
| `lrc-art-59` | `Article` | Registration of the marriage |
| `justice-marriage-file-page` | `OfficialPage` | [Expediente registral y acta de autorización matrimonial](https://www.mjusticia.gob.es/ciudadania/tramites/expediente-registral-acta-autorizacion-matrimonial) |
| `pag-marriage-page` | `OfficialPage` | [Matrimonio](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/familia/pareja/matrimonio) |
| `submit-authorisation-request` | `Step` | Submit the signed request and documents at the registry of either domicile |
| `document-previous-marriage` | `Step` | Prove the previous marriage and its dissolution |
| `declare-common-children` | `Step` | Give the identifying data of common children |
| `provide-proxy-power` | `Step` | Provide the power of attorney for marriage by proxy |
| `prove-emancipation-or-dispensation` | `Step` | Prove emancipation or dispensation |
| `hear-parties` | `Step` | The registry officer hears each party separately and in private |
| `obtain-medical-opinion` | `Step` | Obtain a medical opinion on capacity to consent |
| `resolve-authorisation` | `Step` | Reasoned resolution authorising or refusing the marriage, with the matrimonial property regime |
| `issue-capacity-certificate` | `Step` | Receive the certificate of matrimonial capacity |
| `celebrate-marriage` | `Step` | Celebrate the marriage before a competent authority and two witnesses |
| `register-marriage` | `Step` | Registration of the marriage and delivery of the certificate to each spouse |

Edges:

- `marriage` `involves` → `marriage-file`
- `marriage-file` `competence_of` → `registro-civil`
- `marriage-file` `regulated_by` → `codigo-civil-art-51`, `codigo-civil-art-56`, `lrc-art-58`, `lrc-art-59`
- `codigo-civil-art-51` `part_of` → `codigo-civil`
- `codigo-civil-art-56` `part_of` → `codigo-civil`
- `lrc-art-58` `part_of` → `lrc`
- `lrc-art-59` `part_of` → `lrc`
- `marriage-file` `has_step` → `submit-authorisation-request`, `document-previous-marriage`, `declare-common-children`, `provide-proxy-power`, `prove-emancipation-or-dispensation`, `hear-parties`, `obtain-medical-opinion`, `resolve-authorisation`, `issue-capacity-certificate`, `celebrate-marriage`, `register-marriage`
- `submit-authorisation-request` `requires` → `marriage-authorisation-request`, `identity-document`, `literal-birth-certificate`, `municipal-register-certificate`, `witness-identification`
- `submit-authorisation-request` `via` → `in-person`, `by-post`
- `submit-authorisation-request` `done_at` → `justice-marriage-file-page`, `pag-marriage-page`
- `submit-authorisation-request` `precedes` → `hear-parties`
- `document-previous-marriage` `applies_if` → `previously-married`
- `document-previous-marriage` `requires` → `previous-marriage-certificate`, `proof-of-dissolution`
- `document-previous-marriage` `done_at` → `justice-marriage-file-page`, `pag-marriage-page`
- `document-previous-marriage` `precedes` → `hear-parties`
- `declare-common-children` `applies_if` → `common-children`
- `declare-common-children` `requires` → `common-children-data`
- `declare-common-children` `done_at` → `justice-marriage-file-page`
- `provide-proxy-power` `applies_if` → `marriage-by-proxy`
- `provide-proxy-power` `requires` → `power-of-attorney`
- `provide-proxy-power` `done_at` → `justice-marriage-file-page`
- `prove-emancipation-or-dispensation` `applies_if` → `minor-or-impediment`
- `prove-emancipation-or-dispensation` `requires` → `emancipation-or-dispensation`
- `prove-emancipation-or-dispensation` `done_at` → `pag-marriage-page`
- `hear-parties` `done_at` → `justice-marriage-file-page`
- `hear-parties` `precedes` → `resolve-authorisation`
- `obtain-medical-opinion` `applies_if` → `consent-capacity-in-doubt`
- `obtain-medical-opinion` `requires` → `medical-opinion`
- `obtain-medical-opinion` `done_at` → `justice-marriage-file-page`, `pag-marriage-page`
- `obtain-medical-opinion` `precedes` → `resolve-authorisation`
- `resolve-authorisation` `done_at` → `justice-marriage-file-page`, `pag-marriage-page`
- `resolve-authorisation` `precedes` → `celebrate-marriage`, `issue-capacity-certificate`
- `issue-capacity-certificate` `applies_if` → `marrying-abroad-certificate-required`
- `issue-capacity-certificate` `done_at` → `pag-marriage-page`
- `celebrate-marriage` `via` → `in-person`
- `celebrate-marriage` `done_at` → `pag-marriage-page`
- `celebrate-marriage` `precedes` → `register-marriage`
- `register-marriage` `done_at` → `pag-marriage-page`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The notarial route (a deed before a notary of either domicile) is an alternative competent authority: a notary is not a public body, so it is not an Agency.<br>Who celebrates (mayor or councillor, justice administration lawyer, notary, consular official) depends on who resolved the file: alternative competent bodies and that dependency cannot be expressed.<br>The capacity certificate is valid for six months, and after a year without marriage new announcements or checks are needed: validity periods and expiry cannot be expressed.<br>An appeal against the resolution goes to the registry officer and then to the Dirección General de Seguridad Jurídica y Fe Pública: appeals cannot be expressed.<br>The content of the request (identity and profession, previous spouses, declaration of no impediment, chosen authority, places of residence in the last two years) cannot be expressed as data items.<br>A marriage in danger of death needs no prior file: an exemption from the whole procedure cannot be expressed.<br>Religious and foreign marriages reach the registry through a certificate, without this file: alternative routes to registration cannot be expressed.<br>Which registry is competent (domicile of either party, common domicile under the new model, consular office) cannot be expressed.<br>Foreign couples may marry under the form of their personal law: a choice of applicable law cannot be expressed. |

```yaml
procedure: marriage-file
domain: family
coverage: "partial"
missing:
  - "The notarial route (a deed before a notary of either domicile) is an alternative competent authority: a notary is not a public body, so it is not an Agency."
  - "Who celebrates (mayor or councillor, justice administration lawyer, notary, consular official) depends on who resolved the file: alternative competent bodies and that dependency cannot be expressed."
  - "The capacity certificate is valid for six months, and after a year without marriage new announcements or checks are needed: validity periods and expiry cannot be expressed."
  - "An appeal against the resolution goes to the registry officer and then to the Dirección General de Seguridad Jurídica y Fe Pública: appeals cannot be expressed."
  - "The content of the request (identity and profession, previous spouses, declaration of no impediment, chosen authority, places of residence in the last two years) cannot be expressed as data items."
  - "A marriage in danger of death needs no prior file: an exemption from the whole procedure cannot be expressed."
  - "Religious and foreign marriages reach the registry through a certificate, without this file: alternative routes to registration cannot be expressed."
  - "Which registry is competent (domicile of either party, common domicile under the new model, consular office) cannot be expressed."
  - "Foreign couples may marry under the form of their personal law: a choice of applicable law cannot be expressed."
nodes:
  - {id: marriage-file, type: Procedure}
  - {id: marriage, type: LifeEvent}
  - {id: registro-civil, type: Agency}
  - {id: marriage-authorisation-request, type: FormOrFee}
  - {id: identity-document, type: Document}
  - {id: literal-birth-certificate, type: Document}
  - {id: previous-marriage-certificate, type: Document}
  - {id: proof-of-dissolution, type: Document}
  - {id: municipal-register-certificate, type: Document}
  - {id: witness-identification, type: Document}
  - {id: common-children-data, type: Document}
  - {id: power-of-attorney, type: Document}
  - {id: medical-opinion, type: Document}
  - {id: emancipation-or-dispensation, type: Document}
  - {id: previously-married, type: Requirement}
  - {id: common-children, type: Requirement}
  - {id: marriage-by-proxy, type: Requirement}
  - {id: consent-capacity-in-doubt, type: Requirement}
  - {id: minor-or-impediment, type: Requirement}
  - {id: marrying-abroad-certificate-required, type: Requirement}
  - {id: in-person, type: Channel}
  - {id: by-post, type: Channel}
  - {id: codigo-civil-art-51, type: Article}
  - {id: codigo-civil, type: Norm}
  - {id: codigo-civil-art-56, type: Article}
  - {id: lrc-art-58, type: Article}
  - {id: lrc, type: Norm}
  - {id: lrc-art-59, type: Article}
  - {id: justice-marriage-file-page, type: OfficialPage}
  - {id: pag-marriage-page, type: OfficialPage}
  - {id: submit-authorisation-request, type: Step}
  - {id: document-previous-marriage, type: Step}
  - {id: declare-common-children, type: Step}
  - {id: provide-proxy-power, type: Step}
  - {id: prove-emancipation-or-dispensation, type: Step}
  - {id: hear-parties, type: Step}
  - {id: obtain-medical-opinion, type: Step}
  - {id: resolve-authorisation, type: Step}
  - {id: issue-capacity-certificate, type: Step}
  - {id: celebrate-marriage, type: Step}
  - {id: register-marriage, type: Step}
edges:
  - {from: marriage, relation: involves, to: marriage-file}
  - {from: marriage-file, relation: competence_of, to: registro-civil}
  - {from: marriage-file, relation: regulated_by, to: codigo-civil-art-51}
  - {from: codigo-civil-art-51, relation: part_of, to: codigo-civil}
  - {from: marriage-file, relation: regulated_by, to: codigo-civil-art-56}
  - {from: codigo-civil-art-56, relation: part_of, to: codigo-civil}
  - {from: marriage-file, relation: regulated_by, to: lrc-art-58}
  - {from: lrc-art-58, relation: part_of, to: lrc}
  - {from: marriage-file, relation: regulated_by, to: lrc-art-59}
  - {from: lrc-art-59, relation: part_of, to: lrc}
  - {from: marriage-file, relation: has_step, to: submit-authorisation-request}
  - {from: marriage-file, relation: has_step, to: document-previous-marriage}
  - {from: marriage-file, relation: has_step, to: declare-common-children}
  - {from: marriage-file, relation: has_step, to: provide-proxy-power}
  - {from: marriage-file, relation: has_step, to: prove-emancipation-or-dispensation}
  - {from: marriage-file, relation: has_step, to: hear-parties}
  - {from: marriage-file, relation: has_step, to: obtain-medical-opinion}
  - {from: marriage-file, relation: has_step, to: resolve-authorisation}
  - {from: marriage-file, relation: has_step, to: issue-capacity-certificate}
  - {from: marriage-file, relation: has_step, to: celebrate-marriage}
  - {from: marriage-file, relation: has_step, to: register-marriage}
  - {from: submit-authorisation-request, relation: requires, to: marriage-authorisation-request}
  - {from: submit-authorisation-request, relation: requires, to: identity-document}
  - {from: submit-authorisation-request, relation: requires, to: literal-birth-certificate}
  - {from: submit-authorisation-request, relation: requires, to: municipal-register-certificate}
  - {from: submit-authorisation-request, relation: requires, to: witness-identification}
  - {from: submit-authorisation-request, relation: via, to: in-person}
  - {from: submit-authorisation-request, relation: via, to: by-post}
  - {from: submit-authorisation-request, relation: done_at, to: justice-marriage-file-page}
  - {from: submit-authorisation-request, relation: done_at, to: pag-marriage-page}
  - {from: submit-authorisation-request, relation: precedes, to: hear-parties}
  - {from: document-previous-marriage, relation: applies_if, to: previously-married}
  - {from: document-previous-marriage, relation: requires, to: previous-marriage-certificate}
  - {from: document-previous-marriage, relation: requires, to: proof-of-dissolution}
  - {from: document-previous-marriage, relation: done_at, to: justice-marriage-file-page}
  - {from: document-previous-marriage, relation: done_at, to: pag-marriage-page}
  - {from: document-previous-marriage, relation: precedes, to: hear-parties}
  - {from: declare-common-children, relation: applies_if, to: common-children}
  - {from: declare-common-children, relation: requires, to: common-children-data}
  - {from: declare-common-children, relation: done_at, to: justice-marriage-file-page}
  - {from: provide-proxy-power, relation: applies_if, to: marriage-by-proxy}
  - {from: provide-proxy-power, relation: requires, to: power-of-attorney}
  - {from: provide-proxy-power, relation: done_at, to: justice-marriage-file-page}
  - {from: prove-emancipation-or-dispensation, relation: applies_if, to: minor-or-impediment}
  - {from: prove-emancipation-or-dispensation, relation: requires, to: emancipation-or-dispensation}
  - {from: prove-emancipation-or-dispensation, relation: done_at, to: pag-marriage-page}
  - {from: hear-parties, relation: done_at, to: justice-marriage-file-page}
  - {from: hear-parties, relation: precedes, to: resolve-authorisation}
  - {from: obtain-medical-opinion, relation: applies_if, to: consent-capacity-in-doubt}
  - {from: obtain-medical-opinion, relation: requires, to: medical-opinion}
  - {from: obtain-medical-opinion, relation: done_at, to: justice-marriage-file-page}
  - {from: obtain-medical-opinion, relation: done_at, to: pag-marriage-page}
  - {from: obtain-medical-opinion, relation: precedes, to: resolve-authorisation}
  - {from: resolve-authorisation, relation: done_at, to: justice-marriage-file-page}
  - {from: resolve-authorisation, relation: done_at, to: pag-marriage-page}
  - {from: resolve-authorisation, relation: precedes, to: celebrate-marriage}
  - {from: resolve-authorisation, relation: precedes, to: issue-capacity-certificate}
  - {from: issue-capacity-certificate, relation: applies_if, to: marrying-abroad-certificate-required}
  - {from: issue-capacity-certificate, relation: done_at, to: pag-marriage-page}
  - {from: celebrate-marriage, relation: via, to: in-person}
  - {from: celebrate-marriage, relation: done_at, to: pag-marriage-page}
  - {from: celebrate-marriage, relation: precedes, to: register-marriage}
  - {from: register-marriage, relation: done_at, to: pag-marriage-page}
```

### Death registration (*Inscripción de defunción en el Registro Civil*)

Registers a death, which is compulsory, on a declaration in the official form with the medical death certificate. Funeral homes usually file it for the family, health centres notify electronically, and the registry then issues the burial or cremation licence.

- **Competent agency:** Registro Civil (Civil Registry office of the place of death)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 62](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 63](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 64](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 65](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 66](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Regulating norm:** [Ley 20/2011, de 21 de julio, del Registro Civil, art. 67](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628)
- **Official page:** [Solicitud de inscripción de defunción](https://www.mjusticia.gob.es/ciudadania/tramites/solicitud-inscripcion-defuncion)
- **Official page:** [Declaración de Defunción en el Registro Civil (Acceso para funerarias)](https://www.mjusticia.gob.es/ciudadania/tramites/declaracion-defuncion-funerarias)
- **Official page:** [Inscripción de Defunción (sede electrónica)](https://sede.mjusticia.gob.es/es/tramites/inscripcion-defuncion)

| Node | Type | What it is |
|---|---|---|
| `death-registration` | `Procedure` | Death registration |
| `death` | `LifeEvent` | A person dies |
| `registro-civil` | `Agency` | Registro Civil (Civil Registry) |
| `medical-death-certificate` | `Document` | Medical death certificate (certificado médico de defunción, paper or electronic) |
| `deceased-identity-document` | `Document` | Copy of the DNI or passport of the deceased |
| `death-declaration-form` | `FormOrFee` | Official death declaration signed by a relative, with authorisation to the funeral home |
| `data-declaration-sheet` | `FormOrFee` | Data declaration sheet (hoja declaratoria de datos) |
| `foreign-death-certificate` | `Document` | Death certificate from the foreign civil registry |
| `spanish-birth-certificate` | `Document` | Literal birth certificate of the deceased from a Spanish registry |
| `spanish-identity-documentation` | `Document` | Spanish identity documentation of the deceased, if available |
| `promoter-address-proof` | `Document` | Proof of the address in Spain of the person requesting registration |
| `judicial-ruling` | `Document` | Court ruling or order establishing the death |
| `death-outside-health-centre` | `Requirement` | The death occurred outside a health centre |
| `natural-death-in-health-centre` | `Requirement` | Natural death in a health centre |
| `funeral-home-electronic-filing` | `Requirement` | Non-judicial death certified electronically or on paper, filed by a funeral home at a registry able to receive it |
| `death-abroad` | `Requirement` | A Spanish citizen died abroad and is registered at the Registro Civil Central |
| `body-missing-or-buried` | `Requirement` | The body disappeared or was buried before registration |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `lrc-art-62` | `Article` | Compulsory registration, declaration, certificate and burial licence |
| `lrc` | `Norm` | [Ley 20/2011, de 21 de julio, del Registro Civil](https://www.boe.es/buscar/act.php?id=BOE-A-2011-12628) |
| `lrc-art-63` | `Article` | Who must promote the death registration |
| `lrc-art-64` | `Article` | Notification of deaths by health centres |
| `lrc-art-65` | `Article` | Deaths outside health centres |
| `lrc-art-66` | `Article` | Medical death certificate |
| `lrc-art-67` | `Article` | Special cases of death registration |
| `justice-death-application-page` | `OfficialPage` | [Solicitud de inscripción de defunción](https://www.mjusticia.gob.es/ciudadania/tramites/solicitud-inscripcion-defuncion) |
| `justice-death-funeral-home-page` | `OfficialPage` | [Declaración de Defunción en el Registro Civil (Acceso para funerarias)](https://www.mjusticia.gob.es/ciudadania/tramites/declaracion-defuncion-funerarias) |
| `justice-death-e-office-page` | `OfficialPage` | [Inscripción de Defunción (sede electrónica)](https://sede.mjusticia.gob.es/es/tramites/inscripcion-defuncion) |
| `certify-death` | `Step` | The doctor certifies the death and sends the certificate to the registry |
| `notify-authority` | `Step` | Inform the public authority, which notifies the registry |
| `notify-from-health-centre` | `Step` | The health centre sends the form and electronic medical certificate to the registry |
| `file-declaration-by-funeral-home` | `Step` | The funeral home files the declaration electronically |
| `declare-death-at-registry` | `Step` | Declare the death in person at the Civil Registry |
| `register-death-abroad` | `Step` | Request registration at the Registro Civil Central of a death abroad |
| `obtain-judicial-declaration` | `Step` | Obtain a court ruling or order establishing the death |
| `register-death` | `Step` | The registry registers the death and issues the death certificate |
| `issue-burial-licence` | `Step` | The registry issues the burial or cremation licence |
| `obtain-judicial-authorisation` | `Step` | Obtain judicial authorisation before the burial licence |
| `signs-of-violent-death` | `Requirement` | There are signs of a violent death |

Edges:

- `death` `involves` → `death-registration`
- `death-registration` `competence_of` → `registro-civil`
- `death-registration` `regulated_by` → `lrc-art-62`, `lrc-art-63`, `lrc-art-64`, `lrc-art-65`, `lrc-art-66`, `lrc-art-67`
- `lrc-art-62` `part_of` → `lrc`
- `lrc-art-63` `part_of` → `lrc`
- `lrc-art-64` `part_of` → `lrc`
- `lrc-art-65` `part_of` → `lrc`
- `lrc-art-66` `part_of` → `lrc`
- `lrc-art-67` `part_of` → `lrc`
- `death-registration` `has_step` → `certify-death`, `notify-authority`, `notify-from-health-centre`, `file-declaration-by-funeral-home`, `declare-death-at-registry`, `register-death-abroad`, `obtain-judicial-declaration`, `register-death`, `issue-burial-licence`
- `certify-death` `requires` → `medical-death-certificate`
- `certify-death` `done_at` → `justice-death-application-page`, `justice-death-funeral-home-page`
- `certify-death` `precedes` → `register-death`
- `notify-authority` `applies_if` → `death-outside-health-centre`
- `notify-authority` `done_at` → `justice-death-application-page`
- `notify-from-health-centre` `applies_if` → `natural-death-in-health-centre`
- `notify-from-health-centre` `requires` → `death-declaration-form`, `medical-death-certificate`
- `notify-from-health-centre` `via` → `online`
- `notify-from-health-centre` `done_at` → `justice-death-application-page`
- `file-declaration-by-funeral-home` `applies_if` → `funeral-home-electronic-filing`
- `file-declaration-by-funeral-home` `requires` → `medical-death-certificate`, `deceased-identity-document`, `death-declaration-form`
- `file-declaration-by-funeral-home` `via` → `online`
- `file-declaration-by-funeral-home` `done_at` → `justice-death-funeral-home-page`, `justice-death-e-office-page`
- `file-declaration-by-funeral-home` `precedes` → `register-death`
- `declare-death-at-registry` `requires` → `medical-death-certificate`, `deceased-identity-document`, `death-declaration-form`
- `declare-death-at-registry` `via` → `in-person`
- `declare-death-at-registry` `done_at` → `justice-death-application-page`
- `declare-death-at-registry` `precedes` → `register-death`
- `register-death-abroad` `applies_if` → `death-abroad`
- `register-death-abroad` `requires` → `foreign-death-certificate`, `spanish-birth-certificate`, `spanish-identity-documentation`, `promoter-address-proof`, `data-declaration-sheet`
- `register-death-abroad` `done_at` → `justice-death-application-page`
- `obtain-judicial-declaration` `applies_if` → `body-missing-or-buried`
- `obtain-judicial-declaration` `requires` → `judicial-ruling`
- `obtain-judicial-declaration` `done_at` → `justice-death-application-page`
- `obtain-judicial-declaration` `precedes` → `register-death`
- `register-death` `done_at` → `justice-death-application-page`
- `register-death` `precedes` → `issue-burial-licence`
- `issue-burial-licence` `done_at` → `justice-death-application-page`
- `death-registration` `has_step` → `obtain-judicial-authorisation`
- `obtain-judicial-authorisation` `applies_if` → `signs-of-violent-death`
- `obtain-judicial-authorisation` `precedes` → `issue-burial-licence`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The declarant or funeral home must complete the health centre's notification within 24 hours, and those outside health centres must report as soon as possible: deadlines cannot be expressed.<br>Who must promote the registration (health centre, certifying doctor, relatives, director of the establishment, residents) cannot be expressed.<br>Declaring in person and filing through a funeral home or health centre are alternatives: alternative steps cannot be marked as such.<br>Without a foreign death certificate a registry file is needed for a death abroad: an alternative prerequisite cannot be expressed.<br>Which registry records the death (place of death, place the body was found, burial or first port on a journey, disaster proceedings) and the possible transfer to the deceased's domicile registry cannot be expressed.<br>The registration closes the person's individual registry record and proves the fact, date, time and place of death: legal effects cannot be expressed.<br>The two ministry pages differ on whether a funeral home can file electronically with a paper medical certificate: conflicting or versioned facts cannot be expressed.<br>Electronic filing depends on the new registry system being installed at the competent office: availability by territory cannot be expressed. |

```yaml
procedure: death-registration
domain: family
coverage: "partial"
missing:
  - "The declarant or funeral home must complete the health centre's notification within 24 hours, and those outside health centres must report as soon as possible: deadlines cannot be expressed."
  - "Who must promote the registration (health centre, certifying doctor, relatives, director of the establishment, residents) cannot be expressed."
  - "Declaring in person and filing through a funeral home or health centre are alternatives: alternative steps cannot be marked as such."
  - "Without a foreign death certificate a registry file is needed for a death abroad: an alternative prerequisite cannot be expressed."
  - "Which registry records the death (place of death, place the body was found, burial or first port on a journey, disaster proceedings) and the possible transfer to the deceased's domicile registry cannot be expressed."
  - "The registration closes the person's individual registry record and proves the fact, date, time and place of death: legal effects cannot be expressed."
  - "The two ministry pages differ on whether a funeral home can file electronically with a paper medical certificate: conflicting or versioned facts cannot be expressed."
  - "Electronic filing depends on the new registry system being installed at the competent office: availability by territory cannot be expressed."
nodes:
  - {id: death-registration, type: Procedure}
  - {id: death, type: LifeEvent}
  - {id: registro-civil, type: Agency}
  - {id: medical-death-certificate, type: Document}
  - {id: deceased-identity-document, type: Document}
  - {id: death-declaration-form, type: FormOrFee}
  - {id: data-declaration-sheet, type: FormOrFee}
  - {id: foreign-death-certificate, type: Document}
  - {id: spanish-birth-certificate, type: Document}
  - {id: spanish-identity-documentation, type: Document}
  - {id: promoter-address-proof, type: Document}
  - {id: judicial-ruling, type: Document}
  - {id: death-outside-health-centre, type: Requirement}
  - {id: natural-death-in-health-centre, type: Requirement}
  - {id: funeral-home-electronic-filing, type: Requirement}
  - {id: death-abroad, type: Requirement}
  - {id: body-missing-or-buried, type: Requirement}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: lrc-art-62, type: Article}
  - {id: lrc, type: Norm}
  - {id: lrc-art-63, type: Article}
  - {id: lrc-art-64, type: Article}
  - {id: lrc-art-65, type: Article}
  - {id: lrc-art-66, type: Article}
  - {id: lrc-art-67, type: Article}
  - {id: justice-death-application-page, type: OfficialPage}
  - {id: justice-death-funeral-home-page, type: OfficialPage}
  - {id: justice-death-e-office-page, type: OfficialPage}
  - {id: certify-death, type: Step}
  - {id: notify-authority, type: Step}
  - {id: notify-from-health-centre, type: Step}
  - {id: file-declaration-by-funeral-home, type: Step}
  - {id: declare-death-at-registry, type: Step}
  - {id: register-death-abroad, type: Step}
  - {id: obtain-judicial-declaration, type: Step}
  - {id: register-death, type: Step}
  - {id: issue-burial-licence, type: Step}
  - {id: obtain-judicial-authorisation, type: Step}
  - {id: signs-of-violent-death, type: Requirement}
edges:
  - {from: death, relation: involves, to: death-registration}
  - {from: death-registration, relation: competence_of, to: registro-civil}
  - {from: death-registration, relation: regulated_by, to: lrc-art-62}
  - {from: lrc-art-62, relation: part_of, to: lrc}
  - {from: death-registration, relation: regulated_by, to: lrc-art-63}
  - {from: lrc-art-63, relation: part_of, to: lrc}
  - {from: death-registration, relation: regulated_by, to: lrc-art-64}
  - {from: lrc-art-64, relation: part_of, to: lrc}
  - {from: death-registration, relation: regulated_by, to: lrc-art-65}
  - {from: lrc-art-65, relation: part_of, to: lrc}
  - {from: death-registration, relation: regulated_by, to: lrc-art-66}
  - {from: lrc-art-66, relation: part_of, to: lrc}
  - {from: death-registration, relation: regulated_by, to: lrc-art-67}
  - {from: lrc-art-67, relation: part_of, to: lrc}
  - {from: death-registration, relation: has_step, to: certify-death}
  - {from: death-registration, relation: has_step, to: notify-authority}
  - {from: death-registration, relation: has_step, to: notify-from-health-centre}
  - {from: death-registration, relation: has_step, to: file-declaration-by-funeral-home}
  - {from: death-registration, relation: has_step, to: declare-death-at-registry}
  - {from: death-registration, relation: has_step, to: register-death-abroad}
  - {from: death-registration, relation: has_step, to: obtain-judicial-declaration}
  - {from: death-registration, relation: has_step, to: register-death}
  - {from: death-registration, relation: has_step, to: issue-burial-licence}
  - {from: certify-death, relation: requires, to: medical-death-certificate}
  - {from: certify-death, relation: done_at, to: justice-death-application-page}
  - {from: certify-death, relation: done_at, to: justice-death-funeral-home-page}
  - {from: certify-death, relation: precedes, to: register-death}
  - {from: notify-authority, relation: applies_if, to: death-outside-health-centre}
  - {from: notify-authority, relation: done_at, to: justice-death-application-page}
  - {from: notify-from-health-centre, relation: applies_if, to: natural-death-in-health-centre}
  - {from: notify-from-health-centre, relation: requires, to: death-declaration-form}
  - {from: notify-from-health-centre, relation: requires, to: medical-death-certificate}
  - {from: notify-from-health-centre, relation: via, to: online}
  - {from: notify-from-health-centre, relation: done_at, to: justice-death-application-page}
  - {from: file-declaration-by-funeral-home, relation: applies_if, to: funeral-home-electronic-filing}
  - {from: file-declaration-by-funeral-home, relation: requires, to: medical-death-certificate}
  - {from: file-declaration-by-funeral-home, relation: requires, to: deceased-identity-document}
  - {from: file-declaration-by-funeral-home, relation: requires, to: death-declaration-form}
  - {from: file-declaration-by-funeral-home, relation: via, to: online}
  - {from: file-declaration-by-funeral-home, relation: done_at, to: justice-death-funeral-home-page}
  - {from: file-declaration-by-funeral-home, relation: done_at, to: justice-death-e-office-page}
  - {from: file-declaration-by-funeral-home, relation: precedes, to: register-death}
  - {from: declare-death-at-registry, relation: requires, to: medical-death-certificate}
  - {from: declare-death-at-registry, relation: requires, to: deceased-identity-document}
  - {from: declare-death-at-registry, relation: requires, to: death-declaration-form}
  - {from: declare-death-at-registry, relation: via, to: in-person}
  - {from: declare-death-at-registry, relation: done_at, to: justice-death-application-page}
  - {from: declare-death-at-registry, relation: precedes, to: register-death}
  - {from: register-death-abroad, relation: applies_if, to: death-abroad}
  - {from: register-death-abroad, relation: requires, to: foreign-death-certificate}
  - {from: register-death-abroad, relation: requires, to: spanish-birth-certificate}
  - {from: register-death-abroad, relation: requires, to: spanish-identity-documentation}
  - {from: register-death-abroad, relation: requires, to: promoter-address-proof}
  - {from: register-death-abroad, relation: requires, to: data-declaration-sheet}
  - {from: register-death-abroad, relation: done_at, to: justice-death-application-page}
  - {from: obtain-judicial-declaration, relation: applies_if, to: body-missing-or-buried}
  - {from: obtain-judicial-declaration, relation: requires, to: judicial-ruling}
  - {from: obtain-judicial-declaration, relation: done_at, to: justice-death-application-page}
  - {from: obtain-judicial-declaration, relation: precedes, to: register-death}
  - {from: register-death, relation: done_at, to: justice-death-application-page}
  - {from: register-death, relation: precedes, to: issue-burial-licence}
  - {from: issue-burial-licence, relation: done_at, to: justice-death-application-page}
  - {from: death-registration, relation: has_step, to: obtain-judicial-authorisation}
  - {from: obtain-judicial-authorisation, relation: applies_if, to: signs-of-violent-death}
  - {from: obtain-judicial-authorisation, relation: precedes, to: issue-burial-licence}
```

### Last-wills certificate (*Certificado de Actos de Última Voluntad*)

Shows whether a deceased person made a will and before which notary; it is needed for any succession act. It can be requested once 15 working days have passed since the death, online, in person or by post, after paying fee 006 on form 790.

- **Competent agency:** Ministerio de Justicia (Registro General de Actos de Última Voluntad)
- **Regulating norm:** [Decreto de 2 de junio de 1944 (Reglamento de la organización y régimen del Notariado), Anexo II, art. 5](https://www.boe.es/buscar/act.php?id=BOE-A-1944-6578)
- **Regulating norm:** [Decreto de 2 de junio de 1944 (Reglamento de la organización y régimen del Notariado), Anexo II, art. 7](https://www.boe.es/buscar/act.php?id=BOE-A-1944-6578)
- **Official page:** [Solicitud de Certificado de Actos de Última Voluntad](https://www.mjusticia.gob.es/ciudadania/tramites/solicitud-certificado-actos-ultima-voluntad-online)
- **Official page:** [Solicitud de Certificado de Actos de Última Voluntad (presencial/ por correo postal)](https://www.mjusticia.gob.es/ciudadania/tramites/solicitud-certificado-actos-ultima-voluntad-presencial-correo)
- **Official page:** [Certificado de Actos de Última Voluntad (sede electrónica)](https://sede.mjusticia.gob.es/es/tramites/certificado-actos-ultima)
- **Official page:** [Descarga del formulario 790](https://www.mjusticia.gob.es/ciudadania/tramites/descarga-formulario-790-certificado-actos-ultima-voluntad)
- **Official page:** [Sucesiones: información general](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/familia/sucesiones/info-general)

| Node | Type | What it is |
|---|---|---|
| `last-wills-certificate` | `Procedure` | Last-wills certificate |
| `death` | `LifeEvent` | A person dies |
| `ministerio-de-justicia` | `Agency` | Ministry of Justice, which keeps the Registro General de Actos de Última Voluntad |
| `death-registration` | `Procedure` | Death registration |
| `form-790` | `FormOrFee` | Modelo 790, application and self-assessment form |
| `fee-790-006` | `FormOrFee` | Fee 006 (EUR 3.86) |
| `literal-death-certificate` | `Document` | Literal death certificate naming the parents of the deceased |
| `electronic-certificate` | `Document` | Electronic certificate or electronic DNI of the applicant |
| `foreign-death-certificate` | `Document` | Legalised and translated foreign death certificate, or the EU multilingual standard form |
| `death-data-not-online` | `Requirement` | The death is before 2 April 2009, is registered at a justice of the peace court, or cannot be checked electronically |
| `death-data-online` | `Requirement` | The death is after 2 April 2009 and its registration can be checked electronically |
| `death-abroad-not-registered` | `Requirement` | The death abroad is not registered at the Registro Civil Central or a Spanish consulate |
| `use-abroad` | `Requirement` | The certificate is to have effect abroad |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `by-post` | `Channel` | By post |
| `reglamento-notarial-annex-2-art-5` | `Article` | Who may obtain certificates from the General Register and the 15-day wait |
| `reglamento-notarial-1944` | `Norm` | [Decreto de 2 de junio de 1944 (Reglamento de la organización y régimen del Notariado)](https://www.boe.es/buscar/act.php?id=BOE-A-1944-6578) |
| `reglamento-notarial-annex-2-art-7` | `Article` | Data and death certificate to be provided with the request |
| `justice-last-wills-online-page` | `OfficialPage` | [Solicitud de Certificado de Actos de Última Voluntad](https://www.mjusticia.gob.es/ciudadania/tramites/solicitud-certificado-actos-ultima-voluntad-online) |
| `justice-last-wills-counter-page` | `OfficialPage` | [Solicitud de Certificado de Actos de Última Voluntad (presencial/ por correo postal)](https://www.mjusticia.gob.es/ciudadania/tramites/solicitud-certificado-actos-ultima-voluntad-presencial-correo) |
| `justice-last-wills-e-office-page` | `OfficialPage` | [Certificado de Actos de Última Voluntad (sede electrónica)](https://sede.mjusticia.gob.es/es/tramites/certificado-actos-ultima) |
| `justice-form-790-page` | `OfficialPage` | [Descarga del formulario 790](https://www.mjusticia.gob.es/ciudadania/tramites/descarga-formulario-790-certificado-actos-ultima-voluntad) |
| `pag-succession-page` | `OfficialPage` | [Sucesiones: información general](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/familia/sucesiones/info-general) |
| `pay-fee` | `Step` | Pay the fee before or during the request |
| `request-online` | `Step` | Request the certificate through the e-office |
| `request-in-person-or-post` | `Step` | Request the certificate in person or by post with form 790 and proof of payment |
| `attach-death-certificate` | `Step` | Attach the literal death certificate |
| `attach-foreign-death-certificate` | `Step` | Attach the foreign death certificate |
| `collect-certificate` | `Step` | Receive or download the certificate |
| `legalise-certificate` | `Step` | Have the certificate legalised |
| `request-own-certificate` | `Step` | Request the certificate on one's own acts |
| `applicant-is-testator` | `Requirement` | The applicant is the person whose acts are certified |

Edges:

- `death` `involves` → `last-wills-certificate`
- `last-wills-certificate` `competence_of` → `ministerio-de-justicia`
- `last-wills-certificate` `regulated_by` → `reglamento-notarial-annex-2-art-5`, `reglamento-notarial-annex-2-art-7`
- `reglamento-notarial-annex-2-art-5` `part_of` → `reglamento-notarial-1944`
- `reglamento-notarial-annex-2-art-7` `part_of` → `reglamento-notarial-1944`
- `last-wills-certificate` `has_step` → `pay-fee`, `request-online`, `request-in-person-or-post`, `attach-death-certificate`, `attach-foreign-death-certificate`, `collect-certificate`, `legalise-certificate`
- `pay-fee` `requires` → `form-790`, `fee-790-006`
- `pay-fee` `via` → `online`, `in-person`
- `pay-fee` `done_at` → `justice-last-wills-counter-page`, `justice-last-wills-online-page`, `justice-form-790-page`
- `pay-fee` `precedes` → `request-online`, `request-in-person-or-post`
- `request-online` `applies_if` → `death-data-online`
- `request-online` `requires` → `electronic-certificate`
- `request-online` `via` → `online`
- `request-online` `done_at` → `justice-last-wills-online-page`, `justice-last-wills-e-office-page`
- `request-in-person-or-post` `requires` → `form-790`
- `request-in-person-or-post` `via` → `in-person`, `by-post`
- `request-in-person-or-post` `done_at` → `justice-last-wills-counter-page`, `pag-succession-page`
- `attach-death-certificate` `applies_if` → `death-data-not-online`
- `attach-death-certificate` `requires` → `literal-death-certificate`
- `attach-death-certificate` `done_at` → `justice-last-wills-counter-page`, `justice-last-wills-e-office-page`
- `attach-foreign-death-certificate` `applies_if` → `death-abroad-not-registered`
- `attach-foreign-death-certificate` `requires` → `foreign-death-certificate`
- `attach-foreign-death-certificate` `done_at` → `justice-last-wills-counter-page`
- `collect-certificate` `via` → `online`, `in-person`, `by-post`
- `collect-certificate` `done_at` → `justice-last-wills-e-office-page`, `justice-last-wills-counter-page`
- `legalise-certificate` `applies_if` → `use-abroad`
- `legalise-certificate` `done_at` → `justice-last-wills-counter-page`, `pag-succession-page`
- `last-wills-certificate` `requires` → `death-registration`
- `last-wills-certificate` `has_step` → `request-own-certificate`
- `request-own-certificate` `applies_if` → `applicant-is-testator`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The request cannot be filed until 15 working days after the death (the regulation's annex says fifteen days): a waiting period after an event cannot be expressed.<br>Who may request (any interested person once the death is proven) is a condition on the whole procedure: Procedure to Requirement is not an allowed pair.<br>An online request must use an electronic certificate other than the deceased's: a condition on a Document cannot be expressed.<br>Online, in-person and postal requests are alternative routes: alternative steps cannot be marked as such.<br>Payment options (online banking, bank counter, transfer from abroad) and the fee amount cannot be expressed as attributes of the fee.<br>Issue times (normally at once in person, about 10 working days by post) and the 90-day download window cannot be expressed.<br>The filing office differs between the Comunidad de Madrid and the rest of Spain: territorial variants of a step cannot be expressed.<br>The certificate is used to obtain a copy of the last will from the notary and for succession acts, which are not drawn: a downstream use that is not a legal obligation cannot be expressed. |

```yaml
procedure: last-wills-certificate
domain: family
coverage: "partial"
missing:
  - "The request cannot be filed until 15 working days after the death (the regulation's annex says fifteen days): a waiting period after an event cannot be expressed."
  - "Who may request (any interested person once the death is proven) is a condition on the whole procedure: Procedure to Requirement is not an allowed pair."
  - "An online request must use an electronic certificate other than the deceased's: a condition on a Document cannot be expressed."
  - "Online, in-person and postal requests are alternative routes: alternative steps cannot be marked as such."
  - "Payment options (online banking, bank counter, transfer from abroad) and the fee amount cannot be expressed as attributes of the fee."
  - "Issue times (normally at once in person, about 10 working days by post) and the 90-day download window cannot be expressed."
  - "The filing office differs between the Comunidad de Madrid and the rest of Spain: territorial variants of a step cannot be expressed."
  - "The certificate is used to obtain a copy of the last will from the notary and for succession acts, which are not drawn: a downstream use that is not a legal obligation cannot be expressed."
nodes:
  - {id: last-wills-certificate, type: Procedure}
  - {id: death, type: LifeEvent}
  - {id: ministerio-de-justicia, type: Agency}
  - {id: death-registration, type: Procedure}
  - {id: form-790, type: FormOrFee}
  - {id: fee-790-006, type: FormOrFee}
  - {id: literal-death-certificate, type: Document}
  - {id: electronic-certificate, type: Document}
  - {id: foreign-death-certificate, type: Document}
  - {id: death-data-not-online, type: Requirement}
  - {id: death-data-online, type: Requirement}
  - {id: death-abroad-not-registered, type: Requirement}
  - {id: use-abroad, type: Requirement}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: by-post, type: Channel}
  - {id: reglamento-notarial-annex-2-art-5, type: Article}
  - {id: reglamento-notarial-1944, type: Norm}
  - {id: reglamento-notarial-annex-2-art-7, type: Article}
  - {id: justice-last-wills-online-page, type: OfficialPage}
  - {id: justice-last-wills-counter-page, type: OfficialPage}
  - {id: justice-last-wills-e-office-page, type: OfficialPage}
  - {id: justice-form-790-page, type: OfficialPage}
  - {id: pag-succession-page, type: OfficialPage}
  - {id: pay-fee, type: Step}
  - {id: request-online, type: Step}
  - {id: request-in-person-or-post, type: Step}
  - {id: attach-death-certificate, type: Step}
  - {id: attach-foreign-death-certificate, type: Step}
  - {id: collect-certificate, type: Step}
  - {id: legalise-certificate, type: Step}
  - {id: request-own-certificate, type: Step}
  - {id: applicant-is-testator, type: Requirement}
edges:
  - {from: death, relation: involves, to: last-wills-certificate}
  - {from: last-wills-certificate, relation: competence_of, to: ministerio-de-justicia}
  - {from: last-wills-certificate, relation: regulated_by, to: reglamento-notarial-annex-2-art-5}
  - {from: reglamento-notarial-annex-2-art-5, relation: part_of, to: reglamento-notarial-1944}
  - {from: last-wills-certificate, relation: regulated_by, to: reglamento-notarial-annex-2-art-7}
  - {from: reglamento-notarial-annex-2-art-7, relation: part_of, to: reglamento-notarial-1944}
  - {from: last-wills-certificate, relation: has_step, to: pay-fee}
  - {from: last-wills-certificate, relation: has_step, to: request-online}
  - {from: last-wills-certificate, relation: has_step, to: request-in-person-or-post}
  - {from: last-wills-certificate, relation: has_step, to: attach-death-certificate}
  - {from: last-wills-certificate, relation: has_step, to: attach-foreign-death-certificate}
  - {from: last-wills-certificate, relation: has_step, to: collect-certificate}
  - {from: last-wills-certificate, relation: has_step, to: legalise-certificate}
  - {from: pay-fee, relation: requires, to: form-790}
  - {from: pay-fee, relation: requires, to: fee-790-006}
  - {from: pay-fee, relation: via, to: online}
  - {from: pay-fee, relation: via, to: in-person}
  - {from: pay-fee, relation: done_at, to: justice-last-wills-counter-page}
  - {from: pay-fee, relation: done_at, to: justice-last-wills-online-page}
  - {from: pay-fee, relation: done_at, to: justice-form-790-page}
  - {from: pay-fee, relation: precedes, to: request-online}
  - {from: pay-fee, relation: precedes, to: request-in-person-or-post}
  - {from: request-online, relation: applies_if, to: death-data-online}
  - {from: request-online, relation: requires, to: electronic-certificate}
  - {from: request-online, relation: via, to: online}
  - {from: request-online, relation: done_at, to: justice-last-wills-online-page}
  - {from: request-online, relation: done_at, to: justice-last-wills-e-office-page}
  - {from: request-in-person-or-post, relation: requires, to: form-790}
  - {from: request-in-person-or-post, relation: via, to: in-person}
  - {from: request-in-person-or-post, relation: via, to: by-post}
  - {from: request-in-person-or-post, relation: done_at, to: justice-last-wills-counter-page}
  - {from: request-in-person-or-post, relation: done_at, to: pag-succession-page}
  - {from: attach-death-certificate, relation: applies_if, to: death-data-not-online}
  - {from: attach-death-certificate, relation: requires, to: literal-death-certificate}
  - {from: attach-death-certificate, relation: done_at, to: justice-last-wills-counter-page}
  - {from: attach-death-certificate, relation: done_at, to: justice-last-wills-e-office-page}
  - {from: attach-foreign-death-certificate, relation: applies_if, to: death-abroad-not-registered}
  - {from: attach-foreign-death-certificate, relation: requires, to: foreign-death-certificate}
  - {from: attach-foreign-death-certificate, relation: done_at, to: justice-last-wills-counter-page}
  - {from: collect-certificate, relation: via, to: online}
  - {from: collect-certificate, relation: via, to: in-person}
  - {from: collect-certificate, relation: via, to: by-post}
  - {from: collect-certificate, relation: done_at, to: justice-last-wills-e-office-page}
  - {from: collect-certificate, relation: done_at, to: justice-last-wills-counter-page}
  - {from: legalise-certificate, relation: applies_if, to: use-abroad}
  - {from: legalise-certificate, relation: done_at, to: justice-last-wills-counter-page}
  - {from: legalise-certificate, relation: done_at, to: pag-succession-page}
  - {from: last-wills-certificate, relation: requires, to: death-registration}
  - {from: last-wills-certificate, relation: has_step, to: request-own-certificate}
  - {from: request-own-certificate, relation: applies_if, to: applicant-is-testator}
```

## Immigration

### Foreigner identity number on request (*Asignación de NIE a instancia del interesado*)

A foreigner who deals with Spain for economic, professional or social reasons, and is not in Spain irregularly, asks the police for a foreigner identity number, stating the reasons. The request is made in Spain or, from abroad, through a Spanish consulate, on form EX15 with the fee paid on form 790 code 012. The legal time limit is five days, and silence means refusal.

- **Competent agency:** Dirección General de la Policía (state police); applications from abroad go through Spanish consular offices to the Comisaría General de Extranjería y Fronteras
- **Regulating norm:** [Real Decreto 1155/2024, de 19 de noviembre (Reglamento de la Ley Orgánica 4/2000, sobre derechos y libertades de los extranjeros en España), art. 205](https://www.boe.es/buscar/act.php?id=BOE-A-2024-24099)
- **Official page:** [Asignación de NIE a instancia de interesado](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_asignacion_nie.php)
- **Official page:** [Foreigner Identity Number (NIE), Consulate of Spain in Washington](https://www.exteriores.gob.es/Consulados/washington/en/ServiciosConsulares/Paginas/Consular/NIE.aspx)
- **Official page:** [Tasas de extranjería](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tasas.php)

| Node | Type | What it is |
|---|---|---|
| `nie-assignment` | `Procedure` | Foreigner identity number on request |
| `dgp` | `Agency` | Dirección General de la Policía (state police directorate) |
| `rd-1155-2024-art-205` | `Article` | Foreigner identity number: who receives it and how it is requested |
| `rd-1155-2024` | `Norm` | [Real Decreto 1155/2024, de 19 de noviembre (Reglamento de la Ley Orgánica 4/2000, sobre derechos y libertades de los extranjeros en España)](https://www.boe.es/buscar/act.php?id=BOE-A-2024-24099) |
| `police-nie-page` | `OfficialPage` | [Asignación de NIE a instancia de interesado](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_asignacion_nie.php) |
| `washington-consulate-nie-page` | `OfficialPage` | [Foreigner Identity Number (NIE), Consulate of Spain in Washington](https://www.exteriores.gob.es/Consulados/washington/en/ServiciosConsulares/Paginas/Consular/NIE.aspx) |
| `police-immigration-fees-page` | `OfficialPage` | [Tasas de extranjería](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tasas.php) |
| `pay-nie-fee` | `Step` | Complete form 790 code 012 and pay the fee |
| `apply-in-spain` | `Step` | Apply in Spain at the police directorate, an immigration office or a police station |
| `apply-at-consulate` | `Step` | Apply through the Spanish consular office |
| `modelo-790-012` | `FormOrFee` | Modelo 790 code 012, police fee payment (9.84 euros for this request) |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `ex15` | `FormOrFee` | Form EX15, application for NIE and certificates |
| `fee-receipt` | `Document` | Proof of payment of the fee |
| `applicant-in-spain` | `Requirement` | The applicant is in Spain |
| `passport-or-eu-id` | `Document` | Valid passport, or national identity document for EU nationals, with a copy |
| `consular-residence-proof` | `Document` | Proof of residence in the consular district, as listed by the Washington consulate |
| `applicant-outside-spain` | `Requirement` | The applicant is not in Spain |

Edges:

- `nie-assignment` `competence_of` → `dgp`
- `nie-assignment` `regulated_by` → `rd-1155-2024-art-205`
- `rd-1155-2024-art-205` `part_of` → `rd-1155-2024`
- `nie-assignment` `has_step` → `pay-nie-fee`, `apply-in-spain`, `apply-at-consulate`
- `pay-nie-fee` `requires` → `modelo-790-012`
- `pay-nie-fee` `via` → `online`, `in-person`
- `pay-nie-fee` `done_at` → `police-nie-page`, `police-immigration-fees-page`, `washington-consulate-nie-page`
- `apply-in-spain` `requires` → `ex15`, `fee-receipt`
- `apply-in-spain` `applies_if` → `applicant-in-spain`
- `apply-in-spain` `via` → `in-person`
- `apply-in-spain` `done_at` → `police-nie-page`
- `apply-at-consulate` `requires` → `ex15`, `modelo-790-012`, `passport-or-eu-id`, `consular-residence-proof`
- `apply-at-consulate` `applies_if` → `applicant-outside-spain`
- `apply-at-consulate` `via` → `in-person`
- `apply-at-consulate` `done_at` → `washington-consulate-nie-page`, `police-nie-page`
- `pay-nie-fee` `precedes` → `apply-in-spain`, `apply-at-consulate`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The applicant must not be in Spain irregularly: a condition on the whole procedure, and Procedure to Requirement is not an allowed pair.<br>The reasons for the request must be stated in it: data items cannot be expressed.<br>The five-day time limit to decide cannot be expressed as a deadline.<br>Silence after the time limit means refusal: the effect of no answer cannot be expressed.<br>The 9.84 euro amount cannot be expressed as data.<br>A representative needs a power of attorney and identification: a Document cannot carry its own condition.<br>A minor or incapacitated applicant also needs proof of the family tie or guardianship: a Document cannot carry its own condition.<br>Consular documents, payment methods and processing times differ between consulates: a rule local to one office cannot be expressed.<br>The police also assigns the number on its own initiative in other immigration procedures: an action started by the agency cannot be expressed.<br>The number identifies the holder but gives no right of residence: the result of a procedure and its effects cannot be expressed. |

```yaml
procedure: nie-assignment
domain: immigration
coverage: "partial"
missing:
  - "The applicant must not be in Spain irregularly: a condition on the whole procedure, and Procedure to Requirement is not an allowed pair."
  - "The reasons for the request must be stated in it: data items cannot be expressed."
  - "The five-day time limit to decide cannot be expressed as a deadline."
  - "Silence after the time limit means refusal: the effect of no answer cannot be expressed."
  - "The 9.84 euro amount cannot be expressed as data."
  - "A representative needs a power of attorney and identification: a Document cannot carry its own condition."
  - "A minor or incapacitated applicant also needs proof of the family tie or guardianship: a Document cannot carry its own condition."
  - "Consular documents, payment methods and processing times differ between consulates: a rule local to one office cannot be expressed."
  - "The police also assigns the number on its own initiative in other immigration procedures: an action started by the agency cannot be expressed."
  - "The number identifies the holder but gives no right of residence: the result of a procedure and its effects cannot be expressed."
nodes:
  - {id: nie-assignment, type: Procedure}
  - {id: dgp, type: Agency}
  - {id: rd-1155-2024-art-205, type: Article}
  - {id: rd-1155-2024, type: Norm}
  - {id: police-nie-page, type: OfficialPage}
  - {id: washington-consulate-nie-page, type: OfficialPage}
  - {id: police-immigration-fees-page, type: OfficialPage}
  - {id: pay-nie-fee, type: Step}
  - {id: apply-in-spain, type: Step}
  - {id: apply-at-consulate, type: Step}
  - {id: modelo-790-012, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: ex15, type: FormOrFee}
  - {id: fee-receipt, type: Document}
  - {id: applicant-in-spain, type: Requirement}
  - {id: passport-or-eu-id, type: Document}
  - {id: consular-residence-proof, type: Document}
  - {id: applicant-outside-spain, type: Requirement}
edges:
  - {from: nie-assignment, relation: competence_of, to: dgp}
  - {from: nie-assignment, relation: regulated_by, to: rd-1155-2024-art-205}
  - {from: rd-1155-2024-art-205, relation: part_of, to: rd-1155-2024}
  - {from: nie-assignment, relation: has_step, to: pay-nie-fee}
  - {from: pay-nie-fee, relation: requires, to: modelo-790-012}
  - {from: pay-nie-fee, relation: via, to: online}
  - {from: pay-nie-fee, relation: via, to: in-person}
  - {from: pay-nie-fee, relation: done_at, to: police-nie-page}
  - {from: pay-nie-fee, relation: done_at, to: police-immigration-fees-page}
  - {from: pay-nie-fee, relation: done_at, to: washington-consulate-nie-page}
  - {from: nie-assignment, relation: has_step, to: apply-in-spain}
  - {from: apply-in-spain, relation: requires, to: ex15}
  - {from: apply-in-spain, relation: requires, to: fee-receipt}
  - {from: apply-in-spain, relation: applies_if, to: applicant-in-spain}
  - {from: apply-in-spain, relation: via, to: in-person}
  - {from: apply-in-spain, relation: done_at, to: police-nie-page}
  - {from: nie-assignment, relation: has_step, to: apply-at-consulate}
  - {from: apply-at-consulate, relation: requires, to: ex15}
  - {from: apply-at-consulate, relation: requires, to: modelo-790-012}
  - {from: apply-at-consulate, relation: requires, to: passport-or-eu-id}
  - {from: apply-at-consulate, relation: requires, to: consular-residence-proof}
  - {from: apply-at-consulate, relation: applies_if, to: applicant-outside-spain}
  - {from: apply-at-consulate, relation: via, to: in-person}
  - {from: apply-at-consulate, relation: done_at, to: washington-consulate-nie-page}
  - {from: apply-at-consulate, relation: done_at, to: police-nie-page}
  - {from: pay-nie-fee, relation: precedes, to: apply-in-spain}
  - {from: pay-nie-fee, relation: precedes, to: apply-at-consulate}
```

### EU citizen registration certificate (*Certificado de registro de ciudadano de la Unión Europea*)

Citizens of the EU, the European Economic Area or Switzerland who will live in Spain for more than three months apply in person for entry in the central register of foreigners, within three months of arriving. They show a passport or identity card and evidence for their situation (worker, self-employed, student or person with own means), and receive the certificate immediately.

- **Competent agency:** Dirección General de la Policía (state police); filed at the province's immigration office or, failing that, a police station
- **Regulating norm:** [Real Decreto 240/2007, de 16 de febrero (entrada, libre circulación y residencia en España de ciudadanos de la Unión Europea y del Espacio Económico Europeo), art. 7](https://www.boe.es/buscar/act.php?id=BOE-A-2007-4184)
- **Official page:** [Certificado de registro de ciudadano de la Unión Europea](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_certificadoregistro_ciudadanoue.php)
- **Official page:** [Inscribirte como residente](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/residencia/obtencion-residencia/inscribirte-residente)
- **Official page:** [Tasas de extranjería](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tasas.php)

| Node | Type | What it is |
|---|---|---|
| `eu-citizen-registration-certificate` | `Procedure` | EU citizen registration certificate |
| `moving-to-spain` | `LifeEvent` | Coming to live in Spain |
| `dgp` | `Agency` | Dirección General de la Policía (state police directorate) |
| `rd-240-2007-art-7` | `Article` | Residence over three months and registration in the central register of foreigners |
| `rd-240-2007` | `Norm` | [Real Decreto 240/2007, de 16 de febrero (entrada, libre circulación y residencia en España de ciudadanos de la Unión Europea y del Espacio Económico Europeo)](https://www.boe.es/buscar/act.php?id=BOE-A-2007-4184) |
| `police-eu-registration-page` | `OfficialPage` | [Certificado de registro de ciudadano de la Unión Europea](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_certificadoregistro_ciudadanoue.php) |
| `pag-eu-registration-page` | `OfficialPage` | [Inscribirte como residente](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/residencia/obtencion-residencia/inscribirte-residente) |
| `police-immigration-fees-page` | `OfficialPage` | [Tasas de extranjería](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tasas.php) |
| `book-eu-registration-appointment` | `Step` | Ask for an appointment |
| `pay-eu-registration-fee` | `Step` | Complete form 790 code 012 and pay the fee |
| `request-eu-registration` | `Step` | Apply in person for registration |
| `prove-employment` | `Step` | Show that the person is employed |
| `prove-self-employment` | `Step` | Show that the person is self-employed |
| `prove-own-means` | `Step` | Show health insurance and sufficient resources |
| `prove-studies` | `Step` | Show enrolment, health insurance and sufficient resources |
| `modelo-790-012` | `FormOrFee` | Modelo 790 code 012, police fee payment (12 euros for this certificate) |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `ex18` | `FormOrFee` | Form EX18, application for registration of an EU citizen |
| `passport-or-national-id` | `Document` | Valid passport or national identity document |
| `fee-receipt` | `Document` | Proof of payment of the fee |
| `employment-proof` | `Document` | Employer's statement of hiring or certificate of employment |
| `is-employee` | `Requirement` | The person is an employee in Spain |
| `self-employment-proof` | `Document` | Proof of self-employed activity |
| `is-self-employed` | `Requirement` | The person is self-employed in Spain |
| `health-insurance` | `Document` | Public or private health insurance covering the stay in Spain |
| `sufficient-resources-proof` | `Document` | Proof or declaration of sufficient resources |
| `not-working-in-spain` | `Requirement` | The person does not work in Spain |
| `enrolment-proof` | `Document` | Enrolment at a recognised or publicly funded educational centre |
| `is-student` | `Requirement` | The person is a student |
| `municipal-register-registration` | `Procedure` | Registration in the register of the municipality of residence; the entry analysed covers the city of Madrid only |

Edges:

- `moving-to-spain` `involves` → `eu-citizen-registration-certificate`
- `eu-citizen-registration-certificate` `competence_of` → `dgp`
- `eu-citizen-registration-certificate` `regulated_by` → `rd-240-2007-art-7`
- `rd-240-2007-art-7` `part_of` → `rd-240-2007`
- `eu-citizen-registration-certificate` `has_step` → `book-eu-registration-appointment`, `pay-eu-registration-fee`, `request-eu-registration`, `prove-employment`, `prove-self-employment`, `prove-own-means`, `prove-studies`
- `book-eu-registration-appointment` `done_at` → `pag-eu-registration-page`
- `pay-eu-registration-fee` `requires` → `modelo-790-012`
- `pay-eu-registration-fee` `via` → `online`, `in-person`
- `pay-eu-registration-fee` `done_at` → `police-eu-registration-page`, `police-immigration-fees-page`
- `request-eu-registration` `requires` → `ex18`, `passport-or-national-id`, `fee-receipt`
- `request-eu-registration` `via` → `in-person`
- `request-eu-registration` `done_at` → `police-eu-registration-page`, `pag-eu-registration-page`
- `prove-employment` `requires` → `employment-proof`
- `prove-employment` `applies_if` → `is-employee`
- `prove-employment` `via` → `in-person`
- `prove-employment` `done_at` → `pag-eu-registration-page`
- `prove-self-employment` `requires` → `self-employment-proof`
- `prove-self-employment` `applies_if` → `is-self-employed`
- `prove-self-employment` `via` → `in-person`
- `prove-self-employment` `done_at` → `pag-eu-registration-page`
- `prove-own-means` `requires` → `health-insurance`, `sufficient-resources-proof`
- `prove-own-means` `applies_if` → `not-working-in-spain`
- `prove-own-means` `via` → `in-person`
- `prove-own-means` `done_at` → `pag-eu-registration-page`
- `prove-studies` `requires` → `enrolment-proof`, `health-insurance`, `sufficient-resources-proof`
- `prove-studies` `applies_if` → `is-student`
- `prove-studies` `via` → `in-person`
- `prove-studies` `done_at` → `pag-eu-registration-page`
- `book-eu-registration-appointment` `precedes` → `request-eu-registration`
- `pay-eu-registration-fee` `precedes` → `request-eu-registration`
- `eu-citizen-registration-certificate` `requires` → `municipal-register-registration`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The duty applies to EU, EEA and Swiss citizens staying over three months: a condition on the whole procedure, and Procedure to Requirement is not an allowed pair.<br>The three-month deadline from entry cannot be expressed.<br>Several documents prove the same situation (contract, Social Security registration, commercial registry entry, European health card): alternative documents cannot be expressed.<br>An expired passport or identity card is replaced by a copy and the renewal request: a Document cannot carry its own condition or alternatives.<br>A worker who stops working keeps that status in certain cases: an exception to a condition cannot be expressed.<br>The certificate is issued immediately and carries the identity number: the result of a procedure and its timing cannot be expressed.<br>After five years of continuous legal residence a permanent residence certificate can be requested: an optional later procedure that depends on elapsed time cannot be expressed.<br>The 12 euro amount cannot be expressed as data. |

```yaml
procedure: eu-citizen-registration-certificate
domain: immigration
coverage: "partial"
missing:
  - "The duty applies to EU, EEA and Swiss citizens staying over three months: a condition on the whole procedure, and Procedure to Requirement is not an allowed pair."
  - "The three-month deadline from entry cannot be expressed."
  - "Several documents prove the same situation (contract, Social Security registration, commercial registry entry, European health card): alternative documents cannot be expressed."
  - "An expired passport or identity card is replaced by a copy and the renewal request: a Document cannot carry its own condition or alternatives."
  - "A worker who stops working keeps that status in certain cases: an exception to a condition cannot be expressed."
  - "The certificate is issued immediately and carries the identity number: the result of a procedure and its timing cannot be expressed."
  - "After five years of continuous legal residence a permanent residence certificate can be requested: an optional later procedure that depends on elapsed time cannot be expressed."
  - "The 12 euro amount cannot be expressed as data."
nodes:
  - {id: eu-citizen-registration-certificate, type: Procedure}
  - {id: moving-to-spain, type: LifeEvent}
  - {id: dgp, type: Agency}
  - {id: rd-240-2007-art-7, type: Article}
  - {id: rd-240-2007, type: Norm}
  - {id: police-eu-registration-page, type: OfficialPage}
  - {id: pag-eu-registration-page, type: OfficialPage}
  - {id: police-immigration-fees-page, type: OfficialPage}
  - {id: book-eu-registration-appointment, type: Step}
  - {id: pay-eu-registration-fee, type: Step}
  - {id: request-eu-registration, type: Step}
  - {id: prove-employment, type: Step}
  - {id: prove-self-employment, type: Step}
  - {id: prove-own-means, type: Step}
  - {id: prove-studies, type: Step}
  - {id: modelo-790-012, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: ex18, type: FormOrFee}
  - {id: passport-or-national-id, type: Document}
  - {id: fee-receipt, type: Document}
  - {id: employment-proof, type: Document}
  - {id: is-employee, type: Requirement}
  - {id: self-employment-proof, type: Document}
  - {id: is-self-employed, type: Requirement}
  - {id: health-insurance, type: Document}
  - {id: sufficient-resources-proof, type: Document}
  - {id: not-working-in-spain, type: Requirement}
  - {id: enrolment-proof, type: Document}
  - {id: is-student, type: Requirement}
  - {id: municipal-register-registration, type: Procedure}
edges:
  - {from: moving-to-spain, relation: involves, to: eu-citizen-registration-certificate}
  - {from: eu-citizen-registration-certificate, relation: competence_of, to: dgp}
  - {from: eu-citizen-registration-certificate, relation: regulated_by, to: rd-240-2007-art-7}
  - {from: rd-240-2007-art-7, relation: part_of, to: rd-240-2007}
  - {from: eu-citizen-registration-certificate, relation: has_step, to: book-eu-registration-appointment}
  - {from: book-eu-registration-appointment, relation: done_at, to: pag-eu-registration-page}
  - {from: eu-citizen-registration-certificate, relation: has_step, to: pay-eu-registration-fee}
  - {from: pay-eu-registration-fee, relation: requires, to: modelo-790-012}
  - {from: pay-eu-registration-fee, relation: via, to: online}
  - {from: pay-eu-registration-fee, relation: via, to: in-person}
  - {from: pay-eu-registration-fee, relation: done_at, to: police-eu-registration-page}
  - {from: pay-eu-registration-fee, relation: done_at, to: police-immigration-fees-page}
  - {from: eu-citizen-registration-certificate, relation: has_step, to: request-eu-registration}
  - {from: request-eu-registration, relation: requires, to: ex18}
  - {from: request-eu-registration, relation: requires, to: passport-or-national-id}
  - {from: request-eu-registration, relation: requires, to: fee-receipt}
  - {from: request-eu-registration, relation: via, to: in-person}
  - {from: request-eu-registration, relation: done_at, to: police-eu-registration-page}
  - {from: request-eu-registration, relation: done_at, to: pag-eu-registration-page}
  - {from: eu-citizen-registration-certificate, relation: has_step, to: prove-employment}
  - {from: prove-employment, relation: requires, to: employment-proof}
  - {from: prove-employment, relation: applies_if, to: is-employee}
  - {from: prove-employment, relation: via, to: in-person}
  - {from: prove-employment, relation: done_at, to: pag-eu-registration-page}
  - {from: eu-citizen-registration-certificate, relation: has_step, to: prove-self-employment}
  - {from: prove-self-employment, relation: requires, to: self-employment-proof}
  - {from: prove-self-employment, relation: applies_if, to: is-self-employed}
  - {from: prove-self-employment, relation: via, to: in-person}
  - {from: prove-self-employment, relation: done_at, to: pag-eu-registration-page}
  - {from: eu-citizen-registration-certificate, relation: has_step, to: prove-own-means}
  - {from: prove-own-means, relation: requires, to: health-insurance}
  - {from: prove-own-means, relation: requires, to: sufficient-resources-proof}
  - {from: prove-own-means, relation: applies_if, to: not-working-in-spain}
  - {from: prove-own-means, relation: via, to: in-person}
  - {from: prove-own-means, relation: done_at, to: pag-eu-registration-page}
  - {from: eu-citizen-registration-certificate, relation: has_step, to: prove-studies}
  - {from: prove-studies, relation: requires, to: enrolment-proof}
  - {from: prove-studies, relation: requires, to: health-insurance}
  - {from: prove-studies, relation: requires, to: sufficient-resources-proof}
  - {from: prove-studies, relation: applies_if, to: is-student}
  - {from: prove-studies, relation: via, to: in-person}
  - {from: prove-studies, relation: done_at, to: pag-eu-registration-page}
  - {from: book-eu-registration-appointment, relation: precedes, to: request-eu-registration}
  - {from: pay-eu-registration-fee, relation: precedes, to: request-eu-registration}
  - {from: eu-citizen-registration-certificate, relation: requires, to: municipal-register-registration}
```

### Residence card for a family member of an EU citizen (*Tarjeta de residencia de familiar de ciudadano de la Unión*)

A relative who is not an EU, EEA or Swiss national and who accompanies or joins such a citizen in Spain for more than three months applies in person within three months of entry. A receipt proves lawful stay until the card is issued, within three months. The card is valid for up to five years.

- **Competent agency:** Government Delegate or Subdelegate in the province (decides); filed at the immigration office or a police station
- **Regulating norm:** [Real Decreto 240/2007, de 16 de febrero (entrada, libre circulación y residencia en España de ciudadanos de la Unión Europea y del Espacio Económico Europeo), art. 2](https://www.boe.es/buscar/act.php?id=BOE-A-2007-4184)
- **Regulating norm:** [Real Decreto 240/2007, de 16 de febrero (entrada, libre circulación y residencia en España de ciudadanos de la Unión Europea y del Espacio Económico Europeo), art. 8](https://www.boe.es/buscar/act.php?id=BOE-A-2007-4184)
- **Official page:** [Tarjeta de residencia de familiar de ciudadano de la Unión Europea](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_tarjetaresidencia_defamiliardeciudadano.php)
- **Official page:** [Inscribir a familiares no ciudadanos de la UE](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/residencia/obtencion-residencia/inscribir-familiares-no-ue)
- **Official page:** [Tasas de extranjería](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tasas.php)

| Node | Type | What it is |
|---|---|---|
| `eu-family-member-residence-card` | `Procedure` | Residence card for a family member of an EU citizen |
| `moving-to-spain` | `LifeEvent` | Coming to live in Spain |
| `government-delegation` | `Agency` | Delegación or Subdelegación del Gobierno |
| `rd-240-2007-art-2` | `Article` | Which family members are covered |
| `rd-240-2007` | `Norm` | [Real Decreto 240/2007, de 16 de febrero (entrada, libre circulación y residencia en España de ciudadanos de la Unión Europea y del Espacio Económico Europeo)](https://www.boe.es/buscar/act.php?id=BOE-A-2007-4184) |
| `rd-240-2007-art-8` | `Article` | Residence card of a family member: deadline, documents and validity |
| `police-family-card-page` | `OfficialPage` | [Tarjeta de residencia de familiar de ciudadano de la Unión Europea](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_tarjetaresidencia_defamiliardeciudadano.php) |
| `pag-family-card-page` | `OfficialPage` | [Inscribir a familiares no ciudadanos de la UE](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/residencia/obtencion-residencia/inscribir-familiares-no-ue) |
| `police-immigration-fees-page` | `OfficialPage` | [Tasas de extranjería](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tasas.php) |
| `pay-family-card-fee` | `Step` | Complete form 790 code 012 and pay the fee |
| `apply-for-family-card` | `Step` | Apply for the card in person |
| `prove-dependency` | `Step` | Show that the relative is dependent |
| `prove-stable-partnership` | `Step` | Show a lasting unregistered partnership |
| `modelo-790-012` | `FormOrFee` | Modelo 790 code 012, police fee payment (12 euros for this card) |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `ex19` | `FormOrFee` | Form EX19, application for the family member's card |
| `passport` | `Document` | Full, valid passport |
| `family-tie-proof` | `Document` | Proof of the family tie, translated and apostilled or legalised |
| `sponsor-identification` | `Document` | The EU citizen's registration certificate (the official pages also list a Spanish DNI) |
| `three-photos` | `Document` | Three recent colour photographs |
| `fee-receipt` | `Document` | Proof of payment of the fee |
| `dependency-proof` | `Document` | Proof that the applicant is dependent on the citizen |
| `dependency-required` | `Requirement` | The relationship requires dependency, such as a parent or a child over 21 |
| `stable-partnership-proof` | `Document` | Proof of a lasting relationship and time living together, or a birth certificate of a common child |
| `unregistered-partner` | `Requirement` | The applicant is the citizen's unregistered partner |
| `eu-citizen-registration-certificate` | `Procedure` | EU citizen registration certificate |
| `municipal-register-registration` | `Procedure` | Registration in the register of the municipality of residence; the entry analysed covers the city of Madrid only |

Edges:

- `moving-to-spain` `involves` → `eu-family-member-residence-card`
- `eu-family-member-residence-card` `competence_of` → `government-delegation`
- `eu-family-member-residence-card` `regulated_by` → `rd-240-2007-art-2`, `rd-240-2007-art-8`
- `rd-240-2007-art-2` `part_of` → `rd-240-2007`
- `rd-240-2007-art-8` `part_of` → `rd-240-2007`
- `eu-family-member-residence-card` `has_step` → `pay-family-card-fee`, `apply-for-family-card`, `prove-dependency`, `prove-stable-partnership`
- `pay-family-card-fee` `requires` → `modelo-790-012`
- `pay-family-card-fee` `via` → `online`, `in-person`
- `pay-family-card-fee` `done_at` → `police-family-card-page`, `police-immigration-fees-page`
- `apply-for-family-card` `requires` → `ex19`, `passport`, `family-tie-proof`, `sponsor-identification`, `three-photos`, `fee-receipt`
- `apply-for-family-card` `via` → `in-person`
- `apply-for-family-card` `done_at` → `police-family-card-page`, `pag-family-card-page`
- `prove-dependency` `requires` → `dependency-proof`
- `prove-dependency` `applies_if` → `dependency-required`
- `prove-dependency` `via` → `in-person`
- `prove-dependency` `done_at` → `pag-family-card-page`, `police-family-card-page`
- `prove-stable-partnership` `requires` → `stable-partnership-proof`
- `prove-stable-partnership` `applies_if` → `unregistered-partner`
- `prove-stable-partnership` `via` → `in-person`
- `prove-stable-partnership` `done_at` → `pag-family-card-page`
- `pay-family-card-fee` `precedes` → `apply-for-family-card`
- `eu-family-member-residence-card` `requires` → `eu-citizen-registration-certificate`, `municipal-register-registration`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | Only relatives who are not EU, EEA or Swiss nationals apply: a condition on the whole procedure, and Procedure to Requirement is not an allowed pair.<br>The registration certificate is obtained by the EU citizen, not by the applicant: who completes a prerequisite procedure cannot be expressed.<br>The three-month deadline to apply from entry cannot be expressed.<br>The three-month limit to issue the card, and refusal by silence, cannot be expressed.<br>The receipt handed over at filing proves lawful stay: the result of a step and its effects cannot be expressed.<br>The five-year validity, or shorter if the citizen stays less, cannot be expressed.<br>The identification of the citizen is one of two documents, and an expired passport is replaced by a copy and the renewal request: alternative documents cannot be expressed.<br>Keeping the right after the citizen's death, departure or a divorce depends on further conditions: events that change an existing right cannot be expressed.<br>A permanent card, valid ten years, can follow five years of residence: an optional later procedure that depends on elapsed time cannot be expressed.<br>The 12 euro amount cannot be expressed as data. |

```yaml
procedure: eu-family-member-residence-card
domain: immigration
coverage: "partial"
missing:
  - "Only relatives who are not EU, EEA or Swiss nationals apply: a condition on the whole procedure, and Procedure to Requirement is not an allowed pair."
  - "The registration certificate is obtained by the EU citizen, not by the applicant: who completes a prerequisite procedure cannot be expressed."
  - "The three-month deadline to apply from entry cannot be expressed."
  - "The three-month limit to issue the card, and refusal by silence, cannot be expressed."
  - "The receipt handed over at filing proves lawful stay: the result of a step and its effects cannot be expressed."
  - "The five-year validity, or shorter if the citizen stays less, cannot be expressed."
  - "The identification of the citizen is one of two documents, and an expired passport is replaced by a copy and the renewal request: alternative documents cannot be expressed."
  - "Keeping the right after the citizen's death, departure or a divorce depends on further conditions: events that change an existing right cannot be expressed."
  - "A permanent card, valid ten years, can follow five years of residence: an optional later procedure that depends on elapsed time cannot be expressed."
  - "The 12 euro amount cannot be expressed as data."
nodes:
  - {id: eu-family-member-residence-card, type: Procedure}
  - {id: moving-to-spain, type: LifeEvent}
  - {id: government-delegation, type: Agency}
  - {id: rd-240-2007-art-2, type: Article}
  - {id: rd-240-2007, type: Norm}
  - {id: rd-240-2007-art-8, type: Article}
  - {id: police-family-card-page, type: OfficialPage}
  - {id: pag-family-card-page, type: OfficialPage}
  - {id: police-immigration-fees-page, type: OfficialPage}
  - {id: pay-family-card-fee, type: Step}
  - {id: apply-for-family-card, type: Step}
  - {id: prove-dependency, type: Step}
  - {id: prove-stable-partnership, type: Step}
  - {id: modelo-790-012, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: ex19, type: FormOrFee}
  - {id: passport, type: Document}
  - {id: family-tie-proof, type: Document}
  - {id: sponsor-identification, type: Document}
  - {id: three-photos, type: Document}
  - {id: fee-receipt, type: Document}
  - {id: dependency-proof, type: Document}
  - {id: dependency-required, type: Requirement}
  - {id: stable-partnership-proof, type: Document}
  - {id: unregistered-partner, type: Requirement}
  - {id: eu-citizen-registration-certificate, type: Procedure}
  - {id: municipal-register-registration, type: Procedure}
edges:
  - {from: moving-to-spain, relation: involves, to: eu-family-member-residence-card}
  - {from: eu-family-member-residence-card, relation: competence_of, to: government-delegation}
  - {from: eu-family-member-residence-card, relation: regulated_by, to: rd-240-2007-art-2}
  - {from: rd-240-2007-art-2, relation: part_of, to: rd-240-2007}
  - {from: eu-family-member-residence-card, relation: regulated_by, to: rd-240-2007-art-8}
  - {from: rd-240-2007-art-8, relation: part_of, to: rd-240-2007}
  - {from: eu-family-member-residence-card, relation: has_step, to: pay-family-card-fee}
  - {from: pay-family-card-fee, relation: requires, to: modelo-790-012}
  - {from: pay-family-card-fee, relation: via, to: online}
  - {from: pay-family-card-fee, relation: via, to: in-person}
  - {from: pay-family-card-fee, relation: done_at, to: police-family-card-page}
  - {from: pay-family-card-fee, relation: done_at, to: police-immigration-fees-page}
  - {from: eu-family-member-residence-card, relation: has_step, to: apply-for-family-card}
  - {from: apply-for-family-card, relation: requires, to: ex19}
  - {from: apply-for-family-card, relation: requires, to: passport}
  - {from: apply-for-family-card, relation: requires, to: family-tie-proof}
  - {from: apply-for-family-card, relation: requires, to: sponsor-identification}
  - {from: apply-for-family-card, relation: requires, to: three-photos}
  - {from: apply-for-family-card, relation: requires, to: fee-receipt}
  - {from: apply-for-family-card, relation: via, to: in-person}
  - {from: apply-for-family-card, relation: done_at, to: police-family-card-page}
  - {from: apply-for-family-card, relation: done_at, to: pag-family-card-page}
  - {from: eu-family-member-residence-card, relation: has_step, to: prove-dependency}
  - {from: prove-dependency, relation: requires, to: dependency-proof}
  - {from: prove-dependency, relation: applies_if, to: dependency-required}
  - {from: prove-dependency, relation: via, to: in-person}
  - {from: prove-dependency, relation: done_at, to: pag-family-card-page}
  - {from: prove-dependency, relation: done_at, to: police-family-card-page}
  - {from: eu-family-member-residence-card, relation: has_step, to: prove-stable-partnership}
  - {from: prove-stable-partnership, relation: requires, to: stable-partnership-proof}
  - {from: prove-stable-partnership, relation: applies_if, to: unregistered-partner}
  - {from: prove-stable-partnership, relation: via, to: in-person}
  - {from: prove-stable-partnership, relation: done_at, to: pag-family-card-page}
  - {from: pay-family-card-fee, relation: precedes, to: apply-for-family-card}
  - {from: eu-family-member-residence-card, relation: requires, to: eu-citizen-registration-certificate}
  - {from: eu-family-member-residence-card, relation: requires, to: municipal-register-registration}
```

### Spanish nationality by residence (*Nacionalidad española por residencia*)

A foreigner with legal, continuous residence immediately before applying (ten years in general, less in listed cases) who shows good civic conduct and integration applies to the Ministry of Justice, online or on paper, after paying the fee. The ministry has one year to decide and silence means refusal. After a grant, the person has 180 days to take the oath before the Civil Registry and ask for registration.

- **Competent agency:** Ministerio de Justicia
- **Regulating norm:** [Código Civil (Real Decreto de 24 de julio de 1889), art. 21](https://www.boe.es/buscar/act.php?id=BOE-A-1889-4763)
- **Regulating norm:** [Código Civil (Real Decreto de 24 de julio de 1889), art. 22](https://www.boe.es/buscar/act.php?id=BOE-A-1889-4763)
- **Regulating norm:** [Código Civil (Real Decreto de 24 de julio de 1889), art. 23](https://www.boe.es/buscar/act.php?id=BOE-A-1889-4763)
- **Regulating norm:** [Real Decreto 1004/2015, de 6 de noviembre (procedimiento para la adquisición de la nacionalidad española por residencia), art. 4](https://www.boe.es/buscar/act.php?id=BOE-A-2015-12047)
- **Regulating norm:** [Real Decreto 1004/2015, de 6 de noviembre (procedimiento para la adquisición de la nacionalidad española por residencia), art. 5](https://www.boe.es/buscar/act.php?id=BOE-A-2015-12047)
- **Regulating norm:** [Real Decreto 1004/2015, de 6 de noviembre (procedimiento para la adquisición de la nacionalidad española por residencia), art. 6](https://www.boe.es/buscar/act.php?id=BOE-A-2015-12047)
- **Regulating norm:** [Real Decreto 1004/2015, de 6 de noviembre (procedimiento para la adquisición de la nacionalidad española por residencia), art. 11](https://www.boe.es/buscar/act.php?id=BOE-A-2015-12047)
- **Regulating norm:** [Real Decreto 1004/2015, de 6 de noviembre (procedimiento para la adquisición de la nacionalidad española por residencia), art. 12](https://www.boe.es/buscar/act.php?id=BOE-A-2015-12047)
- **Official page:** [Solicitud de nacionalidad española por residencia](https://www.mjusticia.gob.es/es/ciudadania/tramites/solicitud-nacionalidad-espanola-residencia)
- **Official page:** [Solicitud de nacionalidad española por residencia presencial](https://www.mjusticia.gob.es/es/ciudadania/tramites/solicitud-nacionalidad-residencia-presencial)
- **Official page:** [Descarga del formulario 790 026](https://www.mjusticia.gob.es/es/ciudadania/tramites/descarga-formulario-790-nacionalidad-espanola-residencia)
- **Official page:** [Nacionalidad española por residencia (sede electrónica)](https://sede.mjusticia.gob.es/es/tramites/nacionalidad-espanola)
- **Official page:** [Obtención de la nacionalidad](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/residencia/obtencion-nacionalidad)

| Node | Type | What it is |
|---|---|---|
| `nationality-by-residence` | `Procedure` | Spanish nationality by residence |
| `ministry-of-justice` | `Agency` | Ministerio de Justicia |
| `codigo-civil-art-21` | `Article` | Grant of nationality by residence and who may apply |
| `codigo-civil` | `Norm` | [Código Civil (Real Decreto de 24 de julio de 1889)](https://www.boe.es/buscar/act.php?id=BOE-A-1889-4763) |
| `codigo-civil-art-22` | `Article` | Required periods of residence, conduct and integration |
| `codigo-civil-art-23` | `Article` | Oath, renunciation and registration |
| `rd-1004-2015-art-4` | `Article` | How the procedure starts |
| `rd-1004-2015` | `Norm` | [Real Decreto 1004/2015, de 6 de noviembre (procedimiento para la adquisición de la nacionalidad española por residencia)](https://www.boe.es/buscar/act.php?id=BOE-A-2015-12047) |
| `rd-1004-2015-art-5` | `Article` | Requirements and documents |
| `rd-1004-2015-art-6` | `Article` | Integration tests |
| `rd-1004-2015-art-11` | `Article` | Proposal, decision and time limit |
| `rd-1004-2015-art-12` | `Article` | Conditions for the grant to take effect |
| `mjusticia-nationality-online-page` | `OfficialPage` | [Solicitud de nacionalidad española por residencia](https://www.mjusticia.gob.es/es/ciudadania/tramites/solicitud-nacionalidad-espanola-residencia) |
| `mjusticia-nationality-paper-page` | `OfficialPage` | [Solicitud de nacionalidad española por residencia presencial](https://www.mjusticia.gob.es/es/ciudadania/tramites/solicitud-nacionalidad-residencia-presencial) |
| `mjusticia-nationality-fee-page` | `OfficialPage` | [Descarga del formulario 790 026](https://www.mjusticia.gob.es/es/ciudadania/tramites/descarga-formulario-790-nacionalidad-espanola-residencia) |
| `sede-nationality-page` | `OfficialPage` | [Nacionalidad española por residencia (sede electrónica)](https://sede.mjusticia.gob.es/es/tramites/nacionalidad-espanola) |
| `pag-nationality-page` | `OfficialPage` | [Obtención de la nacionalidad](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/residencia/obtencion-nacionalidad) |
| `pay-nationality-fee` | `Step` | Download form 790 code 026 and pay the fee at a collaborating bank |
| `pass-ccse-test` | `Step` | Pass the constitutional and sociocultural knowledge test (CCSE) of the Instituto Cervantes |
| `pass-dele-test` | `Step` | Pass the Spanish language diploma (DELE A2 or higher) |
| `request-test-waiver` | `Step` | Ask to be excused from the Instituto Cervantes tests |
| `obtain-minor-authorisation` | `Step` | Obtain the Civil Registry authorisation for the legal representative |
| `submit-nationality-application` | `Step` | Submit the application with its documents |
| `provide-minor-documents` | `Step` | Add the documents required for a minor |
| `add-nationality-documents` | `Step` | Add further documents to an open file |
| `collect-official-reports` | `Step` | The administration gathers the official reports, including the Interior Ministry's |
| `check-nationality-file` | `Step` | Check the stage of the file |
| `take-oath` | `Step` | Swear or promise loyalty to the King and obedience to the Constitution and laws before the Civil Registry |
| `renounce-former-nationality` | `Step` | Declare renunciation of the former nationality |
| `register-nationality` | `Step` | Register the acquisition in the Civil Registry |
| `modelo-790-026` | `FormOrFee` | Modelo 790 code 026, nationality application fee (104.05 euros) |
| `online` | `Channel` | Online |
| `in-person` | `Channel` | In person |
| `dele-not-exempt` | `Requirement` | The applicant is not exempt from the language test, for example as a national of a listed Spanish-speaking country |
| `test-waiver-form` | `FormOrFee` | Application to be excused from the Instituto Cervantes tests |
| `literacy-or-learning-difficulty` | `Requirement` | The applicant cannot read or write or has learning difficulties |
| `representative-authorisation` | `Document` | Civil Registry authorisation for a legal representative |
| `applicant-under-14` | `Requirement` | The applicant is under 14 |
| `nationality-application-form` | `FormOrFee` | Standard application form for nationality by residence |
| `residence-document` | `Document` | Foreigner identity card, EU family member's card or EU registration certificate |
| `passport` | `Document` | Full, valid passport of the country of origin |
| `birth-certificate` | `Document` | Birth certificate, legalised and translated |
| `criminal-record-certificate` | `Document` | Criminal record certificate from the country of origin, legalised and translated |
| `test-certificates` | `Document` | Instituto Cervantes CCSE and DELE diplomas |
| `fee-receipt` | `Document` | Proof of payment of the fee, validated by the bank |
| `by-post` | `Channel` | By post |
| `integration-centre-certificate` | `Document` | Certificate from a school, residence or care centre showing integration |
| `representative-identification` | `Document` | Identity document of the legal representative |
| `applicant-is-minor` | `Requirement` | The applicant is under 18 and not emancipated |
| `further-documents-to-add` | `Requirement` | There are further documents to add |
| `applicant-over-14` | `Requirement` | The applicant is over 14 and able to make the declaration |
| `renunciation-required` | `Requirement` | The applicant is not a national of an Ibero-American country, Andorra, the Philippines, Equatorial Guinea or Portugal, nor a Sephardi |

Edges:

- `nationality-by-residence` `competence_of` → `ministry-of-justice`
- `nationality-by-residence` `regulated_by` → `codigo-civil-art-21`, `codigo-civil-art-22`, `codigo-civil-art-23`, `rd-1004-2015-art-4`, `rd-1004-2015-art-5`, `rd-1004-2015-art-6`, `rd-1004-2015-art-11`, `rd-1004-2015-art-12`
- `codigo-civil-art-21` `part_of` → `codigo-civil`
- `codigo-civil-art-22` `part_of` → `codigo-civil`
- `codigo-civil-art-23` `part_of` → `codigo-civil`
- `rd-1004-2015-art-4` `part_of` → `rd-1004-2015`
- `rd-1004-2015-art-5` `part_of` → `rd-1004-2015`
- `rd-1004-2015-art-6` `part_of` → `rd-1004-2015`
- `rd-1004-2015-art-11` `part_of` → `rd-1004-2015`
- `rd-1004-2015-art-12` `part_of` → `rd-1004-2015`
- `nationality-by-residence` `has_step` → `pay-nationality-fee`, `pass-ccse-test`, `pass-dele-test`, `request-test-waiver`, `obtain-minor-authorisation`, `submit-nationality-application`, `provide-minor-documents`, `add-nationality-documents`, `collect-official-reports`, `check-nationality-file`, `take-oath`, `renounce-former-nationality`, `register-nationality`
- `pay-nationality-fee` `requires` → `modelo-790-026`
- `pay-nationality-fee` `via` → `online`, `in-person`
- `pay-nationality-fee` `done_at` → `mjusticia-nationality-fee-page`, `sede-nationality-page`
- `pass-ccse-test` `done_at` → `mjusticia-nationality-online-page`, `pag-nationality-page`
- `pass-dele-test` `applies_if` → `dele-not-exempt`
- `pass-dele-test` `done_at` → `mjusticia-nationality-online-page`, `pag-nationality-page`
- `request-test-waiver` `requires` → `test-waiver-form`
- `request-test-waiver` `applies_if` → `literacy-or-learning-difficulty`
- `request-test-waiver` `via` → `online`
- `request-test-waiver` `done_at` → `sede-nationality-page`
- `obtain-minor-authorisation` `requires` → `representative-authorisation`
- `obtain-minor-authorisation` `applies_if` → `applicant-under-14`
- `obtain-minor-authorisation` `done_at` → `mjusticia-nationality-online-page`
- `submit-nationality-application` `requires` → `nationality-application-form`, `residence-document`, `passport`, `birth-certificate`, `criminal-record-certificate`, `test-certificates`, `fee-receipt`
- `submit-nationality-application` `via` → `online`, `in-person`, `by-post`
- `submit-nationality-application` `done_at` → `mjusticia-nationality-online-page`, `mjusticia-nationality-paper-page`, `sede-nationality-page`
- `provide-minor-documents` `requires` → `integration-centre-certificate`, `representative-identification`
- `provide-minor-documents` `applies_if` → `applicant-is-minor`
- `provide-minor-documents` `done_at` → `mjusticia-nationality-online-page`
- `add-nationality-documents` `applies_if` → `further-documents-to-add`
- `add-nationality-documents` `via` → `online`
- `add-nationality-documents` `done_at` → `sede-nationality-page`
- `collect-official-reports` `done_at` → `pag-nationality-page`
- `check-nationality-file` `via` → `online`
- `check-nationality-file` `done_at` → `sede-nationality-page`
- `take-oath` `applies_if` → `applicant-over-14`
- `take-oath` `via` → `in-person`
- `take-oath` `done_at` → `pag-nationality-page`
- `renounce-former-nationality` `applies_if` → `renunciation-required`
- `renounce-former-nationality` `via` → `in-person`
- `renounce-former-nationality` `done_at` → `pag-nationality-page`
- `register-nationality` `done_at` → `pag-nationality-page`
- `pay-nationality-fee` `precedes` → `submit-nationality-application`
- `pass-ccse-test` `precedes` → `submit-nationality-application`
- `pass-dele-test` `precedes` → `submit-nationality-application`
- `obtain-minor-authorisation` `precedes` → `submit-nationality-application`
- `submit-nationality-application` `precedes` → `add-nationality-documents`, `collect-official-reports`
- `collect-official-reports` `precedes` → `take-oath`
- `take-oath` `precedes` → `register-nationality`
- `renounce-former-nationality` `precedes` → `register-nationality`

| Covered by vocabulary 1.0 | What is missing |
|---|---|
| partial | The required residence (ten, five, two or one years, legal, continuous and immediately before applying) is a condition on the whole procedure: Procedure to Requirement is not an allowed pair.<br>Good civic conduct and integration are conditions on the whole procedure: Procedure to Requirement is not an allowed pair.<br>The one-year time limit to decide, and refusal by silence, cannot be expressed.<br>The 180-day deadline after notification of the grant, and the lapse of the grant, cannot be expressed.<br>An online application not signed within two months of creation is deleted: an expiry cannot be expressed.<br>The residence document, and the test certificates that can be replaced by consent to consult them, are alternatives: alternative documents cannot be expressed.<br>Refugees and stateless persons are excused from some documents, the criminal record certificate is asked of adults, and EU nationals can replace the foreign criminal record certificate: a Document cannot carry its own condition or alternatives.<br>A voluntary representative needs a power of attorney: a Document cannot carry its own condition.<br>The fee can only be paid in Spain by a person with a NIE or DNI: a restriction on a FormOrFee cannot be expressed.<br>The 104.05 euro amount cannot be expressed as data.<br>The administration gathers some reports and the applicant takes other steps: who carries out a step cannot be expressed.<br>The Instituto Cervantes runs the tests: a body responsible for one Step cannot be expressed. |

```yaml
procedure: nationality-by-residence
domain: immigration
coverage: "partial"
missing:
  - "The required residence (ten, five, two or one years, legal, continuous and immediately before applying) is a condition on the whole procedure: Procedure to Requirement is not an allowed pair."
  - "Good civic conduct and integration are conditions on the whole procedure: Procedure to Requirement is not an allowed pair."
  - "The one-year time limit to decide, and refusal by silence, cannot be expressed."
  - "The 180-day deadline after notification of the grant, and the lapse of the grant, cannot be expressed."
  - "An online application not signed within two months of creation is deleted: an expiry cannot be expressed."
  - "The residence document, and the test certificates that can be replaced by consent to consult them, are alternatives: alternative documents cannot be expressed."
  - "Refugees and stateless persons are excused from some documents, the criminal record certificate is asked of adults, and EU nationals can replace the foreign criminal record certificate: a Document cannot carry its own condition or alternatives."
  - "A voluntary representative needs a power of attorney: a Document cannot carry its own condition."
  - "The fee can only be paid in Spain by a person with a NIE or DNI: a restriction on a FormOrFee cannot be expressed."
  - "The 104.05 euro amount cannot be expressed as data."
  - "The administration gathers some reports and the applicant takes other steps: who carries out a step cannot be expressed."
  - "The Instituto Cervantes runs the tests: a body responsible for one Step cannot be expressed."
nodes:
  - {id: nationality-by-residence, type: Procedure}
  - {id: ministry-of-justice, type: Agency}
  - {id: codigo-civil-art-21, type: Article}
  - {id: codigo-civil, type: Norm}
  - {id: codigo-civil-art-22, type: Article}
  - {id: codigo-civil-art-23, type: Article}
  - {id: rd-1004-2015-art-4, type: Article}
  - {id: rd-1004-2015, type: Norm}
  - {id: rd-1004-2015-art-5, type: Article}
  - {id: rd-1004-2015-art-6, type: Article}
  - {id: rd-1004-2015-art-11, type: Article}
  - {id: rd-1004-2015-art-12, type: Article}
  - {id: mjusticia-nationality-online-page, type: OfficialPage}
  - {id: mjusticia-nationality-paper-page, type: OfficialPage}
  - {id: mjusticia-nationality-fee-page, type: OfficialPage}
  - {id: sede-nationality-page, type: OfficialPage}
  - {id: pag-nationality-page, type: OfficialPage}
  - {id: pay-nationality-fee, type: Step}
  - {id: pass-ccse-test, type: Step}
  - {id: pass-dele-test, type: Step}
  - {id: request-test-waiver, type: Step}
  - {id: obtain-minor-authorisation, type: Step}
  - {id: submit-nationality-application, type: Step}
  - {id: provide-minor-documents, type: Step}
  - {id: add-nationality-documents, type: Step}
  - {id: collect-official-reports, type: Step}
  - {id: check-nationality-file, type: Step}
  - {id: take-oath, type: Step}
  - {id: renounce-former-nationality, type: Step}
  - {id: register-nationality, type: Step}
  - {id: modelo-790-026, type: FormOrFee}
  - {id: online, type: Channel}
  - {id: in-person, type: Channel}
  - {id: dele-not-exempt, type: Requirement}
  - {id: test-waiver-form, type: FormOrFee}
  - {id: literacy-or-learning-difficulty, type: Requirement}
  - {id: representative-authorisation, type: Document}
  - {id: applicant-under-14, type: Requirement}
  - {id: nationality-application-form, type: FormOrFee}
  - {id: residence-document, type: Document}
  - {id: passport, type: Document}
  - {id: birth-certificate, type: Document}
  - {id: criminal-record-certificate, type: Document}
  - {id: test-certificates, type: Document}
  - {id: fee-receipt, type: Document}
  - {id: by-post, type: Channel}
  - {id: integration-centre-certificate, type: Document}
  - {id: representative-identification, type: Document}
  - {id: applicant-is-minor, type: Requirement}
  - {id: further-documents-to-add, type: Requirement}
  - {id: applicant-over-14, type: Requirement}
  - {id: renunciation-required, type: Requirement}
edges:
  - {from: nationality-by-residence, relation: competence_of, to: ministry-of-justice}
  - {from: nationality-by-residence, relation: regulated_by, to: codigo-civil-art-21}
  - {from: codigo-civil-art-21, relation: part_of, to: codigo-civil}
  - {from: nationality-by-residence, relation: regulated_by, to: codigo-civil-art-22}
  - {from: codigo-civil-art-22, relation: part_of, to: codigo-civil}
  - {from: nationality-by-residence, relation: regulated_by, to: codigo-civil-art-23}
  - {from: codigo-civil-art-23, relation: part_of, to: codigo-civil}
  - {from: nationality-by-residence, relation: regulated_by, to: rd-1004-2015-art-4}
  - {from: rd-1004-2015-art-4, relation: part_of, to: rd-1004-2015}
  - {from: nationality-by-residence, relation: regulated_by, to: rd-1004-2015-art-5}
  - {from: rd-1004-2015-art-5, relation: part_of, to: rd-1004-2015}
  - {from: nationality-by-residence, relation: regulated_by, to: rd-1004-2015-art-6}
  - {from: rd-1004-2015-art-6, relation: part_of, to: rd-1004-2015}
  - {from: nationality-by-residence, relation: regulated_by, to: rd-1004-2015-art-11}
  - {from: rd-1004-2015-art-11, relation: part_of, to: rd-1004-2015}
  - {from: nationality-by-residence, relation: regulated_by, to: rd-1004-2015-art-12}
  - {from: rd-1004-2015-art-12, relation: part_of, to: rd-1004-2015}
  - {from: nationality-by-residence, relation: has_step, to: pay-nationality-fee}
  - {from: pay-nationality-fee, relation: requires, to: modelo-790-026}
  - {from: pay-nationality-fee, relation: via, to: online}
  - {from: pay-nationality-fee, relation: via, to: in-person}
  - {from: pay-nationality-fee, relation: done_at, to: mjusticia-nationality-fee-page}
  - {from: pay-nationality-fee, relation: done_at, to: sede-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: pass-ccse-test}
  - {from: pass-ccse-test, relation: done_at, to: mjusticia-nationality-online-page}
  - {from: pass-ccse-test, relation: done_at, to: pag-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: pass-dele-test}
  - {from: pass-dele-test, relation: applies_if, to: dele-not-exempt}
  - {from: pass-dele-test, relation: done_at, to: mjusticia-nationality-online-page}
  - {from: pass-dele-test, relation: done_at, to: pag-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: request-test-waiver}
  - {from: request-test-waiver, relation: requires, to: test-waiver-form}
  - {from: request-test-waiver, relation: applies_if, to: literacy-or-learning-difficulty}
  - {from: request-test-waiver, relation: via, to: online}
  - {from: request-test-waiver, relation: done_at, to: sede-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: obtain-minor-authorisation}
  - {from: obtain-minor-authorisation, relation: requires, to: representative-authorisation}
  - {from: obtain-minor-authorisation, relation: applies_if, to: applicant-under-14}
  - {from: obtain-minor-authorisation, relation: done_at, to: mjusticia-nationality-online-page}
  - {from: nationality-by-residence, relation: has_step, to: submit-nationality-application}
  - {from: submit-nationality-application, relation: requires, to: nationality-application-form}
  - {from: submit-nationality-application, relation: requires, to: residence-document}
  - {from: submit-nationality-application, relation: requires, to: passport}
  - {from: submit-nationality-application, relation: requires, to: birth-certificate}
  - {from: submit-nationality-application, relation: requires, to: criminal-record-certificate}
  - {from: submit-nationality-application, relation: requires, to: test-certificates}
  - {from: submit-nationality-application, relation: requires, to: fee-receipt}
  - {from: submit-nationality-application, relation: via, to: online}
  - {from: submit-nationality-application, relation: via, to: in-person}
  - {from: submit-nationality-application, relation: via, to: by-post}
  - {from: submit-nationality-application, relation: done_at, to: mjusticia-nationality-online-page}
  - {from: submit-nationality-application, relation: done_at, to: mjusticia-nationality-paper-page}
  - {from: submit-nationality-application, relation: done_at, to: sede-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: provide-minor-documents}
  - {from: provide-minor-documents, relation: requires, to: integration-centre-certificate}
  - {from: provide-minor-documents, relation: requires, to: representative-identification}
  - {from: provide-minor-documents, relation: applies_if, to: applicant-is-minor}
  - {from: provide-minor-documents, relation: done_at, to: mjusticia-nationality-online-page}
  - {from: nationality-by-residence, relation: has_step, to: add-nationality-documents}
  - {from: add-nationality-documents, relation: applies_if, to: further-documents-to-add}
  - {from: add-nationality-documents, relation: via, to: online}
  - {from: add-nationality-documents, relation: done_at, to: sede-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: collect-official-reports}
  - {from: collect-official-reports, relation: done_at, to: pag-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: check-nationality-file}
  - {from: check-nationality-file, relation: via, to: online}
  - {from: check-nationality-file, relation: done_at, to: sede-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: take-oath}
  - {from: take-oath, relation: applies_if, to: applicant-over-14}
  - {from: take-oath, relation: via, to: in-person}
  - {from: take-oath, relation: done_at, to: pag-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: renounce-former-nationality}
  - {from: renounce-former-nationality, relation: applies_if, to: renunciation-required}
  - {from: renounce-former-nationality, relation: via, to: in-person}
  - {from: renounce-former-nationality, relation: done_at, to: pag-nationality-page}
  - {from: nationality-by-residence, relation: has_step, to: register-nationality}
  - {from: register-nationality, relation: done_at, to: pag-nationality-page}
  - {from: pay-nationality-fee, relation: precedes, to: submit-nationality-application}
  - {from: pass-ccse-test, relation: precedes, to: submit-nationality-application}
  - {from: pass-dele-test, relation: precedes, to: submit-nationality-application}
  - {from: obtain-minor-authorisation, relation: precedes, to: submit-nationality-application}
  - {from: submit-nationality-application, relation: precedes, to: add-nationality-documents}
  - {from: submit-nationality-application, relation: precedes, to: collect-official-reports}
  - {from: collect-official-reports, relation: precedes, to: take-oath}
  - {from: take-oath, relation: precedes, to: register-nationality}
  - {from: renounce-former-nationality, relation: precedes, to: register-nationality}
```

## Summary

One row per `yaml` block. The gap names are those of the Gaps table.

| Procedure | Domain | Coverage | Gap |
|---|---|---|---|
| `self-employed-registration` | self-employment | partial | Deadlines and waiting periods; Conditions on a whole procedure; Conditions on a document, form or channel; Conditions on a relation between nodes; Data a form asks for; Amounts, rates and calculated durations; Effects, sanctions and decisions |
| `self-employed-deregistration` | self-employment | partial | Deadlines and waiting periods; Conditions on a whole procedure; Data a form asks for; Effects, sanctions and decisions |
| `vat-quarterly-return` | self-employment | partial | Deadlines and waiting periods; Validity periods and recurrence; Alternatives; Conditions on a whole procedure; Amounts, rates and calculated durations |
| `income-tax-instalment` | self-employment | partial | Deadlines and waiting periods; Validity periods and recurrence; Conditions on a whole procedure; Rule changes and conflicting sources; Amounts, rates and calculated durations |
| `self-employed-cessation-benefit` | self-employment | partial | Deadlines and waiting periods; Alternatives; Conditions on a whole procedure; Conditions on a relation between nodes; Body or variant depending on case or territory; Who acts; Amounts, rates and calculated durations |
| `used-car-transfer` | vehicles | partial | Deadlines and waiting periods; Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; Body or variant depending on case or territory; Body responsible for a single step; What a step or procedure produces; Amounts, rates and calculated durations |
| `new-vehicle-registration` | vehicles | partial | Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; Compound and negated conditions; Body responsible for a single step; What a step or procedure produces; Who acts; Amounts, rates and calculated durations |
| `vehicle-deregistration` | vehicles | partial | Validity periods and recurrence; Alternatives; Conditions on a whole procedure; What a step or procedure produces; Who acts; Amounts, rates and calculated durations |
| `driving-licence-renewal` | vehicles | partial | Deadlines and waiting periods; Validity periods and recurrence; Conditions on a whole procedure; Body or variant depending on case or territory; What a step or procedure produces; Amounts, rates and calculated durations |
| `driving-licence-duplicate` | vehicles | partial | Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; Body or variant depending on case or territory; What a step or procedure produces; Amounts, rates and calculated durations |
| `income-tax-return` | personal-taxation | partial | Deadlines and waiting periods; Alternatives; Conditions on a whole procedure; Step that leads into another procedure; What a step or procedure produces; Amounts, rates and calculated durations |
| `income-tax-return-correction` | personal-taxation | partial | Deadlines and waiting periods; Alternatives; Effects, sanctions and decisions |
| `tax-debt-deferral` | personal-taxation | partial | Deadlines and waiting periods; Alternatives; Conditions on a whole procedure; Amounts, rates and calculated durations; Effects, sanctions and decisions |
| `tax-address-change` | personal-taxation | partial | Deadlines and waiting periods; Alternatives; Step that leads into another procedure; Who acts; Effects, sanctions and decisions |
| `jobseeker-registration` | employment | partial | Validity periods and recurrence; Alternatives; Conditions on a document, form or channel; Body or variant depending on case or territory; Who acts; Effects, sanctions and decisions |
| `unemployment-contributory-benefit` | employment | partial | Deadlines and waiting periods; Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; Body or variant depending on case or territory; What a step or procedure produces; Amounts, rates and calculated durations |
| `unemployment-assistance-benefit` | employment | partial | Deadlines and waiting periods; Validity periods and recurrence; Alternatives; Conditions on a whole procedure; Conditions on a relation between nodes; Amounts, rates and calculated durations |
| `birth-and-childcare-benefit` | employment | partial | Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; Body or variant depending on case or territory; Who acts; Amounts, rates and calculated durations |
| `tenancy-deposit-lodging` | housing | partial | Deadlines and waiting periods; Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; What a step or procedure produces; Who acts; Amounts, rates and calculated durations; Effects, sanctions and decisions; Provisions that are not articles |
| `resale-home-transfer-tax` | housing | partial | Deadlines and waiting periods; Body or variant depending on case or territory; Who acts; Amounts, rates and calculated durations |
| `cadastral-ownership-change` | housing | partial | Deadlines and waiting periods; Conditions on a document, form or channel; Compound and negated conditions; Who acts |
| `municipal-register-registration` | housing | partial | Deadlines and waiting periods; Validity periods and recurrence; Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; Who acts; Amounts, rates and calculated durations; Effects, sanctions and decisions |
| `birth-registration` | family | partial | Deadlines and waiting periods; Conditions on a document, form or channel; Conditions on a relation between nodes; Compound and negated conditions; Body or variant depending on case or territory; Who acts; Rule changes and conflicting sources; Data a form asks for; Amounts, rates and calculated durations |
| `marriage-file` | family | partial | Validity periods and recurrence; Alternatives; Conditions on a whole procedure; Body or variant depending on case or territory; Who acts; Data a form asks for; Effects, sanctions and decisions |
| `death-registration` | family | partial | Deadlines and waiting periods; Alternatives; Body or variant depending on case or territory; Who acts; Rule changes and conflicting sources; Effects, sanctions and decisions |
| `last-wills-certificate` | family | partial | Deadlines and waiting periods; Validity periods and recurrence; Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; Body or variant depending on case or territory; Amounts, rates and calculated durations; Effects, sanctions and decisions |
| `nie-assignment` | immigration | partial | Deadlines and waiting periods; Conditions on a whole procedure; Conditions on a document, form or channel; Body or variant depending on case or territory; What a step or procedure produces; Who acts; Data a form asks for; Amounts, rates and calculated durations; Effects, sanctions and decisions |
| `eu-citizen-registration-certificate` | immigration | partial | Deadlines and waiting periods; Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; Conditions on a relation between nodes; Compound and negated conditions; What a step or procedure produces; Amounts, rates and calculated durations |
| `eu-family-member-residence-card` | immigration | partial | Deadlines and waiting periods; Validity periods and recurrence; Alternatives; Conditions on a whole procedure; Conditions on a relation between nodes; Compound and negated conditions; What a step or procedure produces; Who acts; Amounts, rates and calculated durations; Effects, sanctions and decisions |
| `nationality-by-residence` | immigration | partial | Deadlines and waiting periods; Validity periods and recurrence; Alternatives; Conditions on a whole procedure; Conditions on a document, form or channel; Body responsible for a single step; Who acts; Amounts, rates and calculated durations; Effects, sanctions and decisions |

| Total | Count |
|---|---|
| procedures | 30 |
| self-employment | 5 |
| vehicles | 5 |
| personal-taxation | 4 |
| employment | 4 |
| housing | 4 |
| family | 4 |
| immigration | 4 |
| partial | 30 |

## Gaps

Every item of every `missing` list falls under at least one concept below; an item with two facts falls under two. Concepts classed `expressible` were drawn in the entries that listed them, and those items left `missing`. The only gap that needs a new node or relation type is "What a step or procedure produces".

| Concept | Class | Needs | Procedures | Answer |
|---|---|---|---|---|
| Filing at a public registry office | expressible | nothing | `unemployment-contributory-benefit` | Drawn: a second `Channel` node, `public-registry-office`, reached by `via`. |
| Notification of the decision | expressible | nothing | `birth-and-childcare-benefit` | Drawn: a `receive-decision-notification` step, after the claim by `precedes`, with its own `Channel` by `via`. |
| Actions needed only in some cases | expressible | nothing | `self-employed-deregistration`, `tax-debt-deferral`, `municipal-register-registration`, `death-registration`, `last-wills-certificate` | Drawn: where the case calls for a separate action, a `Step` of its own with `applies_if` to a `Requirement`. |
| Deadlines and waiting periods | general extension | field | `self-employed-registration`, `self-employed-deregistration`, `vat-quarterly-return`, `income-tax-instalment`, `self-employed-cessation-benefit`, `used-car-transfer`, `driving-licence-renewal`, `income-tax-return`, `income-tax-return-correction`, `tax-debt-deferral`, `tax-address-change`, `unemployment-contributory-benefit`, `unemployment-assistance-benefit`, `tenancy-deposit-lodging`, `resale-home-transfer-tax`, `cadastral-ownership-change`, `municipal-register-registration`, `birth-registration`, `death-registration`, `last-wills-certificate`, `nie-assignment`, `eu-citizen-registration-certificate`, `eu-family-member-residence-card`, `nationality-by-residence` | A field on `Procedure` or `Step`: reference event, before or after, length and unit. See Deadlines below. |
| Validity periods and recurrence | general extension | field | `vat-quarterly-return`, `income-tax-instalment`, `vehicle-deregistration`, `driving-licence-renewal`, `jobseeker-registration`, `unemployment-assistance-benefit`, `municipal-register-registration`, `marriage-file`, `last-wills-certificate`, `eu-family-member-residence-card`, `nationality-by-residence` | A field for how long a result or request lasts and how often a step or procedure repeats. |
| Alternatives | general extension | field | `vat-quarterly-return`, `self-employed-cessation-benefit`, `used-car-transfer`, `new-vehicle-registration`, `vehicle-deregistration`, `driving-licence-duplicate`, `income-tax-return`, `income-tax-return-correction`, `tax-debt-deferral`, `tax-address-change`, `jobseeker-registration`, `unemployment-contributory-benefit`, `unemployment-assistance-benefit`, `birth-and-childcare-benefit`, `tenancy-deposit-lodging`, `municipal-register-registration`, `marriage-file`, `death-registration`, `last-wills-certificate`, `eu-citizen-registration-certificate`, `eu-family-member-residence-card`, `nationality-by-residence` | A field on edges that groups the targets of which one suffices, or the routes of which one is taken. See Alternative prerequisites below. |
| Conditions on a whole procedure | general extension | pair | `self-employed-registration`, `self-employed-deregistration`, `vat-quarterly-return`, `income-tax-instalment`, `self-employed-cessation-benefit`, `used-car-transfer`, `new-vehicle-registration`, `vehicle-deregistration`, `driving-licence-renewal`, `driving-licence-duplicate`, `income-tax-return`, `tax-debt-deferral`, `unemployment-contributory-benefit`, `unemployment-assistance-benefit`, `birth-and-childcare-benefit`, `tenancy-deposit-lodging`, `municipal-register-registration`, `marriage-file`, `last-wills-certificate`, `nie-assignment`, `eu-citizen-registration-certificate`, `eu-family-member-residence-card`, `nationality-by-residence` | A new pair, `applies_if` from `Procedure` to `Requirement`. See Conditions on a procedure below. |
| Conditions on a document, form or channel | general extension | pair | `self-employed-registration`, `used-car-transfer`, `new-vehicle-registration`, `driving-licence-duplicate`, `jobseeker-registration`, `unemployment-contributory-benefit`, `birth-and-childcare-benefit`, `tenancy-deposit-lodging`, `cadastral-ownership-change`, `municipal-register-registration`, `birth-registration`, `last-wills-certificate`, `nie-assignment`, `eu-citizen-registration-certificate`, `nationality-by-residence` | New pairs, `applies_if` from `Document`, `FormOrFee` or `Channel` to `Requirement`. An invented step could carry the condition, but the sources describe one submission, not a further action. A node shared by several steps would carry the condition to all of them, so #18 has to settle whether such nodes are split. |
| Conditions on a relation between nodes | general extension | field | `self-employed-registration`, `self-employed-cessation-benefit`, `unemployment-assistance-benefit`, `birth-registration`, `eu-citizen-registration-certificate`, `eu-family-member-residence-card` | A field on an edge naming the `Requirement` under which `requires`, `triggers_obligation` or another relation holds. |
| Compound and negated conditions | general extension | field | `new-vehicle-registration`, `cadastral-ownership-change`, `birth-registration`, `eu-citizen-registration-certificate`, `eu-family-member-residence-card` | A field on `Requirement` for and, or, not and exceptions over simpler conditions. |
| Body or variant depending on case or territory | general extension | field | `self-employed-cessation-benefit`, `used-car-transfer`, `driving-licence-renewal`, `driving-licence-duplicate`, `jobseeker-registration`, `unemployment-contributory-benefit`, `birth-and-childcare-benefit`, `resale-home-transfer-tax`, `birth-registration`, `marriage-file`, `death-registration`, `last-wills-certificate`, `nie-assignment` | A field on `competence_of` and on variant nodes naming the territory or case in which each applies. |
| Body responsible for a single step | general extension | pair | `used-car-transfer`, `new-vehicle-registration`, `nationality-by-residence` | A new pair, `competence_of` from `Step` to `Agency`. |
| Step that leads into another procedure | general extension | pair | `income-tax-return`, `tax-address-change` | A new pair from `Step` to `Procedure`, for example on `involves`; no existing relation allows it. |
| What a step or procedure produces | general extension | type | `used-car-transfer`, `new-vehicle-registration`, `vehicle-deregistration`, `driving-licence-renewal`, `driving-licence-duplicate`, `income-tax-return`, `unemployment-contributory-benefit`, `tenancy-deposit-lodging`, `nie-assignment`, `eu-citizen-registration-certificate`, `eu-family-member-residence-card` | Only a new relation type can say this, for example `produces` from `Step` to `Document`: `requires` means the document is needed, not issued. Open decision for the maintainer; not added here. |
| Who acts | general extension | field | `self-employed-cessation-benefit`, `new-vehicle-registration`, `vehicle-deregistration`, `tax-address-change`, `jobseeker-registration`, `birth-and-childcare-benefit`, `tenancy-deposit-lodging`, `resale-home-transfer-tax`, `cadastral-ownership-change`, `municipal-register-registration`, `birth-registration`, `marriage-file`, `death-registration`, `nie-assignment`, `eu-family-member-residence-card`, `nationality-by-residence` | A field on `Step` or `Procedure` for the performer (applicant, employer, dealer, notary, the agency on its own initiative), and on `Agency` to mark a private body that handles a claim or a file. No new node type is proposed. |
| Rule changes and conflicting sources | general extension | field | `income-tax-instalment`, `birth-registration`, `death-registration` | A field for the date from which a fact holds and for a note that sources disagree. |
| Data a form asks for | procedure-specific | field | `self-employed-registration`, `self-employed-deregistration`, `birth-registration`, `marriage-file`, `nie-assignment` | Not to be modelled: the list of data stays on the official page. |
| Amounts, rates and calculated durations | procedure-specific | field | `self-employed-registration`, `vat-quarterly-return`, `income-tax-instalment`, `self-employed-cessation-benefit`, `used-car-transfer`, `new-vehicle-registration`, `vehicle-deregistration`, `driving-licence-renewal`, `driving-licence-duplicate`, `income-tax-return`, `tax-debt-deferral`, `unemployment-contributory-benefit`, `unemployment-assistance-benefit`, `birth-and-childcare-benefit`, `tenancy-deposit-lodging`, `resale-home-transfer-tax`, `municipal-register-registration`, `birth-registration`, `last-wills-certificate`, `nie-assignment`, `eu-citizen-registration-certificate`, `eu-family-member-residence-card`, `nationality-by-residence` | Not to be modelled: amounts, rates, counts and calculated durations stay on the official page. |
| Effects, sanctions and decisions | procedure-specific | field | `self-employed-registration`, `self-employed-deregistration`, `income-tax-return-correction`, `tax-debt-deferral`, `tax-address-change`, `jobseeker-registration`, `tenancy-deposit-lodging`, `municipal-register-registration`, `marriage-file`, `death-registration`, `last-wills-certificate`, `nie-assignment`, `eu-family-member-residence-card`, `nationality-by-residence` | Not to be modelled: consequences, refusal by silence, appeals and later uses stay on the official page. |
| Provisions that are not articles | procedure-specific | field | `tenancy-deposit-lodging` | Not to be modelled: the one case, an additional provision, stays on the official page. |

### Alternative prerequisites

The initial types cannot say that one of several things suffices. In `vat-quarterly-return` an electronic certificate, Cl@ve or an EU eID identifies the filer; in `income-tax-return` Cl@ve, an electronic certificate or a reference number does. One `requires` edge per means would read as all of them being needed. A single node for "identification" hides which means exist and cannot point to the procedure for obtaining each. A marker shared by the edges of one group is enough.

Needs: a field.

### Conditions on a procedure

`applies_if` starts only at a `Step`, so a condition on the whole `Procedure` has nowhere to go. In `nationality-by-residence` the required period of residence, and in `unemployment-contributory-benefit` the 360 days contributed, decide whether the person may claim at all. In `driving-licence-renewal` a licence without points cannot be renewed. Hanging the condition on the first step would say that only that step is skipped.

Needs: a pair (`Procedure` to `Requirement` on `applies_if`).

### Ordering between procedures

`death-registration` comes before `last-wills-certificate`, whose request needs the death to be registered.

- `requires` (`Procedure` to `Procedure`) says that the first procedure is a prerequisite of the second, not which step needs which. The last-wills entry draws this.
- `precedes` (`Step` to `Step`) is not limited to steps of one procedure, so `register-death` can precede `attach-death-certificate`. The `yaml` block would have to list the other procedure's step as a node, and only that procedure's block says where it belongs.
- `triggers_obligation` says that a duty arises, as `self-employed-registration` does for `vat-quarterly-return`. Asking for the certificate is not a duty, so it does not fit this case.
- None of the three says that the certificate issued by one procedure is the one the other asks for; that is the gap "What a step or procedure produces". The wait of 15 days falls under deadlines.

Needs: nothing for the ordering itself.

### Deadlines

No type or field holds a time limit. The cases differ in kind:

- Before an event: `driving-licence-renewal` can be done only within a window before expiry, and `self-employed-registration` must be done before the activity starts, no more than 60 days ahead.
- After an event: `tenancy-deposit-lodging` counts from the signing of the contract, `nationality-by-residence` from the notification of the grant, and `cadastral-ownership-change` from the acquisition.
- Waiting period: `last-wills-certificate` cannot be requested until days have passed since the death.

A `Requirement` states when a step applies, not by when it must be done. A field needs the reference event, the direction, the length and the unit.

Needs: a field.

## Second official source

A second page is another official URL, not an e-office home page, that covers the same node: for a `Procedure` or an `OfficialPage`, the same procedure, though not necessarily every fact of the first page. `yes` would mean that every case studied has one; `some cases` that only part do.

No second page is recorded for `new-vehicle-registration`, `driving-licence-renewal`, `driving-licence-duplicate`, `unemployment-contributory-benefit` and `resale-home-transfer-tax`. Their only `OfficialPage` nodes have no fallback either, so requiring `fallback_url` would reject these procedures and pages until one is found. A search for a second page was made only for the transfer tax, and it was not exhaustive.

| Node type | Second page exists | Evidence | fallback_url |
|---|---|---|---|
| `LifeEvent` | no | Looked at the life-event index of administracion.gob.es and the pages cited: one page per event at most. | optional |
| `Procedure` | some cases | EU registration certificate: [police e-office](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_certificadoregistro_ciudadanoue.php) and [administracion.gob.es](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/residencia/obtencion-residencia/inscribirte-residente). Five procedures have none, named above. | required |
| `Step` | some cases | Booking the Madrid register appointment: [procedure sheet](https://sede.madrid.es/portal/site/tramites/menuitem.62876cb64654a55e2dbd7003a8a409a0/?vgnextoid=3e3debb41f6e2410VgnVCM2000000c205a0aRCRD&vgnextchannel=d6e537c190180210VgnVCM100000c90da8c0RCRD&vgnextfmt=default) and [appointment page](https://www.madrid.es/portales/munimadrid/es/Inicio/Sistema-municipal-de-cita-previa/Proteccion-de-datos-y-regulacion/Tramites-de-Padron-y-censo-electoral-con-cita-previa/?vgnextfmt=default&vgnextoid=3da7968042610810VgnVCM1000001d4a900aRCRD&vgnextchannel=ccb1bd2618d30810VgnVCM1000001d4a900aRCRD). | optional |
| `Document` | some cases | Proof of the right to use the home: [procedure sheet](https://sede.madrid.es/portal/site/tramites/menuitem.62876cb64654a55e2dbd7003a8a409a0/?vgnextoid=3e3debb41f6e2410VgnVCM2000000c205a0aRCRD&vgnextchannel=d6e537c190180210VgnVCM100000c90da8c0RCRD&vgnextfmt=default) and [register form](https://sede.madrid.es/UnidadesDescentralizadas/UDCEstadistica/TramitesMunicipales/Ficheros/Hoja_padronal.pdf). No page about one document was found in the other cases checked. | optional |
| `FormOrFee` | some cases | Cadastre form 900D: [the form](https://www.catastro.hacienda.gob.es/documentos/900D.pdf) and [Cadastre procedures page](https://www.catastro.hacienda.gob.es/es-ES/procedimientos_tramites.html). | optional |
| `Requirement` | some cases | Stay of more than three months: [police e-office](https://sede.policia.gob.es/portalCiudadano/_es/tramites_extranjeria_tramite_certificadoregistro_ciudadanoue.php) and [administracion.gob.es](https://administracion.gob.es/tu-espacio-europeo/derechos-obligaciones/ciudadanos/residencia/obtencion-residencia/inscribirte-residente). No page is devoted to a condition. | optional |
| `Agency` | no | Looked for a page about an agency itself among the pages cited: they name it in passing, and home pages do not count. | optional |
| `Channel` | some cases | Appointment by phone or online in Madrid: [register form](https://sede.madrid.es/UnidadesDescentralizadas/UDCEstadistica/TramitesMunicipales/Ficheros/Hoja_padronal.pdf) and [appointment page](https://www.madrid.es/portales/munimadrid/es/Inicio/Sistema-municipal-de-cita-previa/Proteccion-de-datos-y-regulacion/Tramites-de-Padron-y-censo-electoral-con-cita-previa/?vgnextfmt=default&vgnextoid=3da7968042610810VgnVCM1000001d4a900aRCRD&vgnextchannel=ccb1bd2618d30810VgnVCM1000001d4a900aRCRD). | optional |
| `Norm` | some cases | Real Decreto 1004/2015: [consolidated text](https://www.boe.es/buscar/act.php?id=BOE-A-2015-12047) and [text as published](https://www.boe.es/diario_boe/txt.php?id=BOE-A-2015-12047). The second lacks later amendments and was checked for this norm only. | optional |
| `Article` | some cases | Art. 12 of the same decree: [consolidated text](https://www.boe.es/buscar/act.php?id=BOE-A-2015-12047) and [text as published](https://www.boe.es/diario_boe/txt.php?id=BOE-A-2015-12047). Checked for this decree only. | optional |
| `OfficialPage` | some cases | Tenancy deposit: [e-office page](https://sede.comunidad.madrid/impuestos-tasas-precios-publicos/deposito-fianzas-regimen-general) and [information page](https://www.comunidad.madrid/vivienda/fianzas-arrendamiento). Pages of the five procedures above have none. | required |

`fallback_url` is proposed as required for `Procedure` and `OfficialPage` only. For the other types a second source shows up in single examples, not across the cases.

## Proposed life events

Epics #8 and #9 plan ten events, all listed. Epic #9 leaves room for up to two more from this analysis: the death of a relative and moving to Spain are proposed. Buying a home and stopping self-employed activity are also listed although neither epic plans them. Not analysed means the procedure has no entry here.

| Life event | Procedures | Reason |
|---|---|---|
| Getting a digital identity | Obtaining Cl@ve and a digital certificate (not analysed) | Planned in #8; other procedures here accept these as identification. |
| Becoming self-employed | `self-employed-registration`, `vat-quarterly-return`, `income-tax-instalment` | Planned in #8; registration triggers both returns. |
| Buying or selling a used car | `used-car-transfer` | Planned in #8; one transfer involves both parties and a regional tax. |
| Renewing the driving licence | `driving-licence-renewal`, `driving-licence-duplicate` | Planned in #8; both are done at the traffic agency. |
| Losing a job | `jobseeker-registration`, `unemployment-contributory-benefit`, `unemployment-assistance-benefit` | Claiming unemployment benefit is planned in #8; registration is its prerequisite. |
| Filing the income tax return | `income-tax-return`, `income-tax-return-correction`, `tax-debt-deferral` | Planned in #9; correction and deferral start from the return. |
| Having a child | `birth-registration`, `birth-and-childcare-benefit`, `municipal-register-registration` | Planned in #9; registration and leave benefit follow the birth. |
| Getting married | `marriage-file` | Planned in #9; the file comes before the ceremony. |
| Changing address | `municipal-register-registration`, `tax-address-change` | Planned in #9; the register and the tax address are changed separately. |
| Retiring | Retirement pension (not analysed) | Planned in #9. |
| Death of a relative | `death-registration`, `last-wills-certificate` | Proposed for #9; a chain between two procedures with a waiting period. |
| Moving to Spain | `nie-assignment`, `eu-citizen-registration-certificate`, `eu-family-member-residence-card`, `municipal-register-registration` | Proposed for #9; covers the immigration domain and conditions on a whole procedure. |
| Buying a home | `resale-home-transfer-tax`, `cadastral-ownership-change` | Joins a regional tax and a state declaration after one purchase. |
| Stopping self-employed activity | `self-employed-deregistration`, `self-employed-cessation-benefit` | Closes the path opened by becoming self-employed. |

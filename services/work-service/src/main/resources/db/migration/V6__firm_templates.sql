-- AF38, the firm templates library: task lists, checklists, messages and document-request lists the firm writes once and
-- uses for every job. A template is a head (name, status, current version) with one row per version: an edit adds a
-- version, never changes one. `template_use` keeps which version a job (or request) was made from.
create table firm_template (
    id         uuid primary key,
    firm_id    uuid not null,
    kind       text not null check (kind in ('task_list', 'checklist', 'message', 'request_list')),
    name       text not null check (length(name) between 1 and 120),
    status     text not null default 'active' check (status in ('active', 'archived')),
    version    integer not null check (version >= 1),
    created_at timestamptz not null,
    updated_at timestamptz not null,
    created_by text not null
);
create unique index firm_template_name on firm_template (firm_id, kind, lower(name)) where status = 'active';
create index firm_template_list on firm_template (firm_id, kind, status, lower(name));

create table firm_template_version (
    template_id uuid not null references firm_template (id) on delete cascade,
    firm_id     uuid not null,
    version     integer not null check (version >= 1),
    name        text not null,
    content     jsonb not null,
    created_at  timestamptz not null,
    created_by  text not null,
    primary key (template_id, version)
);

create table template_use (
    id          uuid primary key,
    firm_id     uuid not null,
    template_id uuid not null references firm_template (id) on delete cascade,
    version     integer not null,
    kind        text not null,
    target_type text not null check (target_type in ('job', 'request')),
    target_id   uuid not null,
    used_by     text not null,
    used_at     timestamptz not null
);
create index template_use_target on template_use (firm_id, target_id);

alter table firm_template enable row level security;
alter table firm_template force row level security;
create policy firm_template_firm on firm_template
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table firm_template_version enable row level security;
alter table firm_template_version force row level security;
create policy firm_template_version_firm on firm_template_version
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table template_use enable row level security;
alter table template_use force row level security;
create policy template_use_firm on template_use
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

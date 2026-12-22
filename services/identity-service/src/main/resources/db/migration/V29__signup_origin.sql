-- AF56 (flag portal.self_signup): a sign-up or a join that came from a firm's public page, kept until practice-service
-- has made the person a portal contact of that firm.
--
-- signup_origin  one row per sign-up or join. `id` is the `signupId` of identity.firm.self_signup_verified.v1 and of
--                GET /v1/internal/self-signups/{signupId}. `display_name_cipher` is the name the person typed, sealed with
--                the SecretCipher (AES-256-GCM, `kid:` prefix under IDENTITY_MFA_KEYS, like the phone number); it is
--                only ever given to practice-service. `news_consent` is the optional tick for the firm's news: practice
--                stores the consent, identity records no news purpose. `slug` is the page address, used for the
--                `firm_join_existing` link only. `verified_at` is set when the event is written (the address verified, or
--                at once for a signed-in join); a sign-up has at most one row waiting for it, which a new sign-up replaces.
--                `joined_at` and `portal_access_id` are set when practice-service's portal access for it is active: the
--                access then gives the contact claim as an accepted invitation does.
-- Goes with the account (on delete cascade, and AccountErasureRepository.DEPENDENT_TABLES). Expand only.
create table signup_origin (
    id                  uuid primary key,
    user_id             uuid not null references app_user (id) on delete cascade,
    firm_id             uuid not null references firm (id) on delete cascade,
    page_version        integer not null check (page_version >= 1),
    slug                text,
    display_name_cipher text,
    news_consent        boolean not null default false,
    created_at          timestamptz not null,
    updated_at          timestamptz not null,
    verified_at         timestamptz,
    joined_at           timestamptz,
    portal_access_id    uuid
);

create unique index signup_origin_waiting on signup_origin (user_id) where verified_at is null;
create index signup_origin_user_firm on signup_origin (user_id, firm_id);
create index signup_origin_access on signup_origin (firm_id, portal_access_id) where portal_access_id is not null;

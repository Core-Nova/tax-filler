-- billing-service (flag billing.withdrawal): the name the person gave in the online withdrawal statement (ЗЗП чл. 52а,
-- ал. 3, т. 1), kept with the statement it belongs to. Expand only: a nullable column, null on statements taken before.
-- The one name in this service's plan records; read under the row-level security of the account (holder_id), never logged.
alter table plan_purchase
    add column withdrawal_consumer_name text
        check (withdrawal_consumer_name is null or length(withdrawal_consumer_name) between 1 and 120);

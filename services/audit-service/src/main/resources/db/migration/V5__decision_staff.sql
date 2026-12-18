-- X18: the admin Audit screen lists what staff did (relationship `staff`), newest first. An index over those rows only;
-- DDL, so no existing row is changed and the chain verifies unchanged.
create index decision_record_staff
    on decision_record (decided_at desc, decision_id desc)
    where relationship = 'staff';

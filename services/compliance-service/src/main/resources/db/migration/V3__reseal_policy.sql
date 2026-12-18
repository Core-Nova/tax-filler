-- P07: the re-seal job finds sealed rows not on the active field key, and counts rows per key id, across firms. It may
-- read sealed_content (key id and payload, still sealed) with app.sweep = 'reseal' (transaction-local); every change is
-- made in the row's own firm transaction, so no policy for writing is needed.
create policy sealed_content_reseal on sealed_content for select
    using (current_setting('app.sweep', true) = 'reseal');

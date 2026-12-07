-- Every table carries created_at and updated_at. `updated_at` is kept by a trigger, so no query
-- has to remember it. A new table calls `add_timestamps('its_name')` at the end of its migration.
-- Rows that already existed get the migration's time: nothing earlier was recorded.
create function set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end
$$;

create function add_timestamps(target regclass) returns void language plpgsql as $$
begin
  execute format('alter table %s add column if not exists created_at timestamptz not null default now()', target);
  execute format('alter table %s add column if not exists updated_at timestamptz not null default now()', target);
  execute format('drop trigger if exists set_updated_at on %s', target);
  execute format('create trigger set_updated_at before update on %s for each row execute function set_updated_at()', target);
end
$$;

-- These already record when a row was written, and `accounts` already has created_at.
select add_timestamps(format('%I', tablename)::regclass)
from pg_tables
where schemaname = 'public'
  and tablename not in ('migrations', 'system_packs', 'system_pack_versions', 'pack_updates');

-- The suit an account wears, and the curated suits it has unlocked, by the game's number for each suit. The colour
-- suits are everyone's and are not kept.
alter table accounts add column suit smallint not null default 0;

create table account_suits (
  account_id bigint not null references accounts on delete cascade,
  suit smallint not null,
  primary key (account_id, suit)
);

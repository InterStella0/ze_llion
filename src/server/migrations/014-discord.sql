-- The Discord account linked to an account, by Discord's id for the user. An account made from Discord has no
-- password: it signs in only through Discord.
alter table accounts add column discord_id text unique;
alter table accounts alter column password_hash drop not null;

-- The daily round is the same in every language: the built-in packs are played in all of them, and Claude no longer
-- writes a prompt for each language. A day keeps its English set.
delete from daily_sets where language <> 'en';
alter table daily_sets drop constraint daily_sets_pkey, drop column language, add primary key (day);

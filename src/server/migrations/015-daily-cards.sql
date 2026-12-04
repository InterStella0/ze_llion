-- The result of a player's latest scored daily dive as its end screen shares it, which /share in Discord posts: the
-- picture (a PNG) and the text, both made by the game. One row a player, replaced by their next.
create table daily_cards (
  player text primary key,
  day date not null,
  picture bytea not null,
  text text not null
);

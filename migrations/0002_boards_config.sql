-- The boards table becomes the list of companies to crawl, so adding one needs no deploy.
-- Turn a board off with: UPDATE boards SET enabled = 0 WHERE source = ? AND board = ?
ALTER TABLE boards ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;

INSERT INTO boards (source, board, company) VALUES
  ('ashby', 'nubank', 'Nubank'),
  ('greenhouse', 'stone', 'Stone'),
  ('greenhouse', 'quintoandar', 'QuintoAndar'),
  ('greenhouse', 'vtex', 'VTEX'),
  ('greenhouse', 'wildlifestudios', 'Wildlife Studios')
ON CONFLICT (source, board) DO NOTHING;

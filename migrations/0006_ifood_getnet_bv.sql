-- Checked for jobs located in Brazil (December 2026).
INSERT INTO boards (source, board, company) VALUES
  ('greenhouse', 'ifoodcarreiras', 'iFood'),
  ('greenhouse', 'getnet', 'Getnet'),
  ('lever', 'bv', 'Banco BV')
ON CONFLICT (source, board) DO NOTHING;

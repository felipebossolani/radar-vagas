-- Brazilian companies found on job board APIs that allow automated reads (December 2026).
-- Each one was checked for jobs located in Brazil, to rule out other companies with the same slug.
INSERT INTO boards (source, board, company) VALUES
  ('greenhouse', 'agibank', 'Agibank'),
  ('greenhouse', 'arcoeducacao', 'Arco Educação'),
  ('greenhouse', 'bancopan', 'Banco Pan'),
  ('greenhouse', 'btgpactual', 'BTG Pactual'),
  ('greenhouse', 'c6bank', 'C6 Bank'),
  ('greenhouse', 'ebanx', 'EBANX'),
  ('greenhouse', 'gympass', 'Wellhub'),
  ('greenhouse', 'inter', 'Inter'),
  ('greenhouse', 'jusbrasil', 'Jusbrasil'),
  ('greenhouse', 'rdstation', 'RD Station'),
  ('greenhouse', 'sumup', 'SumUp'),
  ('greenhouse', 'xpinc', 'XP Inc.'),
  ('lever', 'ciandt', 'CI&T'),
  ('lever', 'despegar', 'Decolar'),
  ('lever', 'flashapp', 'Flash'),
  ('lever', 'neon', 'Neon'),
  ('lever', 'starkbank', 'Stark Bank'),
  ('lever', 'swile', 'Swile')
ON CONFLICT (source, board) DO NOTHING;

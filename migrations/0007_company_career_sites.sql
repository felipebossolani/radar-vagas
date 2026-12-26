-- Companies found on InHire and on their own career sites (checked in December 2026).
INSERT INTO boards (source, board, company) VALUES
  ('inhire', 'deloitte', 'Deloitte'),
  ('inhire', 'shopee', 'Shopee'),
  ('inhire', 'kpmg', 'KPMG'),
  ('inhire', 'radix', 'Radix'),
  ('inhire', 'contabilizei', 'Contabilizei'),
  ('inhire', 'db1', 'DB1 Group'),
  ('inhire', 'dock', 'Dock'),
  ('inhire', 'sympla', 'Sympla'),
  ('inhire', 'brasoftware', 'Brasoftware'),
  ('inhire', 'dafiti', 'Dafiti'),
  ('inhire', 'bemobi', 'Bemobi'),
  ('inhire', 'celcoin', 'Celcoin'),
  ('inhire', 'lwsa', 'LWSA'),
  ('eightfold', 'mercadolibre', 'Mercado Livre'),
  ('successfactors', 'careers.ey.com/ey', 'EY'),
  ('successfactors', 'jobs.gft.com', 'GFT'),
  ('sitemap', 'jobs.experian.com/vacanciessitemap.xml', 'Serasa Experian')
ON CONFLICT (source, board) DO NOTHING;

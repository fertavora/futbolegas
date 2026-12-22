-- Enable Row Level Security
ALTER TABLE temporadas ENABLE ROW LEVEL SECURITY;
ALTER TABLE equipos ENABLE ROW LEVEL SECURITY;
ALTER TABLE jugadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE partidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE alineaciones ENABLE ROW LEVEL SECURITY;

-- Create permissive policies for public read access
CREATE POLICY "Allow public read access" ON temporadas
  FOR SELECT USING (true);

CREATE POLICY "Allow public read access" ON equipos
  FOR SELECT USING (true);

CREATE POLICY "Allow public read access" ON jugadores
  FOR SELECT USING (true);

CREATE POLICY "Allow public read access" ON partidos
  FOR SELECT USING (true);

CREATE POLICY "Allow public read access" ON alineaciones
  FOR SELECT USING (true);

-- Allow all operations (API routes use anon key without user session context)
CREATE POLICY "Allow all operations" ON temporadas
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow all operations" ON equipos
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow all operations" ON jugadores
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow all operations" ON partidos
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow all operations" ON alineaciones
  FOR ALL
  USING (true)
  WITH CHECK (true);

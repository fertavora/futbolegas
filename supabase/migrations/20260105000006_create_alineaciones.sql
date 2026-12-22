-- Create alineaciones table
CREATE TABLE alineaciones (
  id SERIAL PRIMARY KEY,
  partido_id INTEGER NOT NULL REFERENCES partidos(id) ON DELETE CASCADE,
  jugador_id INTEGER NOT NULL REFERENCES jugadores(id) ON DELETE RESTRICT,
  equipo_id INTEGER REFERENCES equipos(id) ON DELETE RESTRICT,
  puntos INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CONSTRAINT unique_partido_jugador UNIQUE(partido_id, jugador_id),
  CONSTRAINT valid_puntos CHECK (puntos >= 0)
);

-- Create indexes
CREATE INDEX idx_alineaciones_partido ON alineaciones(partido_id);
CREATE INDEX idx_alineaciones_jugador ON alineaciones(jugador_id);
CREATE INDEX idx_alineaciones_equipo ON alineaciones(equipo_id);

-- Apply trigger
CREATE TRIGGER update_alineaciones_updated_at
  BEFORE UPDATE ON alineaciones
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

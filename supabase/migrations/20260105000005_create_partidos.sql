-- Create partidos table
CREATE TABLE partidos (
  id SERIAL PRIMARY KEY,
  fecha TIMESTAMP WITH TIME ZONE NOT NULL,
  temporada_id INTEGER NOT NULL REFERENCES temporadas(id) ON DELETE CASCADE,
  equipo1_id INTEGER NOT NULL REFERENCES equipos(id) ON DELETE RESTRICT,
  equipo2_id INTEGER NOT NULL REFERENCES equipos(id) ON DELETE RESTRICT,
  equipo1_goles INTEGER DEFAULT 0,
  equipo2_goles INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CONSTRAINT different_teams CHECK (equipo1_id != equipo2_id),
  CONSTRAINT valid_goles CHECK (equipo1_goles >= 0 AND equipo2_goles >= 0)
);

-- Create indexes
CREATE INDEX idx_partidos_fecha ON partidos(fecha DESC);
CREATE INDEX idx_partidos_temporada ON partidos(temporada_id);
CREATE INDEX idx_partidos_equipos ON partidos(equipo1_id, equipo2_id);

-- Apply trigger
CREATE TRIGGER update_partidos_updated_at
  BEFORE UPDATE ON partidos
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Create jugadores table
CREATE TABLE jugadores (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(255) NOT NULL,
  dorsal INTEGER NOT NULL,
  -- Solo en el esquema local. QA y producción no las tienen y la app no las lee:
  -- no van en un SELECT ni en un GRANT.
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CONSTRAINT unique_dorsal UNIQUE(dorsal)
);

-- Create indexes
CREATE INDEX idx_jugadores_nombre ON jugadores(nombre);
CREATE INDEX idx_jugadores_dorsal ON jugadores(dorsal);

-- Apply trigger
CREATE TRIGGER update_jugadores_updated_at
  BEFORE UPDATE ON jugadores
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

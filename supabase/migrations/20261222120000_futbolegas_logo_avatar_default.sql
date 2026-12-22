-- El alta sin foto usa el logo de Futbolegas. Las filas que aún guardan el
-- nombre anterior pasan al archivo nuevo en public/.
ALTER TABLE jugadores
  ALTER COLUMN avatar_image SET DEFAULT 'futbolegas-logo.png';

UPDATE jugadores
SET avatar_image = 'futbolegas-logo.png'
WHERE avatar_image = 'litoral-beach-logo.png';

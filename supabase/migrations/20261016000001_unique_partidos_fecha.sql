-- No puede haber más de un partido con la misma fecha y hora
ALTER TABLE partidos
  ADD CONSTRAINT unique_partidos_fecha UNIQUE (fecha);

'use client';
import { useState } from 'react';
import { Temporada } from '@/types/Temporada';

export function useTemporadas() {
  const [temporadas, setTemporadas] = useState<Temporada[]>([]);
  const [selectedTemporadaId, setSelectedTemporadaId] = useState<number | null>(null);

  // Fetches the season list and sets state. Returns the active season ID so callers
  // can run their own data fetch in parallel via Promise.all.
  // Throws on error so the caller's catch block handles it uniformly.
  const loadTemporadas = async (): Promise<number | null> => {
    const res = await fetch('/api/temporadas');
    if (!res.ok) throw new Error('Error al cargar las temporadas');
    const { data, currentTemporadaId } = await res.json();
    const seasons: Temporada[] = data ?? [];
    setTemporadas(seasons);
    const selected: number | null = currentTemporadaId ?? seasons[0]?.id ?? null;
    setSelectedTemporadaId(selected);
    return selected;
  };

  return { temporadas, selectedTemporadaId, setSelectedTemporadaId, loadTemporadas };
}

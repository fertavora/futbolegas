'use client';

import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  PRESETS_SISTEMA_PUNTOS,
  ejemploSistemaPuntos,
  presetDeSistema,
  sistemaDePreset,
  sistemasPuntosIguales,
  type PresetSistemaPuntosId,
  type SistemaPuntos,
} from '@/lib/sistemaPuntos';

export default function SelectorSistemaPuntos({
  valor,
  onChange,
  testIdPrefijo = 'presetPuntos',
}: {
  valor: SistemaPuntos;
  onChange: (siguiente: SistemaPuntos) => void;
  testIdPrefijo?: string;
}) {
  const [preset, setPreset] = useState<PresetSistemaPuntosId>(() => presetDeSistema(valor));
  const ejemplo = ejemploSistemaPuntos(valor);

  useEffect(() => {
    const detectado = presetDeSistema(valor);
    setPreset((actual) => {
      if (actual === 'personalizado' && detectado !== 'personalizado') return actual;
      if (actual !== 'personalizado' && !sistemasPuntosIguales(sistemaDePreset(actual, valor), valor)) {
        return detectado;
      }
      return actual === 'personalizado' ? actual : detectado;
    });
  }, [valor]);

  const elegir = (id: PresetSistemaPuntosId) => {
    setPreset(id);
    onChange(sistemaDePreset(id, valor));
  };

  const cambiarCampo = (campo: keyof SistemaPuntos, bruto: string) => {
    const n = Number(bruto);
    setPreset('personalizado');
    onChange({ ...valor, [campo]: Number.isFinite(n) ? n : 0 });
  };

  return (
    <div className="space-y-3" data-testid="selectorSistemaPuntos">
      <div className="grid gap-2">
        {PRESETS_SISTEMA_PUNTOS.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`${testIdPrefijo}-${item.id}`}
            aria-pressed={preset === item.id}
            className={`rounded-lg border px-3 py-3 text-left text-sm ${preset === item.id ? 'border-primary' : 'border-border'}`}
            onClick={() => elegir(item.id)}
          >
            {item.etiqueta}
          </button>
        ))}
        <button
          type="button"
          data-testid={`${testIdPrefijo}-personalizado`}
          aria-pressed={preset === 'personalizado'}
          className={`rounded-lg border px-3 py-3 text-left text-sm ${preset === 'personalizado' ? 'border-primary' : 'border-border'}`}
          onClick={() => elegir('personalizado')}
        >
          Personalizado
        </button>
      </div>
      {preset === 'personalizado' ? (
        <div className="grid grid-cols-3 gap-2" data-testid="puntosPersonalizados">
          <div>
            <Label htmlFor={`${testIdPrefijo}Victoria`}>Victoria</Label>
            <Input
              id={`${testIdPrefijo}Victoria`}
              data-testid="puntosVictoria"
              type="number"
              min={0}
              max={20}
              value={valor.puntos_victoria}
              onChange={(e) => cambiarCampo('puntos_victoria', e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={`${testIdPrefijo}Empate`}>Empate</Label>
            <Input
              id={`${testIdPrefijo}Empate`}
              data-testid="puntosEmpate"
              type="number"
              min={0}
              max={20}
              value={valor.puntos_empate}
              onChange={(e) => cambiarCampo('puntos_empate', e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={`${testIdPrefijo}Derrota`}>Derrota</Label>
            <Input
              id={`${testIdPrefijo}Derrota`}
              data-testid="puntosDerrota"
              type="number"
              min={0}
              max={20}
              value={valor.puntos_derrota}
              onChange={(e) => cambiarCampo('puntos_derrota', e.target.value)}
            />
          </div>
        </div>
      ) : null}
      <div data-testid="ejemploPuntos" className="rounded-lg bg-muted p-3 text-sm">
        <p>{ejemplo.victoria}</p>
        <p>{ejemplo.empate}</p>
        <p>{ejemplo.derrota}</p>
      </div>
    </div>
  );
}

'use client';
import { Temporada } from '@/types/Temporada';
import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type Props = {
  temporadas: Temporada[];
  selectedId: number | null;
  onChange: (id: number) => void;
  className?: string;
};

export default function SeasonSelector({ temporadas, selectedId, onChange, className }: Props) {
  return (
    <div className={cn('mb-4 flex justify-center', className)}>
      <Select
        value={selectedId ? String(selectedId) : undefined}
        onValueChange={(value) => {
          const parsed = parseInt(value, 10);
          if (!isNaN(parsed)) onChange(parsed);
        }}
      >
        <SelectTrigger
          data-testid="season-selector"
          className="w-auto min-w-[200px] gap-2 rounded-full border-border bg-card text-sm font-semibold text-foreground shadow-sm"
        >
          <SelectValue placeholder="Seleccionar temporada" />
        </SelectTrigger>
        <SelectContent>
          {temporadas.map((t) => (
            <SelectItem key={t.id} value={String(t.id)} data-testid="season-option">
              {t.nombre}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

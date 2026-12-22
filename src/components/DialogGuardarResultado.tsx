import { Partido } from "@/types/Partido";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import TeamBadge from "@/components/TeamBadge";
import { useState } from 'react';
import { toast } from "sonner";

export default function DialogGuardarResultado({
  partido,
  onClose
}: {
  partido: Partido;
  onClose: () => void;
}) {
  const [equipo1Goles, setEquipo1Goles] = useState(0);
  const [equipo2Goles, setEquipo2Goles] = useState(0);

  const handleGuardarResultado = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    partido.equipo1_goles = equipo1Goles;
    partido.equipo2_goles = equipo2Goles

    try {
      const guardarResultadoResponse = await fetch(`/api/partidos/${partido.id}`, {
        cache: 'no-store',
        method: 'POST',
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(partido)
      });

      if(guardarResultadoResponse.status === 204) {
        toast.success("Resultado guardado correctamente.");
        onClose();
      } else {
        toast.error("No se pudo guardar el resultado.");
      }
    } catch {
      toast.error("No se pudo guardar el resultado.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[90vw] max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-poppins">Guardar Resultado</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleGuardarResultado}>
          <div data-testid="guardar-resultado-card" className="mb-4 divide-y divide-border rounded-lg bg-muted/60 px-3">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <TeamBadge nombre={partido.equipo1.nombre} color={partido.equipo1.color} camiseta={partido.equipo1.camiseta} />
                <p className="truncate text-sm font-medium text-muted-foreground">{partido.equipo1.nombre}</p>
              </div>
              <Input
                data-testid="equipo1-goles-input"
                className="w-14 shrink-0 text-center scoreboard-num text-base font-bold"
                type="number"
                inputMode="numeric"
                pattern="[0-9]*"
                min="0"
                id="equipo1goles"
                value={equipo1Goles}
                onChange={(e) => setEquipo1Goles(Number(e.target.value))}
                required
              />
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <TeamBadge nombre={partido.equipo2.nombre} color={partido.equipo2.color} camiseta={partido.equipo2.camiseta} />
                <p className="truncate text-sm font-medium text-muted-foreground">{partido.equipo2.nombre}</p>
              </div>
              <Input
                data-testid="equipo2-goles-input"
                className="w-14 shrink-0 text-center scoreboard-num text-base font-bold"
                type="number"
                inputMode="numeric"
                pattern="[0-9]*"
                min="0"
                id="equipo2goles"
                value={equipo2Goles}
                onChange={(e) => setEquipo2Goles(Number(e.target.value))}
                required
              />
            </div>
          </div>
          <DialogFooter className="flex-row justify-center gap-2 sm:justify-center">
            <Button data-testid="cancelar-resultado-button" type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button data-testid="guardar-resultado-button" type="submit">
              Guardar Resultado
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

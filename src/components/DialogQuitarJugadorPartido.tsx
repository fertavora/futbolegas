import { Alineacion } from "@/types/Alineacion";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

export default function DialogQuitarJugadorPartido({
  alineacion,
  onClose,
  onConfirm
}: {
  alineacion: Alineacion | undefined;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[90vw] max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-poppins">Quitar Jugador</DialogTitle>
          <DialogDescription>
            ¿Quitar a {alineacion?.jugador.nombre} de la convocatoria?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            Quitar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

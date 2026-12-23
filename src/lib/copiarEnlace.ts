import { toast } from 'sonner';

function copiarConTextarea(texto: string): boolean {
  const area = document.createElement('textarea');
  area.value = texto;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.left = '-9999px';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(area);
  return ok;
}

async function copiarTexto(
  valor: string,
  avisos: { exito: string; error: string },
): Promise<boolean> {
  const texto = valor.trim();
  if (!texto) {
    toast.error(avisos.error);
    return false;
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      toast.success(avisos.exito);
      return true;
    }
  } catch {
    // El portapapeles del navegador puede estar bloqueado: se prueba el fallback.
  }

  try {
    if (copiarConTextarea(texto)) {
      toast.success(avisos.exito);
      return true;
    }
  } catch {
    // Sigue al aviso de error.
  }

  toast.error(avisos.error);
  return false;
}

/** Copia el enlace y avisa con el mismo toast que las invitaciones. */
export async function copiarEnlace(url: string): Promise<boolean> {
  return copiarTexto(url, {
    exito: 'Enlace copiado',
    error: 'No se pudo copiar el enlace',
  });
}

/** Copia la dirección del campo con el mismo toast de sonner. */
export async function copiarDireccion(direccion: string): Promise<boolean> {
  return copiarTexto(direccion, {
    exito: 'Dirección copiada',
    error: 'No se pudo copiar la dirección',
  });
}

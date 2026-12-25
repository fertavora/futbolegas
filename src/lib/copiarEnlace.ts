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

/** Copia el enlace y avisa con el mismo toast que las invitaciones. */
export async function copiarEnlace(url: string): Promise<boolean> {
  const texto = url.trim();
  if (!texto) {
    toast.error('No se pudo copiar el enlace');
    return false;
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      toast.success('Enlace copiado');
      return true;
    }
  } catch {
    // El portapapeles del navegador puede estar bloqueado: se prueba el fallback.
  }

  try {
    if (copiarConTextarea(texto)) {
      toast.success('Enlace copiado');
      return true;
    }
  } catch {
    // Sigue al aviso de error.
  }

  toast.error('No se pudo copiar el enlace');
  return false;
}

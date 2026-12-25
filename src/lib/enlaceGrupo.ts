export const TEXTO_ENLACE_GRUPO =
  'Enlace del grupo. Quien lo abra podrá unirse, tenga cuenta o no. Es reutilizable y no caduca.';

export const TEXTO_ENLACE_SIN_COPIA =
  'No podemos mostrar el enlace creado al crear el grupo. Crea uno nuevo para invitar.';

export const TEXTO_ENLACE_DESACTIVADO = 'El enlace del grupo está desactivado.';

export const TEXTO_CONFIRMAR_REGENERAR =
  '¿Regenerar el enlace del grupo? El enlace actual dejará de funcionar. Quienes ya están en el grupo siguen dentro.';

export const TEXTO_CONFIRMAR_CREAR =
  '¿Crear un enlace nuevo? El enlace anterior dejará de funcionar. Quienes ya están en el grupo siguen dentro.';

export const TEXTO_ENLACE_REVOCADO =
  'Este enlace ya no es válido. Pide al administrador del grupo el enlace nuevo.';

export function textoCompartirGrupo(nombreGrupo: string, enlace: string): string {
  return `Únete a ${nombreGrupo} en Futbolegas: ${enlace}`;
}

export function rutaEnlaceGrupo(token: string): string {
  return `/unirme/${token}`;
}

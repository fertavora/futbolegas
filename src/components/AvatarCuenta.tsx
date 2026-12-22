import { UserRound } from 'lucide-react';
import AvatarConRespaldo from '@/components/AvatarConRespaldo';
import { colorAvatar, inicialesDeNombre } from '@/lib/avatarCuenta';
import { jugadorTieneFoto } from '@/lib/jugadorAvatar';
import { cn } from '@/lib/utils';

type AvatarCuentaProps = {
  nombre: string;
  jugadorId?: number | null;
  avatarImage?: string | null;
  className?: string;
  testId?: string;
};

export default function AvatarCuenta({ nombre, jugadorId, avatarImage, className, testId }: AvatarCuentaProps) {
  const tieneFoto = jugadorTieneFoto(avatarImage);
  const iniciales = inicialesDeNombre(nombre);
  const muestraIniciales = !tieneFoto && iniciales.length > 0;
  const color = colorAvatar(muestraIniciales ? jugadorId : null);

  return (
    <span
      className={cn(
        'relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-semibold',
        className,
      )}
      style={tieneFoto ? undefined : { backgroundColor: color.background, color: color.foreground }}
    >
      {tieneFoto ? (
        <AvatarConRespaldo
          avatarImage={avatarImage}
          alt=""
          width={36}
          height={36}
          className="size-full object-cover"
          data-testid={testId}
        />
      ) : iniciales ? (
        <span aria-hidden="true">{iniciales}</span>
      ) : (
        <UserRound aria-hidden="true" className="size-5" />
      )}
    </span>
  );
}

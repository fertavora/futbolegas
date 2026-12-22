'use client';

import type { ImageProps } from 'next/image';
import AvatarConRespaldo from '@/components/AvatarConRespaldo';

type JugadorImageProps = Omit<ImageProps, 'src'> & {
  /** Valor de jugadores.avatar_image: "{id}.png", el logo, o "avatares/{id}/{marca}.webp". */
  avatarImage: string;
};

export default function JugadorImage({ avatarImage, alt, ...rest }: JugadorImageProps) {
  return (
    <AvatarConRespaldo
      {...rest}
      avatarImage={avatarImage}
      alt={alt}
      data-testid="jugador-avatar"
    />
  );
}

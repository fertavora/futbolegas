'use client';

import Image, { type ImageProps } from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { avatarSinOptimizar, jugadorAvatarSrc, LOGO_AVATAR_FILENAME } from '@/lib/jugadorAvatar';

type AvatarConRespaldoProps = Omit<ImageProps, 'src' | 'onError'> & {
  avatarImage: string | null | undefined;
};

export default function AvatarConRespaldo({ avatarImage, alt, ...rest }: AvatarConRespaldoProps) {
  const previsto = jugadorAvatarSrc(avatarImage);
  const respaldo = `/${LOGO_AVATAR_FILENAME}`;
  const [src, setSrc] = useState(previsto);
  const srcRef = useRef(src);

  useEffect(() => {
    srcRef.current = previsto;
    setSrc(previsto);
  }, [previsto]);

  const onError = () => {
    if (srcRef.current === respaldo) return;
    srcRef.current = respaldo;
    setSrc(respaldo);
  };

  return (
    <Image
      {...rest}
      alt={alt}
      src={src}
      onError={onError}
      {...(avatarSinOptimizar(src) ? { unoptimized: true } : {})}
    />
  );
}

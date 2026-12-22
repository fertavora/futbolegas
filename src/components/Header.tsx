import Link from 'next/link';
import Image from 'next/image';
import CuentaHeader from '@/components/CuentaHeader';

export default function Header() {
  return (
    <header className="sticky top-0 left-0 z-20 w-full border-b border-primary/20 bg-primary shadow-sm">
      <div className="mx-auto flex max-w-md items-center gap-2 px-4 py-1.5 lg:max-w-none">
        <Link href="/" data-testid="logoLink" className="flex min-w-0 items-center gap-2">
          <Image
            src="/litoral-beach-logo.png"
            alt="Litoral Beach"
            width={34}
            height={34}
            priority
            className="rounded-full ring-2 ring-primary-foreground/30"
          />
          <span className="truncate font-poppins text-sm font-bold uppercase tracking-wide text-primary-foreground">
            Litoral Beach
          </span>
        </Link>
        <CuentaHeader />
      </div>
    </header>
  );
}

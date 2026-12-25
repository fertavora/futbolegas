import { NextResponse } from 'next/server';
import { urlDemoApp } from '@/lib/urls';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.redirect(urlDemoApp());
}

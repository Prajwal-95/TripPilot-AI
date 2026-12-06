import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const PROTECTED_PREFIXES = ['/dashboard', '/trips', '/community', '/settings', '/profile'];

// Public routes that are always accessible without a session.
const PUBLIC_PREFIXES = ['/login', '/register', '/auth/callback', '/videos', '/about', '/contact'];

// Public config / dotenv / git files must never be served.
const BLOCKED_PATTERNS = ['/.env', '/.git', '/.config'];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Block access to sensitive files.
  if (BLOCKED_PATTERNS.some((p) => pathname.startsWith(p))) {
    return new NextResponse(null, { status: 404 });
  }

  // Public routes never require authentication.
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const isProtected = PROTECTED_PREFIXES.some((p) => pathname.startsWith(p));
  if (!isProtected) return NextResponse.next();

  // Supabase stores session cookies under sb-<project-ref>-auth-token.
  const hasSession = request.cookies.getAll().some((c) =>
    c.name.startsWith('sb-') && c.name.endsWith('-auth-token')
  );
  if (!hasSession) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/trips/:path*',
    '/community/:path*',
    '/settings/:path*',
    '/profile/:path*',
    '/:path*((?!_next|.*\\..*|api|favicon.ico).*)',
  ],
};

import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { esAdmin } from '@/lib/roles'
import { getSupabaseAuthCookieOptions } from '@/lib/supabaseAuthCookie'
import { supabaseServerFetch } from '@/lib/supabaseLog'
import { getSupabaseAnonKey, getSupabaseServerUrl } from '@/lib/supabaseServerUrl'

const ADMIN_PAGES = ['/administracion', '/armarEquipos']

function isAdminPage(pathname: string) {
  return ADMIN_PAGES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

function hasSessionCookie(request: NextRequest) {
  return request.cookies.getAll().some((cookie) => cookie.name.includes('-auth-token'))
}

export async function updateSession(request: NextRequest) {
  const adminPage = isAdminPage(request.nextUrl.pathname)

  // Sin cookie no hay sesión que refrescar. Las páginas públicas no llaman a Auth.
  if (!hasSessionCookie(request)) {
    if (!adminPage) {
      return NextResponse.next({ request })
    }
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = ''
    return NextResponse.redirect(url)
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const cookieOptions = getSupabaseAuthCookieOptions()

  const supabase = createServerClient(
    getSupabaseServerUrl(),
    getSupabaseAnonKey(),
    {
      global: { fetch: supabaseServerFetch },
      ...(cookieOptions ? { cookieOptions } : {}),
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Do not run code between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  // IMPORTANT: DO NOT REMOVE auth.getUser()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  let accessToken: string | null = null
  if (user) {
    const { data: { session } } = await supabase.auth.getSession()
    accessToken = session?.access_token ?? null
  }

  // El sitio público no exige sesión. Solo las pantallas de administración
  // quedan cerradas: un jugador no entra, y sin sesión se va al login.
  // El superadmin está en el JWT. El jugador-admin está en jugadores.es_admin,
  // y se lee aquí para que el permiso valga sin esperar a que caduque el token.
  let admin = esAdmin(user, accessToken)
  if (adminPage && user && !admin) {
    const ficha = await supabase
      .from('jugadores')
      .select('es_admin')
      .eq('user_id', user.id)
      .maybeSingle()
    admin = !ficha.error && ficha.data?.es_admin === true
  }
  if (adminPage && !admin) {
    const url = request.nextUrl.clone()
    url.pathname = user ? '/mi-perfil' : '/login'
    url.search = ''
    return NextResponse.redirect(url)
  }

  // IMPORTANT: You *must* return the supabaseResponse object as it is.
  // If you're creating a new response object with NextResponse.next() make sure to:
  // 1. Pass the request in it, like so:
  //    const myNewResponse = NextResponse.next({ request })
  // 2. Copy over the cookies, like so:
  //    myNewResponse.cookies.setAll(supabaseResponse.cookies.getAll())
  // 3. Change the myNewResponse object to fit your needs, but avoid changing
  //    the cookies!
  // 4. Finally:
  //    return myNewResponse
  // If this is not done, you may be causing the browser and server to go out
  // of sync and terminate the user's session prematurely!

  return supabaseResponse
}
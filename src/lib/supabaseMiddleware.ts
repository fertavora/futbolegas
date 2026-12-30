import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { esAdmin } from '@/lib/roles'
import { getSupabaseAuthCookieOptions } from '@/lib/supabaseAuthCookie'
import { supabaseServerFetch } from '@/lib/supabaseLog'
import { getSupabaseAnonKey, getSupabaseServerUrl } from '@/lib/supabaseServerUrl'
import {
  COOKIE_GRUPO_ACTIVO,
  destinoInicio,
  destinoLegado,
  esRutaLegadoGrupo,
  slugDesdeRuta,
  slugGrupoValido,
} from '@/lib/grupo'
import {
  destinoLoginSinSesion,
  esApiProtegida,
  esRutaPublicaSinSesion,
  respuestaApiSinSesion,
} from '@/lib/privacidad'

function rechazarSinSesion(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  if (esRutaPublicaSinSesion(pathname)) {
    return NextResponse.next({ request })
  }
  if (esApiProtegida(pathname)) {
    return NextResponse.json(respuestaApiSinSesion(), { status: 401 })
  }
  const search = request.nextUrl.search.replace(/^\?/, '')
  return NextResponse.redirect(new URL(destinoLoginSinSesion(pathname, search), request.url))
}

const ADMIN_PAGES = ['/administracion', '/armarEquipos', '/configuracion']

function isAdminPage(pathname: string) {
  if (ADMIN_PAGES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return true
  }
  const slug = slugDesdeRuta(pathname)
  if (!slug) return false
  const resto = pathname.slice(`/g/${slug}`.length) || '/'
  return ADMIN_PAGES.some((prefix) => resto === prefix || resto.startsWith(`${prefix}/`))
}

function isSuperadminPage(pathname: string) {
  return pathname === '/superadmin' || pathname.startsWith('/superadmin/')
}

function hasSessionCookie(request: NextRequest) {
  return request.cookies.getAll().some((cookie) => cookie.name.includes('-auth-token'))
}

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  const adminPage = isAdminPage(pathname)
  const superadminPage = isSuperadminPage(pathname)

  // Sin cookie no hay sesión. Solo el acceso, la invitación y los assets
  // estáticos (fuera del matcher) quedan abiertos.
  if (!hasSessionCookie(request)) {
    return rechazarSinSesion(request)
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

  if (!user) {
    return rechazarSinSesion(request)
  }

  let accessToken: string | null = null
  if (user) {
    const { data: { session } } = await supabase.auth.getSession()
    accessToken = session?.access_token ?? null
  }

  // El sitio público no exige sesión. Solo las pantallas de administración
  // quedan cerradas: un jugador no entra, y sin sesión se va al login.
  // El superadmin está en el JWT. El jugador-admin está en jugadores.es_admin,
  // y se lee aquí para que el permiso valga sin esperar a que caduque el token.
  let superadmin = esAdmin(user, accessToken)
  if (user && !superadmin) {
    const fila = await supabase.from('superadmins').select('user_id').eq('user_id', user.id).maybeSingle()
    superadmin = Boolean(fila.data?.user_id)
  }

  if (superadminPage && !superadmin) {
    const url = request.nextUrl.clone()
    url.pathname = user ? '/' : '/login'
    url.search = ''
    return NextResponse.redirect(url)
  }

  const slugRuta = slugDesdeRuta(pathname)
  if (slugRuta && user) {
    supabaseResponse.cookies.set(COOKIE_GRUPO_ACTIVO, slugRuta, { path: '/', sameSite: 'lax' })
  }

  if (user && esRutaLegadoGrupo(pathname) && pathname !== '/') {
    const grupos = await supabase.from('grupos').select('slug').order('nombre')
    const cookieSlug = request.cookies.get(COOKIE_GRUPO_ACTIVO)?.value ?? null
    const slugs = (grupos.data ?? []).map((fila) => String(fila.slug)).filter(slugGrupoValido)
    const destino = destinoInicio({
      grupos: slugs.map((slug) => ({ slug })),
      ultimoSlug: cookieSlug,
    })
    if (destino !== '/mis-grupos') {
      const slug = destino.replace(/^\/g\//, '')
      const url = request.nextUrl.clone()
      const destinoCompleto = destinoLegado(pathname, request.nextUrl.search.replace(/^\?/, ''), slug)
      const [path, query] = destinoCompleto.split('?')
      url.pathname = path
      url.search = query ? `?${query}` : ''
      return NextResponse.redirect(url)
    }
  }

  let admin = superadmin
  if (adminPage && user && !admin) {
    const slug = slugRuta ?? request.cookies.get(COOKIE_GRUPO_ACTIVO)?.value ?? null
    if (slugGrupoValido(slug)) {
      const grupo = await supabase.from('grupos').select('id').eq('slug', slug).maybeSingle()
      if (grupo.data) {
        const rpc = await supabase.rpc('es_admin_grupo', { p_grupo_id: grupo.data.id })
        admin = rpc.data === true
      }
    }
    const esConfiguracion = pathname.includes('/configuracion')
    if (!admin && !esConfiguracion) {
      const ficha = await supabase
        .from('jugadores')
        .select('id, es_admin')
        .eq('user_id', user.id)
        .maybeSingle()
      admin = !ficha.error && ficha.data?.es_admin === true
    }
  }
  if (adminPage && !admin) {
    const url = request.nextUrl.clone()
    url.pathname = user ? '/mi-perfil' : '/acceso-jugadores'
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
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

function restoDeGrupo(pathname: string) {
  const slug = slugDesdeRuta(pathname)
  if (!slug) return pathname || '/'
  return pathname.slice(`/g/${slug}`.length) || '/'
}

/** Temporadas se puede consultar; el resto de administración pide rol admin del grupo. */
function isTemporadasLectura(pathname: string) {
  return restoDeGrupo(pathname) === '/administracion/temporadas'
}

function isAdminPage(pathname: string) {
  if (isTemporadasLectura(pathname)) return false
  const resto = restoDeGrupo(pathname)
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

  // El sitio público no exige sesión. Las pantallas de administración
  // quedan cerradas salvo Temporadas, que un miembro puede consultar.
  // El superadmin está en el JWT. El admin del grupo se lee con es_admin_grupo.
  let superadmin = esAdmin(user, accessToken)
  if (user && !superadmin) {
    // authenticated no lee public.superadmins (sin GRANT SELECT). es_superadmin() sí.
    const rpc = await supabase.rpc('es_superadmin')
    superadmin = rpc.data === true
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

  if (restoDeGrupo(pathname) === '/configuracion') {
    const slug = slugRuta ?? request.cookies.get(COOKIE_GRUPO_ACTIVO)?.value ?? null
    if (slugGrupoValido(slug)) {
      const url = request.nextUrl.clone()
      url.pathname = `/g/${slug}/administracion`
      url.search = ''
      return NextResponse.redirect(url)
    }
  }

  if (user && esRutaLegadoGrupo(pathname) && pathname !== '/') {
    const grupos = await supabase.from('grupos').select('slug, archivado_at').is('archivado_at', null).order('nombre')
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
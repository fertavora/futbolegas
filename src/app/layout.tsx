import type { Metadata, Viewport } from "next";
import "./globals.css";
import Header from "@/components/Header";
import FranjaDemo from "@/components/FranjaDemo";
import BottomNav from "@/components/BottomNav";
import MenuLateral from "@/components/MenuLateral";
import ThemeProvider from "@/components/ThemeProvider";
import SesionCuentaProvider from "@/components/SesionCuenta";
import GrupoProvider from "@/components/GrupoContexto";
import RegistroServiceWorker from "@/components/RegistroServiceWorker";
import { Analytics } from "@vercel/analytics/react"
import { Toaster } from "sonner"
import { Inter, Poppins } from 'next/font/google'

const inter = Inter({ 
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const poppins = Poppins({ 
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
})

// Resolves to the stable Vercel production domain when deployed, and falls
// back to localhost in dev — needed so relative OG/Twitter image URLs
// resolve to an absolute URL that WhatsApp/Twitter/Facebook crawlers can fetch.
const publicAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, '');
const siteUrl = publicAppUrl
  ? publicAppUrl
  : process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : 'http://localhost:6300';

const title = "Futbolegas";
const description = "Liga de fútbol: resultados, clasificación y plantilla";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b1d36",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title,
  description,
  applicationName: "Futbolegas",
  openGraph: {
    title,
    description,
    siteName: "Futbolegas",
    type: "website",
    locale: "es_ES",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Futbolegas",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/opengraph-image.png"],
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Futbolegas",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} ${poppins.variable}`}>
        <RegistroServiceWorker />
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <SesionCuentaProvider>
            <GrupoProvider>
            <div className="flex min-h-screen justify-center bg-background lg:justify-start">
              <MenuLateral />
              <div className="flex min-h-screen w-full max-w-md flex-col bg-background lg:w-auto lg:max-w-none lg:min-w-0 lg:flex-1">
                <div className="sticky top-0 z-30">
                  <FranjaDemo />
                  <Header />
                </div>
                {children}
                <BottomNav />
              </div>
            </div>
            </GrupoProvider>
          </SesionCuentaProvider>
          <Analytics />
          <Toaster
            position="top-center"
            toastOptions={{
              classNames: {
                success: "bg-green-50 border border-green-300 text-green-900 [&_[data-icon]]:text-green-600",
                error: "bg-red-50 border border-red-300 text-red-900 [&_[data-icon]]:text-red-600",
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}

import type { MetadataRoute } from 'next'
import { APP_NAME } from '@/config'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: 'Preflop',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0d100f',
    theme_color: '#0d100f',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}

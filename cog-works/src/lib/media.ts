/** Display-size image helpers. Masters stay available for modals and marketplace metadata. */

export function cardArtFile(imagePath?: string): string {
  if (!imagePath) return ''
  return imagePath.split('/').pop() || ''
}

export function cardThumbUrl(imagePath?: string): string {
  const file = cardArtFile(imagePath)
  if (!file) return ''
  const base = file.replace(/\.[^.]+$/, '')
  return `/images/card-images/thumbs/${base}.webp`
}

export function cardFullUrl(imagePath?: string): string {
  const file = cardArtFile(imagePath)
  if (!file) return imagePath || ''
  if (imagePath && !imagePath.startsWith('/images/') && !imagePath.startsWith('data:') && !imagePath.startsWith('blob:')) {
    return imagePath
  }
  return `/images/card-images/arts/${file}`
}

export function mumuThumbUrl(file: string): string {
  const base = file.replace(/\.[^.]+$/, '')
  return `/images/mumuFrensv2Images/thumbs/${base}.webp`
}

export function mumuFullUrl(file: string): string {
  return `/images/mumuFrensv2Images/${file}`
}

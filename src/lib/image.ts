/** Ouvre une image : createImageBitmap d'abord, sinon un <img> classique (certains téléphones refusent le premier) */
async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return { source: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() }
  } catch {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch (e) {
      URL.revokeObjectURL(url)
      throw e
    }
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) }
  }
}

const RAW_OK = /^image\/(jpeg|png|webp|gif)$/

/**
 * Redimensionne une photo (max 1200 px) et la ré-encode en JPEG pour un upload léger.
 * Si le navigateur n'arrive pas à la lire, on envoie l'original quand c'est un format courant et pas trop lourd ;
 * sinon un message clair (souvent une photo HEIC d'iPhone renommée, ou une photo pas encore téléchargée depuis le cloud).
 */
export async function compressImage(file: File, maxSize = 1200, quality = 0.85): Promise<Blob> {
  let img
  try {
    img = await decode(file)
  } catch {
    if (RAW_OK.test(file.type) && file.size <= 10 * 1024 * 1024) return file
    throw new Error('Cette photo n’a pas pu être lue. Essaie une capture d’écran de la photo, ou exporte-la en JPG depuis la galerie.')
  }
  try {
    // les captures d'écran (très hautes) gardent plus de pixels, pour que le texte reste lisible
    const tall = Math.max(img.width, img.height) / Math.min(img.width, img.height) > 1.7
    const scale = Math.min(1, (tall ? maxSize * 1.8 : maxSize) / Math.max(img.width, img.height))
    const w = Math.max(1, Math.round(img.width * scale))
    const h = Math.max(1, Math.round(img.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas indisponible')
    ctx.drawImage(img.source, 0, 0, w, h)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Compression impossible'))), 'image/jpeg', quality),
    )
  } catch (e) {
    if (RAW_OK.test(file.type) && file.size <= 10 * 1024 * 1024) return file
    throw e
  } finally {
    img.done()
  }
}

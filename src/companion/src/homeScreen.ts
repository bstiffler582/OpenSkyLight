/**
 * Adding the app to an iPhone's home screen makes a separate app with its own
 * empty storage, so being paired in Safari doesn't carry over. Without a web
 * manifest iOS saves the page's address as it stands, fragment included, and
 * that is how the pairing token gets across (see adoptTokenFromUrl). With one
 * it would save the manifest's start_url instead, so iPhones don't get it: the
 * apple-* tags in index.html cover the name, icon and full-screen mode.
 */

/** navigator.standalone exists only in Apple's browsers: true in a home screen app, false in Safari. */
const appleStandalone = (): boolean | undefined => (navigator as { standalone?: boolean }).standalone

export function iosSafari(): boolean {
  return appleStandalone() === false
}

export function isHomeScreenApp(): boolean {
  return appleStandalone() === true
}

export function linkManifest(): void {
  if (appleStandalone() !== undefined) return
  const link = document.createElement('link')
  link.rel = 'manifest'
  link.href = '/manifest.webmanifest'
  document.head.append(link)
}

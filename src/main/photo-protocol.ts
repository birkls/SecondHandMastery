import { app, net, protocol } from 'electron';
import { pathToFileURL } from 'node:url';
import { normalize, resolve, sep } from 'node:path';

export const PHOTO_SCHEME = 'shmphoto';

/** Skal kaldes FØR app.ready — registrerer skemaet som privilegeret. */
export function registerPhotoScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: PHOTO_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: false },
    },
  ]);
}

/**
 * Serverer fotos fra userData/photos. Stien valideres, så protokollen kun
 * kan læse filer inde i appens eget fotobibliotek — ikke vilkårlige diskstier.
 */
export function handlePhotoProtocol(): void {
  const photosRoot = resolve(app.getPath('userData'), 'photos');

  protocol.handle(PHOTO_SCHEME, (request) => {
    const url = new URL(request.url);
    const requested = url.searchParams.get('p');
    if (!requested) return new Response('Missing path', { status: 400 });

    const resolved = normalize(resolve(requested));
    if (resolved !== photosRoot && !resolved.startsWith(photosRoot + sep)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(resolved).toString());
  });
}

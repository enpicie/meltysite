// Lets plain `node` load the sprite viewer's src/ as it is. Its files import './sjis' with no
// extension, which the bundler resolves and Node's loader doesn't; this adds '.ts' to such a
// specifier, for imports from the viewer's src/ only. Import it first, then load the viewer's
// files with a dynamic import(): a static import is resolved before this runs.
import { registerHooks } from 'node:module';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

const VIEWER_SRC = pathToFileURL(path.join(import.meta.dirname, '..', 'src') + path.sep).href;
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(VIEWER_SRC) && specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});

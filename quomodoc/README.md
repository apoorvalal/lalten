# Quomodoc

Quomodoc hosts arbitrary HTML documents in a script-disabled iframe and lets readers attach comments to highlighted text.

The application shell uses a locally hosted IBM Plex Sans WOFF2 asset, so its
typography does not depend on client-installed fonts or a third-party font CDN.

## Routes

- `GET /quomodoc/` — document index and browser upload form
- `GET /quomodoc/docs/<slug>` — annotation workspace
- `GET /quomodoc/raw/<slug>` — stable, distraction-free HTML view
- `POST /quomodoc/api/documents` — password-protected JSON or multipart upload
- `GET /quomodoc/cli` — download the zero-dependency interactive upload CLI
- `GET /quomodoc/api/documents` — document listing
- `POST /quomodoc/api/documents/<slug>/comments` — add an anchored comment
- `POST /quomodoc/api/comments/<id>/replies` — reply to a comment
- `POST /quomodoc/api/comments/<id>/resolve` — resolve or reopen a comment
- `GET /quomodoc/health` — health check

JSON upload shape:

```json
{
  "password": "<upload password>",
  "title": "Document title",
  "slug": "optional-slug",
  "html": "<!doctype html>..."
}
```

The service stores only the SHA-256 verifier in `/etc/quomodoc.env`; plaintext is not persisted. Set it interactively with `python set_password.py` and restart the service.

The downloadable CLI accepts a local HTML path, prompts for the upload password
without putting it in shell history or process arguments, and writes through the
HTTPS API. Uploading an existing slug replaces that document while preserving
its comments. Quomodoc re-anchors comments by their quoted text and surrounding
context; comments that can no longer be located are retained and marked as
needing re-anchoring. Quomodoc intentionally exposes no delete endpoint.

## Mathematics in the annotation workspace

The default reader typesets Quarto/Pandoc `.math` spans using the application's
locally vendored KaTeX 0.16.22. The trusted parent page renders the equations;
the document iframe remains `sandbox="allow-same-origin"` **without**
`allow-scripts`. Enabling uploaded scripts is not necessary for mathematics.
Existing static KaTeX/MathML is left intact. The original uploaded HTML is not
rewritten, and no document or comment database migration is involved.

Annotation offsets continue to refer to the original document text, including
the original TeX. KaTeX's generated visual and accessibility nodes are excluded
from offset calculations. A selection within a rendered formula anchors to the
whole formula; selections spanning text and math retain their original quote.

Uploaded scripts are disabled by iframe sandboxing and Content Security Policy.
Styles from inline blocks, self-contained `data:` stylesheets, and local or
HTTPS-hosted assets remain available. In the separate Focus view, the CSP makes
a narrow exception for the audited KaTeX 0.16.22 bundle and Quarto renderer
hashes used by the current self-contained paper export; other uploaded
JavaScript remains blocked.

KaTeX is MIT-licensed; its license is in `assets/katex/LICENSE`. Vendored files
come from `https://registry.npmjs.org/katex/-/katex-0.16.22.tgz`, SHA-256
`e9e0d167db3175481cbadaff38e8d90b130f6a3ddb451a47e43c577fd511f365`.
Only the 20 WOFF2 font faces are retained; the stylesheet omits the legacy
WOFF/TTF fallback URLs. No font installation on the server or client is needed.

### Browser regression checks

With Chrome installed, from this directory:

```sh
uv run --with pytest --with playwright python -m pytest tests -q
```

Set `QUOMODOC_TEST_PAPER` to a saved copy of the adaptive partial-pooling Quarto
export to additionally check all 197 equations at desktop and phone sizes.
Tests create an isolated temporary SQLite database; they never post to the
deployed site.

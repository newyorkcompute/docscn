export const artifactFramePath = '/artifact-frame';
export const artifactFrameReadyMessage = 'docscn:frame-ready';
export const artifactFrameHtmlMessage = 'docscn:frame-html';

/**
 * Policy for published HTML. An iframe that uses `srcdoc` inherits the app's
 * CSP, which blocks CDN scripts, web fonts, and data: images, so artifacts load
 * in their own document instead. `sandbox` gives that document an opaque
 * origin, which keeps it away from docscn cookies, storage, and APIs even when
 * someone opens the frame URL directly.
 */
export const artifactFrameCsp = [
  'sandbox allow-scripts allow-forms',
  "default-src http: https: data: blob: 'unsafe-inline' 'unsafe-eval'",
  "object-src 'none'",
  "frame-ancestors 'self'",
].join('; ');

export const artifactFrameDocument = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <script>
      window.addEventListener('message', (event) => {
        if (
          event.source !== window.parent ||
          !event.data ||
          event.data.type !== '${artifactFrameHtmlMessage}'
        ) {
          return;
        }

        document.open();
        document.write(event.data.html);
        document.close();
      });
      window.parent.postMessage({ type: '${artifactFrameReadyMessage}' }, '*');
    </script>
  </head>
  <body></body>
</html>
`;

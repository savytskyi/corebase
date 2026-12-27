const pending = new Map();

// Inject an external script once; resolves when it has loaded.
export default function loadScript(src) {
  if (!pending.has(src)) {
    pending.set(
      src,
      new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = resolve;
        script.onerror = () => {
          pending.delete(src);
          script.remove();
          reject(new Error('Failed to load ' + src));
        };
        document.head.appendChild(script);
      }),
    );
  }
  return pending.get(src);
}

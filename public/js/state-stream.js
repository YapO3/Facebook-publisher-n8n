// === Shared application state stream ===
// One SSE connection per page. Consumers subscribe to change notifications and
// fetch the affected resource through its existing REST endpoint.
(function () {
  const listeners = new Set();
  let stream = null;

  function connect() {
    if (stream || typeof EventSource === 'undefined') return;
    stream = new EventSource('/state-stream');
    stream.onmessage = event => {
      try {
        const payload = JSON.parse(event.data);
        listeners.forEach(listener => {
          try { listener(payload); } catch (error) { console.error('state stream listener failed:', error); }
        });
      } catch (error) {
        console.error('state stream message parse failed:', error);
      }
    };
    stream.onerror = () => {
      // EventSource reconnects automatically. Keep the connection object so
      // multiple consumers do not create duplicate streams on this page.
      console.warn('State stream disconnected; browser will retry automatically.');
    };
  }

  window.subscribeAppState = function (listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    connect();
    return () => listeners.delete(listener);
  };
})();

// Node 26 trae su propio `localStorage` global, que sin `--localstorage-file` es `undefined` y tapa
// el de jsdom en las pruebas. Si falta, se instala uno en memoria (sin efecto en otras versiones).
if (typeof globalThis.localStorage === 'undefined' || globalThis.localStorage === null) {
  const data = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(String(key)) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(String(key)),
    setItem: (key, value) => void data.set(String(key), String(value)),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
}

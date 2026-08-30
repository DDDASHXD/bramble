export interface EventBus<T> { publish(event: T): void; subscribe(listener: (event: T) => void): () => void }
export const createEventBus = <T>(): EventBus<T> => { const listeners = new Set<(event: T) => void>(); return { publish: event => listeners.forEach(listener => listener(event)), subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); } }; };

"use client";
import {
  createContext,
  createElement,
  useContext,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { EditorState, EditorStore, Selector } from "./store";
import { createEditorStore } from "./store";

const EditorContext = createContext<EditorStore | null>(null);

export interface EditorProviderProps {
  children: ReactNode;
  store?: EditorStore;
}

export const EditorProvider = ({ children, store }: EditorProviderProps) => {
  const [fallback] = useState(createEditorStore);
  return createElement(EditorContext.Provider, { value: store ?? fallback }, children);
};

export const useEditorStore = () => {
  const store = useContext(EditorContext);
  if (!store) throw new Error("useEditorStore must be used inside EditorProvider");
  return store;
};

export const useEditorSelector = <T,>(
  selector: Selector<T>,
  equals: (a: T, b: T) => boolean = Object.is,
): T => {
  const store = useEditorStore();
  const selectorRef = useRef(selector);
  const equalsRef = useRef(equals);
  // Keep the latest selector without resubscribing the store on every render.
  // eslint-disable-next-line react-hooks/refs
  selectorRef.current = selector;
  // eslint-disable-next-line react-hooks/refs
  equalsRef.current = equals;
  const cacheRef = useRef<{ state: EditorState; selected: T } | undefined>(
    undefined,
  );
  const getSnapshot = () => {
    const state = store.getState();
    const cache = cacheRef.current;
    if (cache && cache.state === state) return cache.selected;
    const next = selectorRef.current(state);
    if (cache && equalsRef.current(cache.selected, next)) {
      cacheRef.current = { state, selected: cache.selected };
      return cache.selected;
    }
    cacheRef.current = { state, selected: next };
    return next;
  };
  return useSyncExternalStore(
    (listener) =>
      store.subscribe(
        () => selectorRef.current(store.getState()),
        () => listener(),
        (a, b) => equalsRef.current(a, b),
      ),
    getSnapshot,
    getSnapshot,
  );
};

export const useEditorDispatch = () => useEditorStore().dispatch;
export const useEditorServices = () => useEditorStore().getServices();

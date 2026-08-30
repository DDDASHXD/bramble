"use client";
import {
  createContext,
  createElement,
  useContext,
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

export const useEditorSelector = <T,>(selector: Selector<T>): T => {
  const store = useEditorStore();
  const state = useSyncExternalStore<EditorState>(
    (listener) => store.subscribe((snapshot) => snapshot, () => listener()),
    store.getState,
    store.getState,
  );

  return selector(state);
};

export const useEditorDispatch = () => useEditorStore().dispatch;
export const useEditorServices = () => useEditorStore().getServices();

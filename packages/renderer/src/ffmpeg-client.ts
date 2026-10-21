type MessageType = "LOAD" | "EXEC" | "WRITE_FILE" | "READ_FILE";
type WorkerMessage = { id?: number; type: string; data: unknown };

export class FfmpegClient {
  private worker: Worker;
  private nextId = 0;
  private pending = new Map<
    number,
    { resolve(value: unknown): void; reject(reason: unknown): void }
  >();
  private progressListeners = new Set<(progress: number) => void>();

  constructor(workerUrl = "/ffmpeg-worker.js") {
    this.worker = new Worker(workerUrl);
    this.worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data.type === "PROGRESS") {
        const value = data.data as { progress?: number };
        this.progressListeners.forEach((listener) => listener(value.progress ?? 0));
        return;
      }
      if (data.id === undefined) return;
      const request = this.pending.get(data.id);
      if (!request) return;
      this.pending.delete(data.id);
      if (data.type === "ERROR") request.reject(new Error(String(data.data)));
      else request.resolve(data.data);
    };
  }

  private request<T>(type: MessageType, data: unknown, transfer: Transferable[] = []) {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
      });
      this.worker.postMessage({ id, type, data }, transfer);
    });
  }

  onProgress(listener: (progress: number) => void) {
    this.progressListeners.add(listener);
  }

  load(config: { coreURL: string; wasmURL: string }) {
    return this.request<boolean>("LOAD", config);
  }

  writeFile(path: string, data: Uint8Array) {
    return this.request<boolean>("WRITE_FILE", { path, data }, [data.buffer]);
  }

  exec(args: string[]) {
    return this.request<number>("EXEC", { args, timeout: -1 });
  }

  readFile(path: string) {
    return this.request<Uint8Array>("READ_FILE", { path, encoding: "binary" });
  }

  terminate() {
    this.worker.terminate();
    this.pending.forEach(({ reject }) => reject(new Error("FFmpeg terminated")));
    this.pending.clear();
  }
}

export const fetchBytes = async (value: Blob | string) => {
  const response = value instanceof Blob ? value : await fetch(value);
  return new Uint8Array(
    value instanceof Blob ? await value.arrayBuffer() : await response.arrayBuffer(),
  );
};

export const toBlobUrl = async (url: string, type: string) => {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`Could not download FFmpeg runtime (${response.status})`);
  return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type }));
};

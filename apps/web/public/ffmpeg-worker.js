let ffmpeg;

const respond = (id, type, data, transfer = []) => {
  self.postMessage({ id, type, data }, transfer);
};

self.onmessage = async ({ data: message }) => {
  const { id, type, data } = message;
  try {
    if (type === "LOAD") {
      self.importScripts(data.coreURL);
      if (typeof self.createFFmpegCore !== "function") {
        throw new Error("FFmpeg core did not initialize");
      }
      ffmpeg = await self.createFFmpegCore({
        mainScriptUrlOrBlob: `${data.coreURL}#${btoa(
          JSON.stringify({ wasmURL: data.wasmURL }),
        )}`,
      });
      ffmpeg.setLogger((entry) => respond(undefined, "LOG", entry));
      ffmpeg.setProgress((entry) => respond(undefined, "PROGRESS", entry));
      respond(id, "LOAD", true);
      return;
    }
    if (!ffmpeg) throw new Error("FFmpeg is not loaded");
    if (type === "WRITE_FILE") {
      ffmpeg.FS.writeFile(data.path, data.data);
      respond(id, type, true);
      return;
    }
    if (type === "EXEC") {
      ffmpeg.setTimeout(data.timeout ?? -1);
      ffmpeg.exec(...data.args);
      const result = ffmpeg.ret;
      ffmpeg.reset();
      respond(id, type, result);
      return;
    }
    if (type === "READ_FILE") {
      const result = ffmpeg.FS.readFile(data.path, { encoding: data.encoding });
      respond(id, type, result, result instanceof Uint8Array ? [result.buffer] : []);
      return;
    }
    throw new Error(`Unknown FFmpeg operation: ${type}`);
  } catch (error) {
    respond(id, "ERROR", error instanceof Error ? error.message : String(error));
  }
};

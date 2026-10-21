export type AudioMeterLevels = {
  left: number;
  right: number;
  peakLeft: number;
  peakRight: number;
};

type ClipNodes = {
  element: HTMLMediaElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  panner: StereoPannerNode;
};

const MIN_DB = -60;
const PEAK_HOLD_MS = 1200;
const PEAK_DECAY = 0.92;
const ZERO_LEVELS: AudioMeterLevels = {
  left: 0,
  right: 0,
  peakLeft: 0,
  peakRight: 0,
};

const linearFromPeak = (
  analyser: AnalyserNode,
  buffer: Float32Array<ArrayBuffer>,
): number => {
  analyser.getFloatTimeDomainData(buffer);
  let peak = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const sample = Math.abs(buffer[i] ?? 0);
    if (sample > peak) peak = sample;
  }
  return Math.min(1, peak);
};

/** Shared Web Audio graph for timeline playback mix + stereo metering. */
class PlaybackAudioBus {
  #ctx: AudioContext | null = null;
  #master: GainNode | null = null;
  #analyserL: AnalyserNode | null = null;
  #analyserR: AnalyserNode | null = null;
  #bufferL: Float32Array<ArrayBuffer> | null = null;
  #bufferR: Float32Array<ArrayBuffer> | null = null;
  #clips = new Map<string, ClipNodes>();
  #levels: AudioMeterLevels = { ...ZERO_LEVELS };
  #peakHoldL = 0;
  #peakHoldR = 0;
  #peakHoldUntilL = 0;
  #peakHoldUntilR = 0;
  #raf = 0;
  #playing = false;

  ensure = (): AudioContext => {
    if (this.#ctx) return this.#ctx;
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);

    const splitter = ctx.createChannelSplitter(2);
    master.connect(splitter);

    const analyserL = ctx.createAnalyser();
    const analyserR = ctx.createAnalyser();
    analyserL.fftSize = 2048;
    analyserR.fftSize = 2048;
    analyserL.smoothingTimeConstant = 0;
    analyserR.smoothingTimeConstant = 0;
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);

    this.#ctx = ctx;
    this.#master = master;
    this.#analyserL = analyserL;
    this.#analyserR = analyserR;
    this.#bufferL = new Float32Array(new ArrayBuffer(analyserL.fftSize * 4));
    this.#bufferR = new Float32Array(new ArrayBuffer(analyserR.fftSize * 4));
    return ctx;
  };

  resume = async (): Promise<void> => {
    const ctx = this.ensure();
    if (ctx.state === "suspended") await ctx.resume();
  };

  attach = (id: string, element: HTMLMediaElement): void => {
    const ctx = this.ensure();
    const master = this.#master;
    if (!master) return;

    const existing = this.#clips.get(id);
    if (existing?.element === element) return;
    if (existing) this.release(id);

    const source = ctx.createMediaElementSource(element);
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    source.connect(gain);
    gain.connect(panner);
    panner.connect(master);
    this.#clips.set(id, { element, source, gain, panner });
  };

  sync = (
    id: string,
    element: HTMLMediaElement,
    options: { volume: number; muted: boolean; pan: number },
  ): void => {
    this.attach(id, element);
    const nodes = this.#clips.get(id);
    if (!nodes) return;
    nodes.gain.gain.value = options.muted
      ? 0
      : Math.max(0, Math.min(2, options.volume));
    nodes.panner.pan.value = Math.max(-1, Math.min(1, options.pan));
    // Element volume stays unity; bus gain owns level so metering matches output.
    element.volume = 1;
    element.muted = false;
  };

  release = (id: string): void => {
    const nodes = this.#clips.get(id);
    if (!nodes) return;
    try {
      nodes.source.disconnect();
      nodes.gain.disconnect();
      nodes.panner.disconnect();
    } catch {
      // Nodes may already be disconnected during teardown.
    }
    this.#clips.delete(id);
  };

  setPlaying = (playing: boolean): void => {
    this.#playing = playing;
    if (playing) this.#startMeter();
    else {
      this.#stopMeter();
      this.#levels = { ...ZERO_LEVELS };
      this.#peakHoldL = 0;
      this.#peakHoldR = 0;
    }
  };

  getLevels = (): AudioMeterLevels => this.#levels;

  #startMeter = (): void => {
    if (this.#raf) return;
    const tick = () => {
      this.#sample();
      this.#raf = requestAnimationFrame(tick);
    };
    this.#raf = requestAnimationFrame(tick);
  };

  #stopMeter = (): void => {
    if (!this.#raf) return;
    cancelAnimationFrame(this.#raf);
    this.#raf = 0;
  };

  #sample = (): void => {
    const analyserL = this.#analyserL;
    const analyserR = this.#analyserR;
    const bufferL = this.#bufferL;
    const bufferR = this.#bufferR;
    if (!analyserL || !analyserR || !bufferL || !bufferR || !this.#playing) {
      this.#levels = { ...ZERO_LEVELS };
      return;
    }

    const left = linearFromPeak(analyserL, bufferL);
    const right = linearFromPeak(analyserR, bufferR);
    const now = performance.now();

    if (left >= this.#peakHoldL) {
      this.#peakHoldL = left;
      this.#peakHoldUntilL = now + PEAK_HOLD_MS;
    } else if (now > this.#peakHoldUntilL) {
      this.#peakHoldL *= PEAK_DECAY;
      if (this.#peakHoldL < 0.001) this.#peakHoldL = 0;
    }

    if (right >= this.#peakHoldR) {
      this.#peakHoldR = right;
      this.#peakHoldUntilR = now + PEAK_HOLD_MS;
    } else if (now > this.#peakHoldUntilR) {
      this.#peakHoldR *= PEAK_DECAY;
      if (this.#peakHoldR < 0.001) this.#peakHoldR = 0;
    }

    this.#levels = {
      left,
      right,
      peakLeft: this.#peakHoldL,
      peakRight: this.#peakHoldR,
    };
  };

  dispose = (): void => {
    this.#stopMeter();
    for (const id of [...this.#clips.keys()]) this.release(id);
    void this.#ctx?.close();
    this.#ctx = null;
    this.#master = null;
    this.#analyserL = null;
    this.#analyserR = null;
    this.#bufferL = null;
    this.#bufferR = null;
    this.#levels = { ...ZERO_LEVELS };
  };
}

export const playbackAudioBus = new PlaybackAudioBus();

export const linearToDb = (linear: number): number => {
  if (linear <= 0) return MIN_DB;
  return Math.max(MIN_DB, 20 * Math.log10(linear));
};

export const dbToMeterUnit = (db: number, floorDb = -36): number =>
  Math.max(0, Math.min(1, (db - floorDb) / (0 - floorDb)));

export const METER_FLOOR_DB = -36;
export const METER_MIN_DB = MIN_DB;

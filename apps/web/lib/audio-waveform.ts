import { ALL_FORMATS, AudioBufferSink, BlobSource, Input } from "mediabunny";

export type AudioWaveform = {
  peaks: Float32Array;
  samplesPerSecond: number;
};

const SAMPLES_PER_SECOND = 100;

export const analyzeAudioWaveform = async (file: File): Promise<AudioWaveform | undefined> => {
  if (!file.type.startsWith("audio/") && !file.type.startsWith("video/")) return undefined;
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return undefined;
    const firstTimestamp = await track.getFirstTimestamp();
    const duration = (await input.getDurationFromMetadata([track])) ?? (await input.computeDuration([track]));
    const peaks = new Float32Array(Math.max(1, Math.ceil(duration * SAMPLES_PER_SECOND)));
    const sink = new AudioBufferSink(track);
    for await (const chunk of sink.buffers(firstTimestamp, firstTimestamp + duration)) {
      const { buffer, timestamp } = chunk;
      for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
        const samples = buffer.getChannelData(channel);
        for (let sample = 0; sample < samples.length; sample += 1) {
          const time = timestamp - firstTimestamp + sample / buffer.sampleRate;
          const bucket = Math.min(peaks.length - 1, Math.max(0, Math.floor(time * SAMPLES_PER_SECOND)));
          peaks[bucket] = Math.max(peaks[bucket]!, Math.abs(samples[sample]!));
        }
      }
    }
    return { peaks, samplesPerSecond: SAMPLES_PER_SECOND };
  } catch {
    return undefined;
  } finally {
    input.dispose();
  }
};

// The microphone. The page opens it, the tuner in the shell listens: every piece of the signal
// goes there as 16-bit samples, one piece at a time, and comes back as what was heard in it.
import {errorText} from './api.js';

const PIECE_LIMIT = 48000;   // a second: more than that waiting means the shell fell behind, and the oldest goes

export class Microphone {
  /** `api` is the shell; `onHeard` gets every answer, `onLost` is told when the microphone goes away. */
  constructor(api, onHeard, onLost) {
    this.api = api;
    this.onHeard = onHeard;
    this.onLost = onLost;
    this.waiting = [];
    this.busy = false;
    this.session = 0;
  }

  get open() { return Boolean(this.stream); }

  async start() {
    if (this.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-microphone');
    const session = ++this.session;
    // A phone cleans up speech: echo, noise, level. A drum is none of that; the raw signal is wanted.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1},
      video: false,
    });
    if (session !== this.session) { stream.getTracks().forEach(track => track.stop()); return; }
    try {
      const context = new AudioContext({latencyHint: 'interactive'});
      this.context = context;
      await context.audioWorklet.addModule('worklet.js');
      const source = context.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(context, 'tap', {numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit'});
      node.port.onmessage = event => { if (session === this.session) this.take(event.data, context.sampleRate); };
      source.connect(node);
      if (context.state === 'suspended') await context.resume();
      this.stream = stream;
      this.node = node;
      this.source = source;
      stream.getAudioTracks().forEach(track => track.addEventListener('ended', () => { if (session === this.session) { this.stop(); this.onLost?.(); } }));
    } catch (error) {
      stream.getTracks().forEach(track => track.stop());
      this.context?.close().catch(() => {});
      this.context = null;
      throw error;
    }
  }

  stop() {
    this.session++;
    this.stream?.getTracks().forEach(track => track.stop());
    try { this.source?.disconnect(); } catch {}
    if (this.node) this.node.port.onmessage = null;
    this.context?.close().catch(() => {});
    this.stream = this.node = this.source = this.context = null;
    this.waiting = [];
  }

  take(piece, rate) {
    this.waiting.push(piece);
    this.rate = rate;
    this.pump();
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.waiting.length && this.stream) {
        const session = this.session;
        let pieces = this.waiting;
        this.waiting = [];
        let length = pieces.reduce((sum, piece) => sum + piece.length, 0);
        while (length > PIECE_LIMIT && pieces.length > 1) length -= pieces.shift().length;
        const heard = await this.api.feed(encode(pieces, length), this.rate);
        if (session === this.session) this.onHeard(heard);
      }
    } catch (error) {
      console.error('feed:', errorText(error));
    } finally {
      this.busy = false;
    }
  }
}

/** The pieces as 16-bit samples, little-endian, in base64. */
function encode(pieces, length) {
  const samples = new Int16Array(length);
  let at = 0;
  for (const piece of pieces) {
    for (let i = 0; i < piece.length; i++) {
      const value = Math.max(-1, Math.min(1, piece[i]));
      samples[at++] = value < 0 ? value * 32768 : value * 32767;
    }
  }
  const bytes = new Uint8Array(samples.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(text);
}

// Runs on the audio thread: gathers the microphone signal into pieces of 2048 samples (a
// twentieth of a second, give or take) and posts them to the page, which hands them to the tuner.
class Tap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.piece = new Float32Array(2048);
    this.fill = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    let offset = 0;
    while (offset < channel.length) {
      const count = Math.min(channel.length - offset, this.piece.length - this.fill);
      this.piece.set(channel.subarray(offset, offset + count), this.fill);
      this.fill += count;
      offset += count;
      if (this.fill === this.piece.length) {
        this.port.postMessage(this.piece.slice());
        this.fill = 0;
      }
    }
    return true;
  }
}

registerProcessor('tap', Tap);

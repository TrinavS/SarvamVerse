// Turns the microphone's sound into 16 kHz, 16-bit mono in chunks of about 100 ms.
class Pcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / 16000;
    this.sum = 0;
    this.count = 0;
    this.due = this.step;
    this.seen = 0;
    this.out = new Int16Array(1600);
    this.length = 0;
  }
  process([input]) {
    const channels = input.length;
    for (let i = 0; channels && i < input[0].length; i++) {
      let sample = 0;
      for (const channel of input) sample += channel[i] / channels;
      this.sum += sample;
      this.count++;
      if (++this.seen < this.due) continue;
      this.due += this.step;
      this.out[this.length++] = Math.max(-1, Math.min(1, this.sum / this.count)) * 32767;
      this.sum = this.count = 0;
      if (this.length === this.out.length) {
        this.port.postMessage(this.out.buffer.slice(0));
        this.length = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm", Pcm);

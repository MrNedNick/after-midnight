// Slow, detuned chords under a filtered bed of wheel noise. No audio until opt-in.
export class Ambience {
  private ctx?: AudioContext
  private volume?: GainNode
  private timer = 0
  private step = 0
  private chord = () => {}
  on = false
  toggle() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      const gain = (this.volume = ctx.createGain())
      gain.gain.value = 0
      gain.connect(ctx.destination)
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
      const samples = buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() - 0.5
      const loop = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter()
      loop.buffer = buffer
      loop.loop = true
      filter.frequency.value = 310
      loop.connect(filter).connect(gain)
      loop.start()
      this.chord = () => {
        if (!this.on || document.hidden) return
        const base = [146.83, 110, 130.81, 98][this.step++ % 4]
        for (const mult of [1, 1.501, 2.002, 3, 4.49]) {
          const osc = ctx.createOscillator(),
            v = ctx.createGain()
          osc.frequency.value = base * mult
          const t = ctx.currentTime + Math.random() * 1.7
          v.gain.setValueAtTime(0, t)
          v.gain.linearRampToValueAtTime(0.052 / mult, t + 2)
          v.gain.exponentialRampToValueAtTime(0.0001, t + 12)
          osc.connect(v).connect(gain)
          osc.start(t)
          osc.stop(t + 12.1)
        }
      }
      window.setInterval(this.chord, 6400)
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) void ctx.suspend()
        else if (this.on) void ctx.resume()
      })
    }
    const ctx = this.ctx
    this.on = !this.on
    clearTimeout(this.timer)
    if (this.on) {
      void ctx.resume()
      this.chord()
    } else this.timer = window.setTimeout(() => void ctx.suspend(), 850)
    this.volume!.gain.setTargetAtTime(this.on ? 0.62 : 0, ctx.currentTime, 0.14)
    return this.on
  }
}

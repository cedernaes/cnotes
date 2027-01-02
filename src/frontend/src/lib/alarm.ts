let audio: AudioContext | null = null

/** Lets the alarm sound later. Browsers only allow it from a tap or a key press. */
export function unlockAlarm() {
  try {
    audio ??= new AudioContext()
    void audio.resume().catch(() => undefined)
  } catch {
    // No sound here. The timer still shows that it's done.
  }
}

/** Two short beeps, and a buzz on phones that can. */
export function beep() {
  navigator.vibrate?.([200, 100, 200])
  if (audio?.state !== "running") return
  for (const delay of [0, 0.25]) {
    const at = audio.currentTime + delay
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.frequency.value = 880
    volume.gain.setValueAtTime(0.4, at)
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.2)
    tone.connect(volume).connect(audio.destination)
    tone.start(at)
    tone.stop(at + 0.2)
  }
}

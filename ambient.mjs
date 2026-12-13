// Eight slow chord changes. Each phrase ends with a few seconds of space.
const phrases = [
  [[43, 50, 59, 66], [[.6, 74], [2.4, 69], [5.7, 71]]],
  [[42, 49, 57, 62], [[1.2, 66], [5.4, 64]]],
  [[40, 47, 55, 62], [[.5, 71], [3.2, 74], [4.7, 76]]],
  [[45, 52, 59, 62], [[2.8, 69], [6.6, 64]]],
  [[47, 54, 57, 62], [[.9, 66], [2.6, 73], [5.4, 74]]],
  [[43, 50, 57, 59], [[1.6, 76], [3.8, 74], [6.1, 69]]],
  [[45, 52, 59, 64], [[.2, 71], [3.6, 64]]],
  [[38, 45, 54, 61], [[1.2, 69], [3.1, 66], [5.3, 62]]],
]

const span = 10
const frequency = key => 440 * 2 ** ((key - 69) / 12)

// Render the previous phrase once before the loop to keep sustained notes
// continuous through the seam. The audio clock also runs in background tabs.
async function score() {
  const rate = 24000
  const ctx = new OfflineAudioContext(2, (phrases.length + 1) * span * rate, rate)
  const keys = ctx.createPeriodicWave([0, 0, 0, 0, 0], [0, 1, .29, .08, .04])
  const pad = ctx.createPeriodicWave([0, 0, 0, 0], [0, 1, .16, .06])

  function tone(voice, time, key, level, pan, cents = 0) {
    const osc = ctx.createOscillator()
    osc.setPeriodicWave(voice)
    osc.frequency.value = frequency(key)
    osc.detune.value = cents
    const volume = ctx.createGain()
    const env = volume.gain
    env.setValueAtTime(0, time)
    if (voice === keys) {
      env.linearRampToValueAtTime(level, time + .047)
      env.exponentialRampToValueAtTime(.00001, time + 6)
    } else {
      env.linearRampToValueAtTime(level, time + 3.5)
      env.linearRampToValueAtTime(level * .85, time + 9.2)
      env.linearRampToValueAtTime(0, time + 14)
    }
    const position = ctx.createStereoPanner()
    position.pan.value = pan
    osc.connect(volume).connect(position).connect(ctx.destination)
    osc.start(time)
    osc.stop(time + (voice === keys ? 6 : 14))
  }

  const sequence = [phrases.at(-1), ...phrases]
  sequence.forEach(([chord, melody], n) => {
    const start = n * span
    chord.forEach((key, i) => {
      for (const side of [-1, 1]) {
        tone(pad, start + i * .16, key, .018 - i * .002, side * .64, side * (2 + i * .7))
      }
    })
    melody.forEach(([offset, key], i) => {
      tone(keys, start + offset, key, .082 - i * .009, i % 2 ? .24 : -.24)
    })
  })
  return ctx.startRendering()
}

function reverb(ctx) {
  const impulse = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate)
  for (let side = 0; side < 2; side++) {
    const samples = impulse.getChannelData(side)
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3
    }
  }
  const room = ctx.createConvolver()
  room.buffer = impulse
  return room
}

let session
let recording

async function play({ ctx, out }) {
  await ctx.resume()
  if (ctx !== session?.ctx) return
  recording ??= score()
  const buffer = await recording
  if (ctx !== session?.ctx) return
  const music = ctx.createBufferSource()
  music.buffer = buffer
  music.loop = true
  music.loopStart = span
  music.loopEnd = buffer.duration
  const wet = ctx.createGain()
  wet.gain.value = .42
  music.connect(reverb(ctx)).connect(wet).connect(out)
  music.connect(out)
  out.connect(ctx.destination)
  out.gain.setValueAtTime(0, ctx.currentTime)
  out.gain.linearRampToValueAtTime(.75, ctx.currentTime + 1.4)
  music.start(ctx.currentTime, span)
}

export async function startAmbient() {
  if (session) return session.ready
  const ctx = new AudioContext()
  session = { ctx, out: ctx.createGain() }
  session.ready = play(session).catch(error => {
    if (ctx !== session?.ctx) return
    recording = undefined
    stopAmbient()
    throw error
  })
  return session.ready
}

export function stopAmbient() {
  if (!session) return
  const { ctx, out } = session
  session = undefined
  const level = out.gain.value
  out.gain.cancelScheduledValues(ctx.currentTime)
  out.gain.setValueAtTime(level, ctx.currentTime)
  out.gain.setTargetAtTime(0, ctx.currentTime, .07)
  setTimeout(() => ctx.close().catch(() => {}), 470)
}

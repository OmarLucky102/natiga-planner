/*
 * The sounds of the app, worked out as samples, so there are no files to load. Each takes the samples in a second and
 * a source of chance, and is as loud at its loudest as the others: how loud each is played is in `sounds.ts`.
 */
type Chance = () => number;
export type Shape = (rate: number, chance?: Chance) => Float32Array<ArrayBuffer>;

function render(rate: number, seconds: number, sampleAt: (time: number, index: number) => number): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(Math.floor(rate * seconds));
  for (let index = 0; index < samples.length; index++) samples[index] = sampleAt(index / rate, index);
  const loudest = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
  // The last moment always fades, or the end would be a click.
  const fade = rate * 0.01;
  return samples.map((sample, index) => (sample / (loudest || 1)) * Math.min(1, (samples.length - 1 - index) / fade));
}

/** Noise without its low rumble, and without what is above `ceiling(time)`, where paper has little and air hisses. */
function paper(rate: number, chance: Chance, ceiling: (time: number) => number) {
  let [before, soft, softer] = [0, 0, 0];
  return (time: number) => {
    const noise = chance() * 2 - 1;
    const crisp = noise - 0.75 * before;
    before = noise;
    const dull = 1 - Math.exp((-2 * Math.PI * Math.min(ceiling(time), rate / 4)) / rate);
    soft += dull * (crisp - soft);
    softer += dull * (soft - softer);
    return softer;
  };
}

/** Rises at once at `start` and dies away; `length` is how long until it is about a third as loud. */
const struck = (time: number, start: number, length: number) =>
  time < start ? 0 : Math.min(1, (time - start) / 0.002) * Math.exp(-(time - start) / length);
/** Swells and fades between two moments. */
const swell = (time: number, from: number, to: number) => (time <= from || time >= to ? 0 : Math.sin((Math.PI * (time - from)) / (to - from)) ** 2);
const tone = (time: number, pitch: number) => Math.sin(2 * Math.PI * pitch * time);
const bell = (time: number, start: number, pitch: number, length: number) =>
  struck(time, start, length) * (tone(time - start, pitch) + 0.3 * tone(time - start, pitch * 2) * struck(time, start, length / 3));

/** Paper being torn: fibres that snap one after another over a quiet hiss, thickest in the middle. */
export const tear: Shape = (rate, chance = Math.random) => {
  const seconds = 0.42;
  const noise = paper(rate, chance, () => 4500);
  let [snap, fade] = [0, 0];
  return render(rate, seconds, (time) => {
    const pull = Math.sin(Math.PI * (time / seconds) ** 0.7) ** 0.8;
    if (chance() < (120 + 700 * pull) / rate) {
      snap = 0.25 + 0.75 * chance() ** 2;
      fade = Math.exp(-1 / (rate * (0.0008 + 0.004 * chance())));
    }
    snap *= fade;
    return noise(time) * (snap + 0.07) * pull;
  });
};

/** A piece pressed onto the page, and a finger that smooths it down. */
export const stick: Shape = (rate, chance = Math.random) => {
  const noise = paper(rate, chance, (time) => (time < 0.1 ? 3000 : 1800));
  return render(rate, 0.36, (time) =>
    0.8 * struck(time, 0, 0.035) * tone(time, 150 - 200 * Math.min(time, 0.25)) + noise(time) * (1.6 * struck(time, 0, 0.014) + 0.8 * swell(time, 0.1, 0.35)));
};

/** A page that is turned: it slides up, bends, and falls flat on the other side. */
export const flip: Shape = (rate, chance = Math.random) => {
  const noise = paper(rate, chance, (time) => 1200 + 3600 * swell(time, 0, 0.42));
  return render(rate, 0.52, (time) => {
    const flutter = 0.75 + 0.25 * tone(time, 34);
    return noise(time) * (flutter * swell(time, 0, 0.38) + 1.1 * struck(time, 0.36, 0.03)) + 0.12 * struck(time, 0.36, 0.03) * tone(time, 110);
  });
};

/** The two strokes of a check mark, and two notes going up. */
export const done: Shape = (rate, chance = Math.random) => {
  const noise = paper(rate, chance, () => 3500);
  return render(rate, 0.8, (time) =>
    noise(time) * 0.5 * (swell(time, 0, 0.06) + swell(time, 0.07, 0.17)) + 0.4 * bell(time, 0.12, 659.26, 0.13) + 0.5 * bell(time, 0.22, 987.77, 0.19));
};

/** When each tick of `hour` falls: the wait between them shrinks from a third of a second to a twentieth. */
export function tickTimes(): number[] {
  const times: number[] = [];
  let at = 0;
  for (let wait = 0.34; wait > 0.05; wait *= 0.88) {
    times.push(at);
    at += wait;
  }
  return times;
}

/** A clock that ticks faster and faster, until it rings. */
export const hour: Shape = (rate, chance = Math.random) => {
  const ticks = tickTimes();
  const ring = (ticks.at(-1) ?? 0) + 0.08;
  const noise = paper(rate, chance, () => 5000);
  let next = 0;
  return render(rate, ring + 1.1, (time) => {
    while (next < ticks.length - 1 && time >= (ticks[next + 1] ?? 0)) next++;
    const start = ticks[next] ?? 0;
    const louder = 0.35 + 0.45 * (next / ticks.length);
    // Tick and tock.
    const tick = struck(time, start, 0.007) * (tone(time - start, next % 2 ? 1500 : 2000) + noise(time));
    return louder * tick + 0.6 * bell(time, ring, 1318.51, 0.25) + 0.6 * bell(time, ring + 0.16, 1318.51, 0.3);
  });
};

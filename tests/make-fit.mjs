// make-fit.mjs - v1.36.0: writes a FIT file shaped like Cameron's Dec 17 interval run (a lap per workout step, with
// positions and records the job must not keep) to stdout, for runs-test.py's stand-in Garmin. Uses Garmin's own FIT SDK:
// FITSDK=/path/to/@garmin/fitsdk/src/index.js, or `npm i --no-save @garmin/fitsdk` next to the tests.
const { Encoder, Profile } = await import(process.env.FITSDK || '@garmin/fitsdk');
const start = new Date('2026-12-17T21:52:33Z');
const laps = [
  ['warmup', 253.0, 804.67, 140, 155, 0], ['active', 120, 434.0, 160, 172, 2], ['recovery', 120, 165, 150, 168, 3],
  ['active', 120, 444.0, 166, 177, 2], ['recovery', 120, 166, 151, 169, 3], ['active', 120, 437.0, 168, 179, 2],
  ['recovery', 120, 162, 152, 170, 3], ['active', 120, 448.0, 171, 183, 2], ['recovery', 120, 164, 153, 172, 3],
  ['active', 120, 436.5, 173, 185, 2], ['cooldown', 412.7, 883.05, 150, 176, 4], ['active', 30.6, 60, 140, 150, null]
];
const enc = new Encoder();
enc.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'garmin', product: 0, timeCreated: start, serialNumber: 1234 });
let t = start.getTime();
laps.forEach(([intensity, sec, m, hr, mx, step], i) => {
  const st = new Date(t);
  t += sec * 1000;
  enc.onMesg(Profile.MesgNum.RECORD, { timestamp: st, positionLat: 476000000, positionLong: -1250000000, heartRate: hr, distance: 0 });
  const lap = { messageIndex: i, timestamp: new Date(t), startTime: st, totalElapsedTime: sec, totalTimerTime: sec, totalDistance: m,
    enhancedAvgSpeed: m / sec, avgHeartRate: hr, maxHeartRate: mx, intensity, event: 'lap', eventType: 'stop', startPositionLat: 476000000, startPositionLong: -1250000000 };
  if (step !== null) lap.wktStepIndex = step;
  enc.onMesg(Profile.MesgNum.LAP, lap);
});
enc.onMesg(Profile.MesgNum.SESSION, { messageIndex: 0, timestamp: new Date(t), startTime: start, totalElapsedTime: (t - start.getTime()) / 1000, totalTimerTime: (t - start.getTime()) / 1000, sport: 'running', numLaps: laps.length, firstLapIndex: 0 });
enc.onMesg(Profile.MesgNum.ACTIVITY, { timestamp: new Date(t), numSessions: 1, type: 'manual', event: 'activity', eventType: 'stop' });
process.stdout.write(enc.close());

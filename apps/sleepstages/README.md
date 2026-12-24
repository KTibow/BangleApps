# Sleep Stages

Shows when you fell asleep and woke up, how long you slept, your light, deep and REM sleep, and your resting heart rate (the lowest half-hour average), all on your watch.

![](screenshot_night.png)

## Using it

1. When you go to bed, open the app and tap `Start recording`. Wear the watch snugly. The backlight stays off, so the display won't light up the room.
2. In the morning, press the button and tap `Yes`, or put the watch on its charger. It can then take a minute to work out the night.
3. Your last 30 nights are in the menu. While looking at one, swipe to see the night before or after.

If an alarm goes off or you leave the app, recording stops, and everything up to then is kept. Open the app again and choose `Finish` to see the night, or `Carry on recording` if you're going back to sleep. A new recording replaces an unfinished one. Recordings can be up to 16 hours long.

The heart rate sensor is on all night. A similar recorder used 12–15% of the battery a night, but this app hasn't been measured yet.

## How it works

The pictures follow one night from a sleep lab, where an expert labelled every 30 seconds from brain waves. The app worked from heartbeats alone and agreed with the expert 69% of the time, which is typical for people it wasn't trained on.

### 1. Finding heartbeats

![The light sensor's signal, and the heartbeats found in it](how_beats.png)

The heart rate sensor measures how much light your wrist reflects, 25 times a second. Readings are resampled to even 40 ms steps, then a band-pass filter keeps the heartbeat (0.65–3.6 Hz) and flips it, as more blood means less light. A smooth curve over each peak places the beat between readings. Gaps more than 25% off from their neighbours are thrown out.

### 2. Measuring heart rate swings

![Heart rate over four minutes of deep sleep and of REM sleep](how_swings.png)

In deep sleep, heart rate is steady, with a ripple from breathing. In REM it wanders. To measure that, a Fourier transform sorts the last four minutes of swings by how long they take. Every 30 seconds, the app saves 14 bytes:

| Signal | What's saved |
|---|---|
| Heart rate | average, spread, how many beats were found |
| From one beat to the next | average change, how many changes were over 50 ms |
| Swings in heart rate | size of the 2–8, 8–25, 10–50 and 50–125 second ones |
| Breathing | rate, how regular it is |
| Movement | how much the watch moved, how fidgety that was, how far it turned |

### 3. Normalizing

![Twelve heart signals over a night, next to the stages the lab found](how_night.png)

In the morning, those become 12 heart signals, normalized to the night.

### 4. Scoring

![The signals around one minute, multiplied by each model's weights](how_model.png)

The deep and REM models are each a grid of weights: `DEEP` and `REM` in [`app.js`](app.js), 49 numbers each (12 signals × 4 time spans, plus a bias). A minute's score is the 25 minutes around it times the grid, added up. Each row of the grid runs as a filter, using Espruino's built-in convolution.

REM scores have their three-hour average subtracted, because heart signals drift through the night. On the test nights, that cut the average error in REM time from 35 minutes to 24.

### 5. Picking stages

![Deep and REM scores over the night, and the stages the app and the lab got from them](how_path.png)

The Viterbi algorithm finds the best-scoring path through the night, where each switch costs 3 points. Here it missed two REM periods.

### Awake or asleep

A third model, `WAKE`, works the same way on movement. Sleep starts with the first 20 minutes without waking. The lab nights have no movement data, so the pictures use the lab's start and end of sleep.

### Training

The stage models are logistic regressions trained on 83 nights of the [Haaglanden Medisch Centrum sleep staging database](https://physionet.org/content/hmc-sleep-staging/1.1/). Its ECG was turned into a simulated light sensor signal and run through the app's own code. The wake model comes from 30 nights of [Apple Watch recordings by Walch et al.](https://physionet.org/content/sleep-accel/1.0.0/)

## What matters

Each row retrains the models without a part, and tests them on people they weren't trained on. REM and Deep are AUC (0.5 is guessing), and Agreement is Cohen's kappa (0 is guessing).

| Left out | REM | Deep | Agreement |
|---|---|---|---|
| Nothing | 0.93 | 0.91 | 0.48 |
| Swings longer than 8 seconds | 0.91 | 0.90 | 0.44 |
| Everything but the 50–125 second swings | 0.87 | 0.90 | 0.42 |
| Breathing | 0.91 | 0.91 | 0.46 |
| Beat to beat changes and spread | 0.92 | 0.91 | 0.48 |
| Average heart rate | 0.93 | 0.91 | 0.49 |
| The minutes before and after | 0.83 | 0.78 | 0.30 |
| Comparing to the night itself, and REM to the 3 hours around | 0.92 | 0.91 | 0.43 |
| Even 40 ms steps and the smooth curve | 0.88 | 0.89 | 0.42 |
| Just the smooth curve | 0.93 | 0.91 | 0.46 |
| Exact beats (heart rate averaged over 5 seconds) | 0.90 | 0.91 | 0.43 |

* The minutes around matter most, then the long swings.
* Average heart rate and beat to beat changes add nothing the swings don't have.
* The cost of switching doesn't change accuracy, but takes the chart from 35 changes a night to 12. The experts had 26.
* Small neural networks and decision trees did no better.
* For awake or asleep, judging each 30 seconds alone drops the AUC from 0.93 to 0.79. Heart rate doesn't help.

## Speed and memory

Timed in Espruino 2v29 on a PC and scaled by [its speed test](https://www.espruino.com/Performance), not yet timed on a watch:

| Work | How often | Time |
|---|---|---|
| One light reading: filter it, look for a beat | 24 a second | 3 ms |
| One accelerometer reading | 12 a second | 3 ms |
| Turning 30 seconds into 14 bytes | every 30 seconds | 0.15–0.2 s |
| Scoring 8 hours of sleep | once | 25 s |

That's about an eighth of the processor's time while recording. The 30 second work is split into 6 steps, because the watch loses sensor readings while JavaScript is busy.

Recording takes about 2,000 of the 12,000 blocks of memory, and scoring 8 hours up to 4,000. A night's recording is under 27 KB.

## Why light, deep and REM

They're what experts label, so the app can be tested. Light is N1 and N2 together, because N1 can't be picked out from heartbeats: when the model called N1, it was right 33% of the time (14% by chance).

This model can't give a depth curve. The app's deep score follows the strength of slow brain waves over the whole night (correlation 0.49, against 0.63 for the expert's own deep label), but hardly within light sleep (0.16).

## How accurate it is

Tested on nights the models hadn't seen, 48 for stages and 30 for falling asleep and waking:

| Result | How close it was |
|---|---|
| Fell asleep | within 5 minutes on half the nights, within 16 on nine in ten |
| Woke up | within 2 minutes on half the nights, within 25 on nine in ten |
| Total sleep | off by 21 minutes on average |
| Light, deep or REM | same as the expert's label 69% of the time |
| Deep sleep | off by 32 minutes on average |
| REM sleep | off by 24 minutes on average |

* The stage nights used a simulated sensor signal, so real nights will probably be a bit worse.
* Lying awake but still looks like sleep.
* The stages won't mean much with an irregular heart rhythm, such as atrial fibrillation.
* It's not a medical device.

## Other sleep apps

| Question | [Sleep Log](https://banglejs.com/apps/?id=sleeplog) | Sleep Stages |
|---|---|---|
| When does it run? | all the time, in the background | from when you start it at bedtime |
| What does it look at? | total movement or heart rate for each 10 minutes | every heartbeat, and movement every 30 seconds |
| What's deep sleep? | movement or heart rate under a limit you can tune | what looks most like deep sleep in a lab |
| Does it find REM? | no | yes |
| What does it cost? | very little, as the watch already measures movement | the heart rate sensor, all night |
| What does it keep? | everything, with a web page and CSV files | the last 30 nights |
| Does it work with other apps? | yes, such as Gadgetbridge, Sleep Summary and smart alarms | no |

[SleepPhaseAlarm](https://banglejs.com/apps/?id=sleepphasealarm) wakes you at a good moment before your alarm. Sleep Stages doesn't have an alarm, but works with the normal ones.

## Creator

[KTibow](https://github.com/KTibow)

# Sleep Stages

Shows when you fell asleep and woke up, how long you slept, your light, deep and REM sleep, and your resting heart rate (the lowest half-hour average), all on your watch.

![](screenshot_night.png)

## Using it

1. When you go to bed, open the app and tap `Start recording`. Wear the watch snugly. The backlight stays off, so the display won't light up the room.
2. In the morning, press the button and tap `Yes`, or put the watch on its charger. It can then take half a minute to work out the night.
3. Your last 30 nights are in the menu. While looking at one, swipe to see the night before or after.

If an alarm goes off or you leave the app, recording stops, and everything up to then is kept. Open the app again and choose `Finish` to see the night, or `Carry on recording` if you're going back to sleep. A new recording replaces an unfinished one. Recordings can be up to 16 hours long.

The heart rate sensor is on all night. A similar recorder used 12–15% of the battery a night, but this app hasn't been measured yet.

## How it works

The pictures follow one night from a sleep lab, where an expert labelled every 30 seconds from brain waves. The app worked from heartbeats alone and agreed with the expert 68% of the time, which is typical.

### 1. Finding heartbeats

![The light sensor's signal, and the heartbeats found in it](how_beats.png)

The heart rate sensor measures how much light your wrist reflects, 25 times a second. Readings are resampled to even 40 ms steps, then a band-pass filter keeps the heartbeat (0.65–3.6 Hz) and flips it, as more blood means less light. A smooth curve over each peak places the beat between readings. Gaps more than 25% off from their neighbours are thrown out.

### 2. Measuring heart rate swings

![Heart rate over four minutes of deep sleep and of REM sleep](how_swings.png)

In deep sleep, heart rate is steady, with a ripple from breathing. In REM it wanders. To measure that, a Fourier transform sorts the last four minutes of swings by how long they take. Every 30 seconds, the app saves 8 bytes:

| Signal | What's saved |
|---|---|
| Swings in heart rate | size of the 50–125 second ones, size of the 10–50 second ones, how the 8–25 second ones compare to the 2–8 second ones |
| Rates | heart rate, breathing rate |
| Movement | standard deviation of acceleration (movement), geometric mean of the standard deviations of its six 5 second pieces (fidgeting), how far the watch turned |

Scoring uses the first two sizes, the rates and the fidgeting. Rolling over once only raises one of the six pieces, so fidgeting stays high only while you keep moving.

### 3. Normalizing

![Three heart signals over a night, next to the stages the lab found](how_night.png)

Everyone's heart swings by different amounts. So in the morning, each signal is turned into how far it is from its average for the night, in standard deviations. Fidgeting is counted from what the accelerometer reads when still.

### 4. Finding awake

![Fidgeting over a night, and when the app and the lab said awake](how_awake.png)

**Awake:** fidgeting, averaged over 4 minutes or so on each side, is 17% above still. Five minutes without a pulse also counts, as nobody's wearing the watch.

Sleep starts with the first 20 minutes without waking, and ends with the last.

### 5. Finding deep and REM

![The deep and REM rules over a night, and the stages the app and the lab got](how_stages.png)

**Deep:** the 50–125 second swings, averaged over the last 8 minutes or so, are at least 0.45 standard deviations below the night's average.

**REM:** the REM score is at least 0.45. That's the 50–125 second swings, minus half the 10–50 second swings, plus the change in breathing rate, averaged over 8 minutes or so on each side. In REM, the slow swings grow more than the quick ones, and breathing is uneven.

**Light:** everything else.

If a stage lasts under 3 minutes, it's given to the stage before. This night used the lab's start and end of sleep.

### Tuning

There are no trained weights. The rules were tuned on 83 nights of the [Haaglanden Medisch Centrum sleep staging database](https://physionet.org/content/hmc-sleep-staging/1.1/). Its ECG was turned into a simulated light sensor signal and run through the app's own code. The awake rule comes from 30 nights of [Apple Watch recordings by Walch et al.](https://physionet.org/content/sleep-accel/1.0.0/)

## What matters

Each row takes a part away, tunes the two 0.45s again, and scores nights it wasn't tuned on. REM and Deep are AUC (0.5 is guessing), Agreement is Cohen's kappa (0 is guessing), and all are averages over the 83 nights.

| Left out | REM | Deep | Agreement |
|---|---|---|---|
| Nothing | 0.88 | 0.90 | 0.46 |
| 50–125 second swings (deep then uses the 10–50 second ones) | 0.76 | 0.81 | 0.33 |
| 10–50 second swings | 0.86 | 0.90 | 0.42 |
| Change in breathing rate | 0.86 | 0.90 | 0.43 |
| The minutes before and after | 0.72 | 0.76 | 0.23 |
| Comparing to the night itself | 0.88 | 0.90 | 0.36 |
| Even 40 ms steps and the smooth curve over each beat | 0.83 | 0.88 | 0.40 |
| Just the smooth curve | 0.88 | 0.90 | 0.45 |
| Exact beats (heart rate averaged over 5 seconds) | 0.82 | 0.90 | 0.41 |

* The minutes around matter most.
* An earlier version had 22 trained weights. These rules are as accurate.
* Decision trees with about 200 inputs agree with the lab 71% of the time, and these rules 69%. So there's little left to gain from these signals.
* Giving short stages to the one before doesn't change accuracy, but takes the chart from 24 changes a night to 18.
* For awake or asleep, judging each 30 seconds alone drops the AUC from 0.91 to 0.71. Decision trees and heart rate barely help.

## Speed and memory

Timed in Espruino 2v29 on a PC and scaled by [its speed test](https://www.espruino.com/Performance), not yet timed on a watch:

| Work | How often | Time |
|---|---|---|
| One light reading: filter it, look for a beat | 24 a second | 3 ms |
| One accelerometer reading | 12 a second | 1 ms |
| Turning 30 seconds into 8 bytes | every 30 seconds | 0.15 s |
| Scoring 8 hours of sleep | once | 5 s |

That's about a tenth of the processor's time while recording. The 30 second work is split into 6 steps, because the watch loses sensor readings while JavaScript is busy.

Recording takes about 1,800 of the 12,000 blocks of memory, and scoring 8 hours up to 3,800. A night's recording is 15 KB.

## Why light, deep and REM

They're what experts label, so the app can be tested. Light is N1 and N2 together, because N1 can't be picked out from heartbeats: when decision trees called N1, they were right 49% of the time (23% by chance).

## How accurate it is

Stages were tested on 48 nights that weren't used for tuning. Falling asleep and waking were tested on the 30 nights the awake rule was tuned on.

| Result | How close it was |
|---|---|
| Fell asleep | within 4 minutes on half the nights, within 13 on nine in ten |
| Woke up | within 2 minutes on half the nights, within 13 on nine in ten |
| Total sleep | off by 17 minutes on average |
| Light, deep or REM | same as the expert's label 68% of the time |
| Deep sleep | off by 31 minutes on average |
| REM sleep | off by 30 minutes on average |

* On these 48 nights, the app found 54 minutes of REM on average, and the lab found 75. On the 83 tuning nights, it was 68 and 67.
* The app changed stage 19 times a night, and the lab 25. A third of the app's changes were in the lab's chart too, within 3 minutes. By chance it'd be a tenth.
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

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

The pictures follow one night from a sleep lab, where an expert labelled every 30 seconds from brain waves. The app worked from heartbeats alone and agreed with the expert 69% of the time, which is typical for people it wasn't trained on.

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
| Movement | how much the watch moved, how fidgety that was, how far it turned |

### 3. Normalizing

![Five heart signals over a night, next to the stages the lab found](how_night.png)

In the morning, the three swings, the change in breathing rate and the change in heart rate are normalized to the night. Movement is counted from what the accelerometer reads when still.

### 4. Scoring

![The signals around a moment of deep sleep, of REM and awake, multiplied by each model's weights](how_model.png)

The deep, REM and awake models are each a grid of weights: `DEEP`, `REM` and `WAKE` in [`app.js`](app.js). Deep and REM look at heart signals, and awake looks at movement (this night doesn't have any, so that one's from another lab). A score is the minutes around it times the grid, added up, plus a bias. Deep only looks back, because what comes after didn't help it, and REM's grid is symmetrical. Each row of the grid runs as a filter, using Espruino's built-in convolution.

REM scores have their three-hour average subtracted, because heart signals drift through the night. On the training nights, that cut the average error in REM time from 32 minutes to 27, scoring each night with a model that hadn't seen it.

### 5. Picking stages

![Deep and REM scores over the night, and the stages the app and the lab got from them](how_path.png)

Sleep starts with the first 20 minutes without waking, and ends with the last. In between, a high awake score counts as awake. For the rest, the Viterbi algorithm finds the best-scoring path through light, deep and REM, where each switch costs 3 points. This night used the lab's start and end of sleep. The app found three of the four REM periods, but missed the last one and called REM at 5 hours, where the lab saw light sleep and waking up.

### Training

The stage models are logistic regressions trained on 83 nights of the [Haaglanden Medisch Centrum sleep staging database](https://physionet.org/content/hmc-sleep-staging/1.1/). Its ECG was turned into a simulated light sensor signal and run through the app's own code. The wake model comes from 30 nights of [Apple Watch recordings by Walch et al.](https://physionet.org/content/sleep-accel/1.0.0/)

## What matters

Each row retrains the models without a part, and tests them on people they weren't trained on. REM and Deep are AUC (0.5 is guessing), and Agreement is Cohen's kappa (0 is guessing).

| Left out | REM | Deep | Agreement |
|---|---|---|---|
| Nothing | 0.92 | 0.92 | 0.46 |
| 50–125 second swings | 0.90 | 0.90 | 0.44 |
| 10–50 second swings | 0.89 | 0.92 | 0.44 |
| 8–25 against 2–8 second swings | 0.92 | 0.92 | 0.46 |
| Change in breathing rate | 0.90 | 0.91 | 0.43 |
| Change in heart rate | 0.92 | 0.92 | 0.46 |
| The minutes before and after | 0.80 | 0.78 | 0.28 |
| Comparing to the night itself, and REM to the 3 hours around | 0.91 | 0.91 | 0.42 |
| The smooth curve over each beat | 0.91 | 0.91 | 0.45 |

* The minutes around matter most.
* The cost of switching doesn't change accuracy, but takes the chart from 33 changes a night to 11. The experts had 26.
* Small neural networks and decision trees did no better.
* For awake or asleep, judging each 30 seconds alone drops the AUC from 0.93 to 0.79. Heart rate doesn't help.

## Speed and memory

Timed in Espruino 2v29 on a PC and scaled by [its speed test](https://www.espruino.com/Performance), not yet timed on a watch:

| Work | How often | Time |
|---|---|---|
| One light reading: filter it, look for a beat | 24 a second | 3 ms |
| One accelerometer reading | 12 a second | 3 ms |
| Turning 30 seconds into 8 bytes | every 30 seconds | 0.15 s |
| Scoring 8 hours of sleep | once | 13 s |

That's about an eighth of the processor's time while recording. The 30 second work is split into 6 steps, because the watch loses sensor readings while JavaScript is busy.

Recording takes about 1,800 of the 12,000 blocks of memory, and scoring 8 hours up to 4,200. A night's recording is 15 KB.

## Why light, deep and REM

They're what experts label, so the app can be tested. Light is N1 and N2 together, because N1 can't be picked out from heartbeats: when the model called N1, it was right 33% of the time (14% by chance).

## How accurate it is

Tested on nights the models hadn't seen, 48 for stages and 30 for falling asleep and waking:

| Result | How close it was |
|---|---|
| Fell asleep | within 5 minutes on half the nights, within 16 on nine in ten |
| Woke up | within 2 minutes on half the nights, within 25 on nine in ten |
| Total sleep | off by 21 minutes on average |
| Light, deep or REM | same as the expert's label 69% of the time |
| Deep sleep | off by 32 minutes on average |
| REM sleep | off by 27 minutes on average |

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

# Sleep Stages

Shows when you fell asleep and woke up, how long you slept, your light, deep and REM sleep, and your resting heart rate, all on your watch.

![](screenshot_night.png)

## Using it

1. When you go to bed, open the app and tap `Start recording`. Wear the watch snugly. The backlight stays off, so the display won't light up the room.
2. In the morning, press the button and tap `Yes`, or put the watch on its charger. It can then take a minute to work out the night.
3. Your last 30 nights are in the menu. While looking at one, swipe to see the night before or after.

If an alarm goes off or you leave the app, recording stops, and everything up to then is kept. Open the app again and choose `Finish` to see the night, or `Carry on recording` if you're going back to sleep. A new recording replaces an unfinished one. Recordings can be up to 16 hours long.

The heart rate sensor is on all night. A similar recorder used 12–15% of the battery a night, but this app hasn't been measured yet.

## How it works

Everything below is one real night from a sleep lab, run through the app. In the lab, an expert looked at the sleeper's brain waves and labelled every 30 seconds as light, deep or REM. The app worked from heartbeats alone, as these lab nights have no wrist movement, and picked the same stage as the expert for 69% of the time asleep. That's typical for people its models never trained on.

### 1. Finding heartbeats

![The light sensor's signal, and the heartbeats found in it](how_beats.png)

The heart rate sensor shines a light into your wrist and measures what comes back, 25 times a second. Each heartbeat pushes in more blood, which soaks up more of the light. That dip is easily lost in slower drifts, so a filter keeps only what changes at the speed of a heartbeat, and flips it so each beat is a peak.

In deep sleep, breathing can change the gap between beats by as little as 15 ms, and readings 40 ms apart are too coarse to see that. Readings also arrive a little early or late, and some go missing. So the app first works out what the light was at even 40 ms steps. The real peak almost always falls between two of those, so it takes the highest one and the one on each side of it, draws a parabola through the three, and uses the top of that as the moment of the beat. A gap that's more than 25% off from its neighbours is thrown out as a misread.

### 2. What each stage does to your heart

![Heart rate over four minutes of deep sleep and of REM sleep](how_swings.png)

In deep sleep, your heart rate is nearly flat, with a small ripple from breathing: it speeds up as you breathe in and slows as you breathe out. In REM it wanders and jumps. Light sleep is somewhere in between.

To put numbers on that, every 30 seconds the app runs a Fourier transform over the last four minutes of heart rate, which sorts its ups and downs by how long each one takes. Breathing is the 2–8 second ones. REM is full of the longer ones. It saves 14 bytes:

| Signal | What's saved |
|---|---|
| Heart rate | average, spread, how many beats were found |
| From one beat to the next | average change, how many changes were over 50 ms |
| Swings in heart rate | size of the 2–8, 8–25, 10–50 and 50–125 second ones |
| Breathing | rate, how regular it is |
| Movement | how much the watch moved, how fidgety that was, how far it turned |

The raw signals aren't kept, so a whole night is under 27 KB.

### 3. Comparing the night to itself

![Twelve heart signals over a night, next to the stages the lab found](how_night.png)

In the morning, those bytes become 12 heart signals. A resting heart rate of 45 is normal for one person and 70 for another, so each signal is measured against its own middle and spread for that night. You can already see stages: the first deep sleep is the blue patch on the left.

### 4. The models

![The signals around one minute, multiplied by each model's weights](how_model.png)

There are two, one for deep sleep and one for REM, and each is just a grid of weights. To score a minute, the app takes the 12 minutes either side of it, multiplies every square by the weight in the same place, and adds it all up, along with a fixed starting number. Orange times orange or blue times blue counts for the stage, and a mix counts against it. The deep model mostly wants small 50–125 second swings, a narrow spread and no jumps. The REM model wants big 50–125 second swings and a breathing rate that wanders, and counts 10–50 second swings against it.

Both live in [`app.js`](app.js) as `DEEP` and `REM`, 49 numbers each: 12 signals times four overlapping spans of time, plus the starting number. Each row works as a filter, so the watch slides it along its signal using Espruino's built-in convolution, one signal at a time to fit in memory.

Heart signals also drift through the night in ways that look like REM, so a REM score is compared with the average of the three hours around it. On the test nights, that cut the average error in REM time from 35 minutes to 24.

### 5. From scores to stages

![Deep and REM scores over the night, and the stages the app and the lab got from them](how_path.png)

Taking the highest score each minute would flicker between stages. Real stages last, so every switch costs 3 points, and the app finds the path through the whole night with the best total (the Viterbi algorithm). It missed two REM periods here, where the score rose but not enough to be worth switching.

### Awake or asleep

That's a third model, `WAKE`, which works the same way but on movement alone. You're asleep from the first 20 minutes without waking. The lab's nights have no movement data, so for the pictures above the app was told when sleep started and ended, and its row never says awake.

### Where the weights came from

The stage models are logistic regressions trained on 83 nights of the [Haaglanden Medisch Centrum sleep staging database](https://physionet.org/content/hmc-sleep-staging/1.1/). Its heartbeats come from chest electrodes, so they were turned into a simulated light sensor signal and played through this app's own code, to train on what the watch would record. The wake model comes from 30 nights of [Apple Watch recordings by Walch et al.](https://physionet.org/content/sleep-accel/1.0.0/)

Resting heart rate is the lowest half-hour average while you were asleep.

### What matters

Here's what happens when a part is left out and the models are trained again. These scores are from the 83 training nights, always testing on people that weren't trained on. REM and Deep are how often a minute of that stage gets a higher score than a minute that isn't (0.5 is guessing). Agreement compares the finished chart to the expert's (0 is guessing, 1 is identical).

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
| Even 40 ms steps and the parabola | 0.88 | 0.89 | 0.42 |
| Just the parabola | 0.93 | 0.91 | 0.46 |
| Exact beats (heart rate averaged over 5 seconds) | 0.90 | 0.91 | 0.43 |

* The minutes around matter most, then the long swings. One signal, the 50–125 second swings, does most of the work.
* Average heart rate and the beat to beat numbers add nothing the swings don't already have.
* Exact beat times help REM a bit and deep sleep not at all. The parabola makes the numbers cleaner, but hardly changes the stages.
* The cost of switching doesn't make the stages more accurate. It takes the chart from 35 changes a night to 12, when the experts' had 26.
* Small neural networks and decision trees did no better than one grid of weights per stage.
* For awake or asleep, what matters is how long you've been still: judging each 30 seconds alone drops the score from 0.93 to 0.79. Adding heart rate didn't help.

### Speed and memory

These are estimates until it's timed on a watch. The app was timed in Espruino 2v29 on a PC, then scaled by how much faster the PC runs [Espruino's own speed test](https://www.espruino.com/Performance).

| Work | How often | Time |
|---|---|---|
| One light reading: filter it, look for a beat | 24 a second | 3 ms |
| One accelerometer reading | 12 a second | 3 ms |
| Turning 30 seconds into 14 bytes | every 30 seconds | 0.15–0.2 s |
| Scoring 8 hours of sleep | once | 25 s |

That's about an eighth of the processor's time while recording. The watch only keeps the newest sensor reading while JavaScript is busy, so the 30 second work is split into 6 steps with gaps between them.

Recording takes about 2,000 of the 12,000 blocks of memory, and scoring 8 hours up to 4,000. The three models are 116 numbers in total.

### Why light, deep and REM

Those are what experts label from brain waves, so the app can be checked against someone else's answer. There'd be nothing to check a sleep intensity score against.

Light is the expert's N1 and N2 together. N1 is the drowsy edge of sleep, and heartbeats can't pick it out: asked to pick the N1 minutes, the same kind of model was right 33% of the time, when picking at random would be right 14% of the time. Experts struggle too: [in one study](https://pmc.ncbi.nlm.nih.gov/articles/PMC3525994/), 63% of their votes on N1 matched the majority.

Deep is N3, where slow brain waves fill at least a fifth of the 30 seconds. That's a line drawn across something gradual, and in the same study, a third of experts' votes on N3 went to N2. The app's deep score does follow the strength of those slow waves over the night (a correlation of 0.49, when the expert's own deep label gets 0.63), but hardly at all within light sleep (0.16). So it can tell deep from light, but not how deep, and the app shows stages instead of a depth curve. It was trained on the labels, and training on the waves themselves might do better.

## How accurate it is

The app's code was tested on nights from sleep labs that its models hadn't seen (48 for stages, 30 for falling asleep and waking), where an expert had scored every 30 seconds from brain waves:

| Result | How close it was |
|---|---|
| Fell asleep | within 5 minutes on half the nights, within 16 on nine in ten |
| Woke up | within 2 minutes on half the nights, within 25 on nine in ten |
| Total sleep | off by 21 minutes on average |
| Light, deep or REM | same as the expert's label 69% of the time |
| Deep sleep | off by 32 minutes on average |
| REM sleep | off by 24 minutes on average |

* A lab night's stages were tested with the lab's heartbeats turned into a simulated heart rate sensor signal, so real nights will probably be a bit worse.
* Lying awake but still looks like sleep, so time awake in the night is the least reliable number.
* If your heart rhythm is irregular (such as atrial fibrillation), the stages won't mean much.
* It's not a medical device.

## Other sleep apps

[Sleep Log](https://banglejs.com/apps/?id=sleeplog) is the main one:

| Question | Sleep Log | Sleep Stages |
|---|---|---|
| When does it run? | all the time, in the background | from when you start it at bedtime |
| What does it look at? | total movement or heart rate for each 10 minutes | every heartbeat, and movement every 30 seconds |
| What's deep sleep? | movement or heart rate under a limit you can tune | what looks most like deep sleep in a lab |
| Does it find REM? | no | yes |
| What does it cost? | very little, as the watch already measures movement | the heart rate sensor, all night |
| What does it keep? | everything, with a web page and CSV files | the last 30 nights |
| Does it work with other apps? | yes, such as Gadgetbridge, Sleep Summary and smart alarms | no |

Movement says a lot about being asleep and little about which stage. On the Apple Watch nights, a model with only movement agreed with the expert on light, deep or REM no better than guessing (0.00). With only heart rate it got 0.47.

[SleepPhaseAlarm](https://banglejs.com/apps/?id=sleepphasealarm) wakes you at a good moment before your alarm. Sleep Stages doesn't have an alarm, but works with the normal ones.

## Creator

[KTibow](https://github.com/KTibow)

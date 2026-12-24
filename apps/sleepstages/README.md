# Sleep Stages

Shows when you fell asleep and woke up, how long you slept, your light, deep and REM sleep, and your resting heart rate, all on your watch.

![](screenshot_night.png)

## Using it

1. When you go to bed, open the app and tap `Start recording`. Wear the watch snugly. The backlight stays off, so the display won't light up the room.
2. In the morning, press the button and tap `Yes`, or put the watch on its charger. It can then take a minute to work out the night.
3. Your last 30 nights are in the menu. While looking at one, swipe to see the night before or after.

If an alarm goes off or you leave the app, recording stops, and everything up to then is kept. Open the app again and choose `Finish` to see the night, or `Carry on recording` if you're going back to sleep. A new recording replaces an unfinished one. Recordings can be up to 16 hours long.

The heart rate sensor is on all night, which uses roughly 15% of the battery.

## How it works

Everything below is one real night from a sleep lab, run through the app. In the lab, an expert looked at the sleeper's brain waves and labelled every 30 seconds as light, deep or REM. The app worked from heartbeats alone, as these lab nights have no wrist movement, and picked the same stage as the expert for 69% of the time asleep. That's typical for people its models never trained on.

### 1. Finding heartbeats

![The light sensor's signal, and the heartbeats found in it](how_beats.png)

The heart rate sensor shines a light into your wrist and measures what comes back, 25 times a second. Each heartbeat pushes in more blood, which soaks up more of the light. That dip is easily lost in slower drifts, so a filter keeps only what changes at the speed of a heartbeat, and flips it so each beat is a peak.

In deep sleep, breathing can change the gap between beats by as little as 15 ms, and readings 40 ms apart are too coarse to see that. The real peak almost always falls between two readings. So the app takes the highest reading and the one on each side of it, draws a parabola through the three, and uses the top of that as the moment of the beat. A gap that's more than 25% off from its neighbours is thrown out as a misread.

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

Heart signals also drift through the night in ways that look like REM, so a REM score is compared with the average of the three hours around it.

### 5. From scores to stages

![Deep and REM scores over the night, and the stages the app and the lab got from them](how_path.png)

Taking the highest score each minute would flicker between stages. Real stages last, so every switch costs 3 points, and the app finds the path through the whole night with the best total (the Viterbi algorithm). It missed two REM periods here, where the score rose but not enough to be worth switching.

### Awake or asleep

That's a third model, `WAKE`, which works the same way but on movement alone. You're asleep from the first 20 minutes without waking. The lab's nights have no movement data, so for the pictures above the app was told when sleep started and ended, and its row never says awake.

### Where the weights came from

The stage models are logistic regressions trained on 83 nights of the [Haaglanden Medisch Centrum sleep staging database](https://physionet.org/content/hmc-sleep-staging/1.1/). Its heartbeats come from chest electrodes, so they were turned into a simulated light sensor signal and played through this app's own code, to train on what the watch would record. The wake model comes from 30 nights of [Apple Watch recordings by Walch et al.](https://physionet.org/content/sleep-accel/1.0.0/)

Resting heart rate is the lowest half-hour average while you were asleep.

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

* [Sleep Log](https://banglejs.com/apps/?id=sleeplog) runs in the background with no need to start it, and uses far less battery. It tells light from deep sleep by comparing movement or heart rate every 10 minutes with thresholds you tune. Sleep Summary scores the nights it logs. Sleep Stages needs starting each night, but looks at every heartbeat, finds REM sleep, and doesn't need tuning.
* [SleepPhaseAlarm](https://banglejs.com/apps/?id=sleepphasealarm) wakes you at a good moment before your alarm. Sleep Stages doesn't have an alarm, but works with the normal ones.

## Creator

[KTibow](https://github.com/KTibow)

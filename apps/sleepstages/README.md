# Sleep Stages

Shows when you fell asleep and woke up, how long you slept, your light, deep and REM sleep, and your resting heart rate. The watch works it all out itself: there's no phone app or settings.

![](screenshot_night.png)

## Using it

1. When you go to bed, open the app and tap `Start recording`. Wear the watch snugly. The backlight stays off, so the display won't light up the room.
2. In the morning, press the button and tap `Yes`, or put the watch on its charger. It can then take a minute to work out the night.
3. Your last 30 nights are in the menu. While looking at one, swipe to see the night before or after.

If an alarm goes off or you leave the app, recording stops, and everything up to then is kept. Open the app again and choose `Finish` to see the night, or `Carry on recording` if you're going back to sleep. A new recording replaces an unfinished one. Recordings can be up to 16 hours long.

The heart rate sensor is on all night, which uses roughly 15% of the battery.

## How it works

Every 30 seconds the app saves 14 numbers: how much the watch moved and turned, your heart rate, how much the time between beats varied, how your heart rate swung over the last four minutes at different speeds, and how regular your breathing was (heart rate rises and falls with each breath). In the morning, two small models trained on lab-scored nights turn those into sleep or wake, then light, deep or REM.

Resting heart rate is the lowest half-hour average while you were asleep.

## How accurate it is

The stages are estimates. The app's code was tested on nights from sleep labs that its models hadn't seen, where an expert had scored every 30 seconds from brain waves:

| | |
|---|---|
| Fell asleep | within 5 minutes on half the nights, within 16 on nine in ten |
| Woke up | within 2 minutes on half the nights, within 25 on nine in ten |
| Total sleep | off by 21 minutes on average |
| Light, deep or REM | same as the lab 69% of the time |
| Deep sleep | off by 32 minutes on average |
| REM sleep | off by 24 minutes on average |

* A lab night's stages were tested with the lab's heartbeats turned into a simulated heart rate sensor signal, so real nights will probably be a bit worse.
* Lying awake but still looks like sleep, so time awake in the night is the least reliable number.
* If your heart rhythm is irregular (such as atrial fibrillation), the stages won't mean much.
* It's not a medical device.

The sleep and wake model comes from 30 nights of [Walch et al.'s Apple Watch recordings](https://physionet.org/content/sleep-accel/1.0.0/), and the stage model from 83 nights of the [Haaglanden Medisch Centrum sleep staging database](https://physionet.org/content/hmc-sleep-staging/1.1/), and it was tested on 48 others.

## Other sleep apps

* [Sleep Log](https://banglejs.com/apps/?id=sleeplog) runs in the background with no need to start it, and uses far less battery. It tells light from deep sleep by comparing movement or heart rate every 10 minutes with thresholds you tune. Sleep Summary scores the nights it logs. Sleep Stages needs starting each night, but looks at every heartbeat, finds REM sleep, and doesn't need tuning.
* [SleepPhaseAlarm](https://banglejs.com/apps/?id=sleepphasealarm) wakes you at a good moment before your alarm. Sleep Stages doesn't have an alarm, but works with the normal ones.

## Creator

[KTibow](https://github.com/KTibow)

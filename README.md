# OpenSkyLight — family display fork

This is a fork of [lowerygt/OpenSkyLight](https://github.com/lowerygt/OpenSkyLight),
an open-source, standalone family calendar display. For what the app does,
how to install it, kiosk setup, Google Calendar sync, the companion app and
development commands, see the
[upstream README](https://github.com/lowerygt/OpenSkyLight#readme).

This page lists only what this fork changes from the original.

![Home screen](docs/screenshots/fork-home.png)

## Day and week views on a time axis

Day and Week now share a 24-hour time grid with an hour axis down the side.

- Each event is as tall as it is long, so a 90-minute event looks longer than a
  30-minute one.
- Events that overlap sit side by side instead of on top of each other.
- The grid fits 7am to 9pm (14 hours) on screen by default and scrolls to
  show the rest of the day. The Week view always opens at 7am. The Day view
  opens with the hour before the current one at the top when it shows today, so
  the "now" line is in view, and at 7am on other days.
- Zoom changes how many hours fit on screen, from 6 up to the whole day. Use
  the **+** and **−** buttons at the bottom left of the grid, pinch with two
  fingers on a touchscreen, or pinch on a trackpad (Ctrl+scroll). Zooming keeps
  the time in the middle of the view in place. The zoom level is shared by Day
  and Week and is remembered after a restart.
- All-day events, and events that last a day or longer, sit in a band above the
  grid and stretch across every day they cover.
- A red "now" line marks the current time on today.
- An event's location shows in regular (not bold) text: on its own line when
  the event is tall enough, otherwise after the time.
- Pressing an empty spot on the grid starts a new event at that time, snapped to
  15 minutes.

In the **Day** view the grid has a column for each family member, like the
Agenda view:

- The person's picture or initials and name sit at the top of their column,
  with their all-day events just below.
- An event for several people appears in each of their columns.
- Events that belong to no one go in a **Family** column, which only appears
  when there are such events. Its avatar takes the color of those events (the
  most common one if they come from calendars of different colors). Hiding a
  person with the header chips also hides their column.
- Since the column already shows whose events they are, events are plain cards
  with a stripe of the person's color instead of being filled with it.
- Pressing empty time in someone's column starts a new event already assigned
  to that person.
- The date shows small at the top right. When the day shown isn't today, it
  becomes a highlighted pill that says how far away it is ("Tomorrow", "3 days
  ago") with a **Today** button to jump back, and the date between the header
  arrows turns orange.
- The day's meals sit in a strip along the bottom, side by side, wrapping only
  when they run out of room. Tap the strip to edit them. Meals repeat weekly
  (see [Meals are a weekly plan](#meals-are-a-weekly-plan)).

![Day view with a column per family member](docs/screenshots/fork-day.png)

![Day view showing tomorrow, with the date highlighted](docs/screenshots/fork-day-other.png)

![Week view with an hour axis and multi-day events in the band above](docs/screenshots/fork-week.png)

## Month view: events as colored bars that span days

- Each event is a full-width bar in the color of the person it belongs to. An
  event for several people is striped in all of their colors, with the edges
  blended together.
- Multi-day events stretch across all the days they cover.
- Event text is larger (14px).
- Each event shows its title in bold, then (if it isn't all-day) its start
  time, then "@ location" if it has one, both in regular text. For example:
  "**Swim meet** 9am @ Aquatic Center". The bars above the Day and Week grids
  show the location the same way.
- When a day has more events than fit, it shows "+N more" instead of cutting
  them off.
- Tapping an event opens it. Tapping a day's top row (with the date) opens
  that day in the Day view; tapping anywhere else in the day starts a new event
  on that day.

![Month view with events spanning several days](docs/screenshots/fork-month.png)

## Agenda view: a column for each family member

The Agenda view shows a column for each family member instead of one list for
everyone, with the person's picture or initials at the top.

- An event for several people appears in each of their columns, in that
  person's color.
- Events that belong to no one go in a **Family** column, which only appears
  when there are such events. Its avatar takes the color of those events.
- Hiding a person with the header chips also hides their column.
- All-day events look like every other event card and say "All day" where the
  time would be, instead of being filled with the person's color.

![Agenda view with a column per family member](docs/screenshots/fork-agenda.png)

## Meals are a weekly plan

Meals belong to a day of the week instead of a date: set Friday's dinner to
pizza once and every Friday shows pizza until someone changes it. It works more
like a list of meal ideas than a day-by-day planner. The Day and Week views, the
Home screen's meal tile and the companion app all show the plan for each date's
weekday. Editing a day's meals, from the calendar views or the companion app,
changes that weekday for every week.

Updating keeps meals already planned: for each weekday and meal, the entry with
the latest date carries over.

## Giving and taking stars by hand

The Chores tab in Settings is now called **Stars**. It shows each person's star
balance with **+ Star** and **− Star** buttons, so a parent can hand out a bonus
star or take one back without a chore. A balance never goes below zero. These
changes are parent-only (behind the PIN) and are recorded in the star ledger as
manual adjustments.

![Settings, Stars tab with per-person balances and +/- buttons](docs/screenshots/fork-stars.png)

## Star charts: count good behavior toward stars

A star chart counts a behavior, such as "Kind to others" or "Good listener",
each time a parent sees it. Each time earns a star, and filling the chart earns
bonus stars on top: be kind five times with a bonus of five, and get ten. They
go into the same balance as stars from chores, and are spent on the same
rewards.

The Chores page is now called **Stars**. Star charts are on one half and the
day's chores on the other (one above the other on a portrait screen).

- **Setting up**: in Settings → Stars, **Add star chart** asks for the behavior,
  who it's for, how many times it takes (up to 30) and how many bonus stars
  filling it earns (0 for none).
  Each person picked gets their own chart.
- **Marking**: **+** on the chart adds a mark and a star, as many times a day as
  it's earned. **Undo** takes back the last one and its star, along with the
  bonus if that mark filled the chart, unless they've already been spent.
- **A full chart** stays full, so it can be admired, until a parent presses
  **Reset**. The stars it paid are kept. Settings shows how many times each
  chart has been filled.
- Marking, undoing and resetting ask for the parent PIN if one is set. The page
  then stays unlocked until 30 seconds after the last of these, or until you
  leave it.
- Changing the goal or the bonus of a full chart applies after its reset.
  Deleting a chart keeps the stars it has paid.

![Stars page with star charts on the left and chores on the right](docs/screenshots/fork-stars-page.png)

The Home screen has a **Star charts** tile to match, which only shows the charts:
one line each, so many fit. It isn't in the default layout. Add it with the
pencil button on the Home screen.

![Home screen tile with each child's star charts](docs/screenshots/fork-star-charts-tile.png)

## Denying a reward request

Reward requests waiting for approval have a **Deny** button next to **Grant**.
Denying a request gives back the stars that were spent on it. A request can
only be granted or denied once.

## Quick add: say or type it

The round microphone button, on every screen, adds things from one sentence:

| Say or type | What happens |
| --- | --- |
| "Add Tommy's baseball practice Saturday at 9:30am at Riverside Park" | The event editor opens filled in |
| "Emma has piano lessons every Tuesday at 4pm" | The same, as a repeating event |
| "Add milk, eggs and bread to the grocery list" | The items are added |
| "Create a packing list with sunscreen and towels" | The list is created with those items |
| "Set a 5 minute timer" | The timer starts |

- **Events** are only saved when you press Save. Anything that was missing or
  had to be guessed, such as am or pm, is outlined, and **Try again** goes back
  to the sentence.
- **List items, new lists and timers** happen right away, with an **Undo**
  button. If the list doesn't exist yet, you're asked whether to create it.
- Timers show and ring on every screen, not just where the Timers tile is.
- Sentences are read by fixed rules, in English. No AI service is involved.

### Voice

Out of the box the button opens a text box. To talk instead, turn on
Settings → General → **Voice**. The button then starts listening, and stops by
itself about two seconds after you finish. **Done** ends it sooner, and
**Type instead** opens the text box.

Speech is turned into text on the computer itself, so what you say isn't sent
anywhere and it works offline once the model is downloaded. The speech model
isn't part of the installer. Turning Voice on downloads the one you choose,
once:

| Model | Download | Memory | |
| --- | --- | --- | --- |
| **Parakeet** (default) | 670 MB | about 900 MB | Most accurate, and told your family's and lists' names so it spells them right more often |
| **Moonshine** | 141 MB | about 400 MB | Faster, for slower computers, but mishears more |
| **My own model** | – | – | A folder with a Parakeet, Moonshine or Whisper model [exported for sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) |

To compare models on your own voice, run `node scripts/speech-compare.mjs record`
to read some sentences into the microphone, then `node scripts/speech-compare.mjs`.
The recordings stay in `speech.local/`, which git ignores.

Speech recognition uses [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)
(Apache 2.0). Parakeet is
[Parakeet Ultra](https://huggingface.co/moondream/parakeet-ultra) by Moondream,
based on NVIDIA's Parakeet TDT 0.6B v3 (CC BY 4.0).

![Quick add listening for a sentence](docs/screenshots/fork-voice.png)

## Companion app: run the family from your phone

The companion app (the web app phones open by scanning the QR code in Settings)
can do most day-to-day admin, not just lists and meals:

- **Stars** (was **Chores**): approve or deny reward requests, give or take away
  stars, and add, edit or delete chores with the same options as the display
  (who, how many stars, morning/evening routine, and every day, chosen weekdays
  or one time). Star charts are here too: mark, undo and reset them, and add,
  edit or delete them.
- **Agenda**: shows this week and next as full calendar weeks, starting on the
  display's first day of the week (Sunday or Monday), and opens scrolled to
  today. An event that began before this week is listed on its first day. Add,
  edit and delete events here. The editor has the display's
  options: who, date and times, all day, how it repeats (with an end date),
  location and calendar. Repeating events ask whether a change is for just this
  one, this and following, or all of them. Events on read-only calendars open
  but can't be changed.
- **Meals**: edit the weekly plan, Sunday to Saturday.
- **Photos**: send photos from the phone to the display's screensaver. Tap
  **Add photos**, pick one or more, and they are copied into the photo folder
  chosen on the display (Settings → Photo screensaver), so that folder has to be
  set first. They appear the next time the screensaver starts. Photos with the
  same name are kept side by side ("image (2).jpg"), never replaced. JPEG, PNG,
  WebP, GIF and BMP files up to 40 MB are accepted; iPhones normally convert
  HEIC photos to JPEG when sending them.

The tabs along the bottom are Agenda, Stars, Lists, Meals and Photos, in that
order, and the app opens on Agenda.

Pairing a phone still needs the parent PIN, so a paired phone counts as a parent
and these changes don't ask for the PIN again. It still can't change the
display's settings or the PIN. **Unpair all** in Settings removes access.

On an iPhone, **Add to Home Screen** in Safari makes a separate app that can't
see Safari's pairing, so the page's address carries the pairing key across. That
means anyone you send that address to, on your home network, is paired too. If
the home screen app ever says it isn't paired, scan the QR code again and either
add it to the home screen again or paste the page's address into the app.

![Companion app Agenda on a phone, opened on today](docs/screenshots/fork-companion-agenda.png)

![Companion app Stars tab on a phone, with balances and star charts](docs/screenshots/fork-companion-stars.png)

## Chores and lists

Chores and lists work as in the original app. Chores now share the
[Stars page](#star-charts-count-good-behavior-toward-stars) with the star charts.

![Lists view with a grocery list and a to-do list](docs/screenshots/fork-lists.png)

## Parent PIN to exit the app

When a parent PIN is set, closing the app (Alt+F4, the window's close button,
Cmd+Q) asks for the PIN first, in kiosk and windowed mode alike. The PIN is
checked in the app's main process, not just on screen. Shutting down or logging
off the computer, stopping the app from a terminal (Ctrl+C) or a service
manager, and installing an update still close it without the PIN.

**Exit app**, next to Window mode in Settings → General, closes the app from the
screen itself. Settings is already behind the PIN, so it only asks you to
confirm.

## Phone app QR code on the PIN screen

When Settings asks for the parent PIN, the PIN pad also shows a QR code with
the companion app's address, so a parent can scan it and use their phone
instead. It's the plain address, not a pairing link: a phone that's already
paired opens straight in, and others see the pairing screen. The code only
shows while the companion app is turned on.

## Family member pictures

Each family member can have a picture (JPG or PNG), picked in Settings → Family.
The picture is cropped to a square and saved at 256px inside the app's data
folder. Wherever the app shows people, it shows the picture with a thin ring in
that person's color. People without a picture keep their initials, as before.

## Birthdays

Each family member can have a birthday, set in Settings → Family (month and
day, with the year optional). It shows every year as an all-day event in that
person's color, such as "🎂 Emma's 8th birthday" (the age only when the year is
set). Birthdays are not stored as events: they show even when every calendar is
hidden, are not synced to Google, and tapping one opens nothing. A Feb 29
birthday shows on Feb 28 in other years.

![Editing a family member, with month, day and year for the birthday](docs/screenshots/fork-family.png)

## Time picker

Times (an event's start and end, and the sleep times in Settings) are picked
from separate columns for the hour, the minutes and am/pm, instead of one long
list in 15-minute steps. Tap the time to open the picker; each tap changes the
time straight away, and **Done** closes it. Minutes go in 5-minute steps. An
event at an odd minute (say 10:07 from Google) keeps that minute in the list.
With the 24-hour clock there are hours 00–23 and no am/pm column.

![Time picker with hour, minute and am/pm columns](docs/screenshots/fork-time-picker.png)

## On-screen keyboard

- An empty text field opens the keyboard with shift on, and so does a space,
  so names and titles start each word with a capital. Shift turns off again
  after one letter, and a field that already has text opens in lowercase.
- Dialogs hang from the top of the screen, so nothing in them moves when the
  keyboard opens or closes. They only get shorter to end above it, and scroll
  if the field you tapped would be hidden.
- Tapping outside a dialog while the keyboard is up only puts the keyboard away.
  It takes another tap to close the dialog.
- The keyboard stays up when you tap a text field. Before, it could open and
  close again straight away. A field that focuses itself when a dialog opens (such as a new family member's name) now
  gets the keyboard too.

## Smaller changes

- **Window mode** in Settings → General switches between kiosk (full screen)
  and a normal window right away. It's parent-only and lasts until the app
  restarts, so a reboot always comes back in kiosk mode.
- The default screen can now be **Month**, as well as Home or Week.
- The **screensaver** shows its photos in a new random order each time it
  starts, instead of alphabetically from the same first photo. The Home
  screen's photo tile is shuffled too.
- Swipe the calendar to change the period shown. In the Month view, swipe up for
  the next month and down for the previous one. In the Week and Day views, swipe
  left for the next and right for the previous; up and down still scroll the
  hours.
- Swipe the Home screen's photo tile left or right to go through the photos. It
  still moves on by itself every 30 seconds, counted from the last swipe. Tap it
  to start the screensaver right away.
- The timer's quick buttons are now 1, 5, 10, 15 and 30 minutes.
- Times are written without a space before am/pm ("9:30am" instead of
  "9:30 am") everywhere they appear.
- The General tab in Settings uses the full width of the sheet.
- The chore dialog is wider so all of the routine options fit.
- **Touch emulation for development**: start the app with `--touch` (for
  example `npx electron-vite dev -- --touch`, or with `--kiosk --touch` for
  full screen) and the mouse acts as a finger: taps, swipes and press-and-hold
  arrive as touch events, there's no hover, and the pointer is hidden. It's the
  same emulation as Chrome DevTools' device toolbar. One mouse is one finger,
  so pinch-zoom can't be tried this way.

## Fixes

- Changing an event's location (or how it repeats) now shows up straight away
  when you reopen the event. Before, the editor could show the old value for
  up to 30 seconds after saving.
- Moving a whole repeating series (a new time or day, all day on or off, or a
  new repeat pattern) no longer leaves duplicates. Before, an occurrence you
  had changed on its own stayed at the old time next to the moved one, and a
  deleted one could come back. Now, as in Outlook and Google Calendar, the
  series starts fresh: changes made to single occurrences are undone and
  deleted ones return. The editor warns first when that would happen. Edits
  that don't move the series (title, location, people, end time) keep them.
- In the Day and Week views, 10pm and 11pm can be scrolled into view. Before,
  the zoom buttons covered their labels at the bottom of the scroll.

## Screenshots

The screenshots on this page are generated by `node scripts/shot-fork.mjs`
after a build (`npx electron-vite build`). The script starts the app with
empty data, adds a demo family, events, chores, star charts, lists and meals through the
app's IPC layer, and saves the images to `docs/screenshots/fork-*.png`. For the
companion app shots it turns the companion app on and opens it in a phone-sized
window. It fetches live weather for the Home screen header, so it needs a
network connection.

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
  when they run out of room. Tap the strip to edit them. Meals are a weekly
  plan: they're set per weekday (e.g. every Friday is pizza) and repeat each
  week until you change them.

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

## Giving and taking stars by hand

The Chores tab in Settings is now called **Stars**. It shows each person's star
balance with **+ Star** and **− Star** buttons, so a parent can hand out a bonus
star or take one back without a chore. A balance never goes below zero. These
changes are parent-only (behind the PIN) and are recorded in the star ledger as
manual adjustments.

![Settings, Stars tab with per-person balances and +/- buttons](docs/screenshots/fork-stars.png)

## Chores and lists

These views work as in the original app.

![Chores view with morning and evening routines](docs/screenshots/fork-chores.png)

![Lists view with a grocery list and a to-do list](docs/screenshots/fork-lists.png)

## Parent PIN to exit the app

When a parent PIN is set, closing the app (Alt+F4, the window's close button,
Cmd+Q) asks for the PIN first, in kiosk and windowed mode alike. The PIN is
checked in the app's main process, not just on screen. Shutting down or logging
off the computer, stopping the app from a terminal (Ctrl+C) or a service
manager, and installing an update still close it without the PIN.

## Family member pictures

Each family member can have a picture (JPG or PNG), picked in Settings → Family.
The picture is cropped to a square and saved at 256px inside the app's data
folder. Wherever the app shows people, it shows the picture with a thin ring in
that person's color. People without a picture keep their initials, as before.

## Smaller changes

- The default screen can now be **Month**, as well as Home or Week.
- Times are written without a space before am/pm ("9:30am" instead of
  "9:30 am") everywhere they appear.
- The General tab in Settings uses the full width of the sheet.
- The chore dialog is wider so all of the routine options fit.

## Fixes

- Changing an event's location (or how it repeats) now shows up straight away
  when you reopen the event. Before, the editor could show the old value for
  up to 30 seconds after saving.

## Screenshots

The screenshots on this page are generated by `node scripts/shot-fork.mjs`
after a build (`npx electron-vite build`). The script starts the app with
empty data, adds a demo family, events, chores, lists and meals through the
app's IPC layer, and saves the images to `docs/screenshots/fork-*.png`. It
fetches live weather for the Home screen header, so it needs a network
connection.

# Tamie Application README

## What Tamie Is

Tamie is a playful weekly time-blocking and schedule-building application. Its purpose is to help someone turn loose activities into a visible plan by creating colored task blocks, moving those blocks around like physical objects, and snapping them into a weekly calendar.

The app is not just a plain calendar form. The central idea is that planning should feel hands-on. A user "manufactures" a block in the Builder Box, watches it appear in a small factory area, drags it around as a physical object, and places it onto a week view. The experience should feel like building a schedule out of pieces instead of typing events into a spreadsheet.

Tamie is currently focused on one main workflow:

1. Create an activity block with a name, duration, and color.
2. Drag the block from the factory area into the weekly schedule.
3. Adjust, remove, export, or sync the schedule.

The soul of the app is a cozy planning machine: structured enough to make a real weekly plan, tactile enough to make the act of planning feel lighter.

## Main Screen Layout

Tamie uses a single-screen workspace with four main zones.

### Weekly Schedule

The weekly schedule is the main planning surface. It sits on the left/top portion of the app on desktop and appears first in the page flow on smaller screens.

The schedule shows:

- Days: Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday.
- Visible labels: MON, TUE, WED, THU, FRI, SAT, SUN.
- Time range: 8 AM through 10 PM.
- Hour labels along the left side.
- A grid of day columns and hourly rows.
- Small snap ticks between hour lines to communicate finer placement.
- Scheduled blocks placed inside the grid.

Blocks snap to 15-minute increments when placed or moved. The schedule can hold blocks with durations from 10 minutes up to 14 hours.

### Top Right Action Bar

The top right of the workspace contains three main action buttons:

- Settings
- Save as PDF
- Save to Calendar

These buttons are compact, icon-led controls. They sit above the Builder Box on desktop.

### Builder Box

The Builder Box is the task creation panel. It sits on the upper right side of the app, below the action bar.

It contains:

- A heading: "Builder Box"
- Activity input
- Duration input
- Color selector
- Create Block button
- Inline validation errors when a block cannot be created

The Builder Box is where unscheduled ideas become draggable blocks.

### Factory Area

The factory area occupies the lower part of the workspace. It includes a stylized machine, conveyor, and the draggable task blocks that have not yet been scheduled.

When the user creates a block, the machine briefly activates and the new block appears in the factory area. Blocks behave like light physical objects: they can fall, settle, rotate, be dragged, returned to the factory, or removed.

### Trash Zone

A trash can sits fixed near the lower-left corner of the screen. It is not a regular button. It reacts when a dragged block comes near it:

- The lid opens.
- A soft glow appears.
- Dropping a block near it deletes that block.

Both unscheduled factory blocks and scheduled calendar blocks can be removed through this trash interaction.

## Core User Workflow

### Creating a Block

To create a block, the user fills out the Builder Box:

- Activity: the name shown on the block.
- Duration: how long the task should take.
- Color: the block color.

Then the user presses Create Block.

If the activity name is empty, the app shows:

`Activity name is required.`

If the duration is invalid, the app shows:

`Use a duration from 10m to 14h.`

When the block is valid:

- The machine shakes briefly.
- A new block is spawned in the factory area.
- The activity input is cleared.
- The duration and selected color remain available for continued use.

### Duration Input Rules

The duration input is flexible. It accepts formats such as:

- `1`
- `1.5`
- `1:30`
- `90m`
- `90 min`
- `1h`
- `1h 30m`
- `2 hours`

Plain numbers are interpreted as hours. For example, `1` means one hour. The valid duration range is 10 minutes through 14 hours.

### Choosing a Color

The color selector offers six circular swatches:

- Soft pink: `#ffaaa9`
- Orange: `#ffb16c`
- Yellow: `#f6d66d`
- Green: `#7bc79a`
- Blue: `#76c7dc`
- Purple: `#a99adf`

The selected color is shown with a dark outline. The color becomes the background color of the created block and remains the identifying color when the block is scheduled, exported, or moved.

### Dragging an Unscheduled Block

Unscheduled blocks appear in the factory area as colored rectangles with the activity name centered in white text.

The user can drag a block:

- Around the factory area.
- Into the weekly schedule.
- Near the trash can to delete it.

While the block is dragged over the schedule, it transforms into a schedule-sized preview based on its duration and the nearest valid snap position.

When released on the schedule:

- If the target slot is valid, the block becomes a scheduled event.
- If the target slot conflicts with another block and overlaps are disabled, the block returns to the factory.
- If the target is outside the schedule and away from the trash, the block returns to the physics area.
- If released near the trash, the block is removed.

### Scheduling a Block

Dropping a block onto the schedule creates a scheduled event with:

- The same activity name.
- The same color.
- The same duration.
- A start time based on the snapped 15-minute position.
- A day based on the column where the block is dropped.

The scheduled event visually fills the amount of time it occupies. A 30-minute event is short, a 2-hour event is taller, and a long event spans more of the day column.

### Moving a Scheduled Block

Scheduled blocks can be dragged again after they are placed.

The user can:

- Drag a scheduled block to another time on the same day.
- Drag it to a different day.
- Drag it out of the schedule and back into the factory area.
- Drag it near the trash can to delete it.

When a scheduled block is moved within the schedule, it snaps to the nearest 15-minute start time. If overlaps are disabled and the target time conflicts with another event, the move is rejected.

When a scheduled block is dragged outside the schedule in the regular view, it becomes an unscheduled factory block again.

### Selecting and Deleting a Scheduled Block

Clicking a scheduled block selects it. A small colored delete tab appears above the block with an `x` icon.

Pressing that delete tab removes the scheduled block with a short shrink/delete animation.

Clicking outside the selected block clears the selection.

### Expanded Schedule View

The regular schedule has an expand button in its lower-right corner.

The button:

- Uses the expand icon.
- Has the accessible label "Expand schedule".
- Opens a larger modal version of the weekly schedule.

The expanded view:

- Appears centered over a dimmed background.
- Shows the same scheduled events.
- Uses larger day and time labels.
- Keeps the weekly grid editable.
- Can be closed by clicking the dimmed backdrop.
- Can be closed with the Escape key.

In expanded mode, dragging is focused on repositioning events inside the schedule. The regular factory return behavior is disabled while expanded, so the expanded view acts like a focused calendar editing mode.

## Buttons and Controls

### Settings Button

Location: top right action bar.

Purpose: opens the Settings modal.

The Settings modal includes:

- Title: "Settings"
- Close button: `x`
- Checkbox: "Show time on block"
- Checkbox: "Allow time overlaying"

### Show Time on Block

When enabled, scheduled blocks show their time range under the activity name.

Example:

`9 a.m. - 10 a.m.`

When disabled, scheduled blocks show only the activity name.

Very short events may hide or reduce the time text so the block stays readable.

### Allow Time Overlaying

When disabled, scheduled blocks cannot overlap. If the user tries to place or move a block into an occupied time range on the same day, the app rejects the placement.

When enabled, overlapping blocks are allowed. Events that overlap are laid out side by side inside the same day column so they can both remain visible.

### Save as PDF Button

Location: top right action bar.

Purpose: exports the current weekly schedule as a PDF preview.

Behavior:

- Opens a new preview window.
- Shows a temporary "Preparing your PDF..." message.
- Builds a clean export version of the schedule.
- Captures it as an image.
- Places it into a landscape A4 PDF.
- Navigates the preview window to the generated PDF.

The exported PDF includes:

- Day labels.
- Hour labels.
- Grid lines.
- Snap ticks.
- Scheduled event blocks.
- Block colors.
- Activity names.
- Time ranges if "Show time on block" is enabled.

If the browser blocks popups, the app alerts the user:

`Please allow popups for Tamie so the PDF preview can open.`

### Save to Calendar Button

Location: top right action bar.

Purpose: opens a modal for saving the weekly plan into an external calendar.

The Save to Calendar modal includes:

- Title: "Save to Calendar"
- Close button: `x`
- Button: "Add to Google Calendar"
- Button: "Add to Outlook Calendar"
- Status messages area

If there are no scheduled blocks, the modal shows:

`Add at least one block before saving.`

### Add to Google Calendar

This button connects to Google Calendar and adds each scheduled block as a recurring weekly event.

The app uses the signed-in user's primary calendar and creates events with:

- Summary: the activity name.
- Description: `Created in Tamie. Scheduled on [day].`
- Start and end time from the scheduled block.
- Weekly recurrence.

The calendar export uses the next upcoming Monday as the start of the exported week.

### Add to Outlook Calendar

This button connects to Outlook Calendar through Microsoft Graph and adds each scheduled block as a recurring weekly event.

The app creates events with:

- Subject: the activity name.
- Body: `Created in Tamie. Scheduled on [day].`
- Start and end time from the scheduled block.
- Weekly recurrence with no end date.

The calendar export uses the next upcoming Monday as the start of the exported week.

### Create Block Button

Location: bottom of the Builder Box.

Purpose: validates the Builder Box fields and manufactures a new draggable task block.

While the machine is manufacturing a block, the button is disabled to prevent duplicate creation during the animation.

### Close Buttons

Settings and Save to Calendar modals both use an `x` button in the upper-right area of the modal.

The close buttons dismiss their modal without changing existing schedule data.

## Scheduling Rules

### Week Structure

Tamie schedules one recurring weekly pattern.

The visible planning week is:

- Monday
- Tuesday
- Wednesday
- Thursday
- Friday
- Saturday
- Sunday

The visible time range is:

- Start: 8 AM
- End: 10 PM

### Snapping

All schedule placements snap to 15-minute increments. This keeps the planner structured while still allowing more precision than hour-only scheduling.

When a block is close to the end of the day, the app clamps its start time so the full duration still fits inside the 8 AM to 10 PM schedule range.

### Overlap Behavior

By default, overlapping events are not allowed.

Two events overlap when:

- They are on the same day.
- Their time ranges intersect.

If "Allow time overlaying" is enabled, overlapping events are allowed and displayed in columns within the same day.

### Short Event Display

Short events receive special visual treatment:

- 10 to 15 minute blocks are very compact.
- 30 minute blocks use smaller text and tighter corners.
- 45 minute blocks use slightly larger text than 30 minute blocks.
- Longer blocks use the standard scheduled-event style.

This keeps the schedule usable even when events are short.

## Visual Language

Tamie has a warm, soft planning aesthetic.

The app uses:

- Cream and peach backgrounds.
- Gentle brown and gray text.
- Soft borders.
- Rounded panels.
- Colored activity blocks.
- White text on colored blocks.
- Subtle shadows.
- Small tactile animations.

The overall mood should feel cozy, focused, and lightly mechanical, like a soft productivity toy rather than a corporate calendar.

Important visual surfaces:

- App background: warm peach.
- Schedule surface: pale cream.
- Builder Box: pale cream with a slight glassy feel.
- Main action buttons: white translucent controls.
- Primary action button: coral/orange.
- Trash can: fixed lower-left visual object.
- Factory elements: a coral machine and dark conveyor.

## Animations and Feedback

Tamie uses motion to make planning feel physical.

Important feedback moments:

- The machine shakes when a block is created.
- Blocks spawn into the factory area.
- Blocks follow physics when not being dragged.
- Dragged blocks scale slightly.
- Blocks snap smoothly into the schedule.
- Newly scheduled events pop in.
- Selected events wiggle briefly.
- Deleted events shrink away.
- The trash lid opens when a dragged block comes near it.
- The expanded schedule appears over a dimmed overlay.

These animations are part of the app's identity. They make the planner feel like a workspace where schedule pieces are built, handled, and arranged.

## Data Model in Product Terms

Tamie currently has two kinds of task blocks:

### Unscheduled Blocks

These live in the factory area.

They have:

- Activity name
- Duration
- Duration label
- Color
- Physical position
- Rotation
- Dragging state

They are ideas or tasks that exist but have not yet been committed to a calendar slot.

### Scheduled Blocks

These live in the weekly schedule.

They have:

- Activity name
- Duration
- Duration label
- Color
- Day
- Start time
- End time derived from start time and duration

They are tasks that have been committed to a weekly plan.

Dragging a block into the schedule converts it from unscheduled to scheduled. Dragging a scheduled block out of the regular schedule converts it back into an unscheduled block.

## Empty State

The current app does not use a separate empty-state message. An empty schedule simply shows the weekly grid, and the Builder Box invites the user to create the first block.

The intended first action is clear from the Builder Box:

1. Type an activity.
2. Set a duration.
3. Choose a color.
4. Create a block.

## Current Limitations and Assumptions

Tamie currently appears to be a front-end, in-memory planner.

Current behavior implies:

- Scheduled events reset when the page reloads.
- Factory blocks reset when the page reloads.
- There is no account system inside the app.
- There is no local saved schedule list.
- Calendar export sends the current plan to external calendar services, but does not make Tamie itself a persistent calendar database.
- The calendar export starts from the next upcoming Monday and creates weekly recurring events.
- Google and Outlook calendar export depend on client IDs and redirect settings being available in the environment.

## Reconstruction Brief

If another AI were recreating Tamie from this README, the essential requirements would be:

1. Build a single-screen weekly planner for Monday through Sunday, 8 AM to 10 PM.
2. Add a Builder Box where users create colored activity blocks from an activity name and duration.
3. Use a warm cream/peach visual style with compact, rounded UI.
4. Include a playful factory area where new blocks appear before they are scheduled.
5. Make unscheduled blocks draggable and physical-feeling.
6. Let users drag blocks into the weekly schedule, snapping to 15-minute increments.
7. Preserve each block's name, color, and duration when scheduled.
8. Let users move scheduled blocks between days and times.
9. Let users drag scheduled blocks back out of the regular schedule into the factory area.
10. Include a lower-left trash can that opens when dragged blocks approach and deletes blocks when dropped nearby.
11. Include a selectable scheduled-block delete tab for precise deletion.
12. Include a settings modal with "Show time on block" and "Allow time overlaying".
13. Reject overlapping events unless overlap mode is enabled.
14. When overlap mode is enabled, display overlapping events side by side.
15. Include an expanded schedule modal opened by the schedule expand button.
16. Include PDF export for the current weekly schedule.
17. Include Google Calendar and Outlook Calendar export for recurring weekly events.
18. Keep the interaction tactile, animated, and visually gentle.

Tamie should feel like a tiny schedule factory: users manufacture blocks, arrange them into a week, and export the result when the plan feels ready.

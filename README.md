<!--
  Add the project banner at docs/images/tamie-banner.png, then uncomment the block below.

  <p align="center">
    <img src="docs/images/tamie-banner.png" alt="Tamie — build plans that feel like play" width="100%" />
  </p>
-->

<h1 align="center">Tamie</h1>

<p align="center">
  <strong>A playful, hands-on way to turn plans into a schedule you can actually see.</strong>
</p>

<p align="center">
  Build a weekly routine, map out a trip, or send a one-time event straight to your calendar.
</p>

---

## Planning should feel less like paperwork

Tamie is a visual planner built for people who have a lot in their head but do not want to start with a blank, rigid calendar. Instead of filling in endless form fields, you create colourful activity blocks, move them through a playful workspace, and snap them into a plan.

The goal is simple: make it easier to turn intentions into a realistic week, itinerary, or event—without taking the joy out of planning.

> Tamie treats a schedule as something you build, test, and make your own—not just a list of boxes to fill in.

<!--
  Suggested screenshots for this section:
  - docs/images/tamie-workspace.png
  - docs/images/tamie-itinerary.png
-->

## How it works

1. **Choose what you are planning.** Start a fresh weekly schedule, create a trip itinerary, use a template, or add one dated event.
2. **Make activity blocks.** Give an activity a name, duration, and colour in the Builder Box.
3. **Place them visually.** Drag blocks from the workspace into the schedule, where they snap into place in 15-minute increments.
4. **Keep the plan useful.** Save schedules and templates, export a PDF, or send events to Google Calendar or Outlook.

## What you can create

### Weekly schedules

Start with a blank weekly canvas and shape it around the hours that work for you. Add activities, move them between days, adjust the plan as you go, and keep reusable routines as templates for later.

### Trip itineraries

Build a day-by-day itinerary for a date range, then arrange the activities and commitments that make up the trip. It keeps travel planning visual and easy to scan.

### One-time events

For the things that do not belong in a recurring routine—like a networking event, appointment, or dinner—create one dated event and add it directly to Google Calendar or Outlook.

### Reusable templates

Turn a routine you love into a template, then start future schedules with a useful foundation instead of beginning from scratch.

### Shells

Shells are Tamie’s collectible block dispensers: visual styles that send new activity blocks into the workspace. They do not change how you plan; they make the experience feel more personal. Both the Overhead conveyor and Conveyor belt are available by default, with more playful options to discover.

## Made for the real planning process

- **Drag, drop, and snap:** Arrange activities directly on the planner with 15-minute scheduling precision.
- **Flexible blocks:** Use durations from 10 minutes to 14 hours and colour-code activities in a way that makes sense to you.
- **A tactile workspace:** New blocks enter a physics-based factory area before you place them on your schedule.
- **Conflict control:** Keep events separate or allow overlaps when your plan needs them.
- **Save and revisit:** Signed-in users can save schedules, templates, profile preferences, and unlocked Shells.
- **Shareable outputs:** Export a schedule as a PDF or write its events to Google Calendar or Outlook.
- **Community inspiration:** Explore community designs, try them out, and save a design as a template.

## Built with

| Layer | Technology |
| --- | --- |
| Front end | React 19, TypeScript, Vite |
| Styling | Tailwind CSS |
| Interactive workspace | Matter.js |
| Data and authentication | Supabase with Google sign-in |
| Calendar integrations | Google Calendar API and Microsoft Graph (Outlook) |
| PDF export | html2canvas and jsPDF |

## Built with Codex & GPT-5.6

Tamie was built with **Codex and GPT-5.6** as hands-on development collaborators throughout the project. They supported the work from early planning through implementation and refinement:

- **Planning:** shaping the product flow, feature set, and the playful factory-to-schedule interaction.
- **Coding:** helping implement the React and TypeScript application, interactive planning workspace, scheduling logic, calendar integrations, authentication, and persistence.
- **Polish:** iterating on UI details, responsive behaviour, motion, and the overall Tamie experience.
- **Testing:** reviewing changes, checking edge cases, running linting and build checks, and helping resolve issues along the way.

## Run Tamie locally

### Prerequisites

- A current Node.js LTS release
- A Supabase project for sign-in and saved data
- Optional: Google and/or Microsoft OAuth apps for calendar export

### Setup

```bash
npm install
Copy-Item .env.example .env.local
npm run dev
```

Fill in `.env.local` with the services you want to use:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
VITE_GOOGLE_CLIENT_ID=
VITE_GOOGLE_REDIRECT_URI=
VITE_GOOGLE_CALENDAR_SCOPE=
VITE_OUTLOOK_CLIENT_ID=
VITE_OUTLOOK_TENANT_ID=
VITE_OUTLOOK_REDIRECT_URI=
VITE_OUTLOOK_CALENDAR_SCOPE=
```

To enable saved schedules and profiles, run every SQL file in [`supabase/migrations`](supabase/migrations) in filename order in your Supabase SQL Editor. See the [Supabase setup notes](supabase/README.md) for the Google authentication configuration.

> Never put a Supabase service-role key in a Vite environment file. The app only needs the publishable key in the browser.

## Available scripts

```bash
npm run dev      # Start the Vite development server
npm run build    # Create a production build
npm run lint     # Run ESLint
npm run preview  # Preview the production build locally
```

---

<p align="center">
  Built for making plans feel a little more human.
</p>

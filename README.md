# SkillBridge

A React dashboard for exploring what to learn next, starting with a GitHub profile. Repository activity, the learning roadmap and resume feedback share one workspace. The checked-in resume handler gives every submission a score of 75.

## What it does

- Starts GitHub sign-in, collects a developer profile during onboarding, and
  shows repository activity. Firebase Functions contain the OAuth exchange
  and Firestore reads and writes for profiles and roadmap progress.
- Provides a dashboard and a command center with widgets for repository
  activity, skills, and roadmap milestones.
- Displays skill-gap suggestions and a learning roadmap. The Firebase handlers
  return fixed examples. Other analysis handlers return empty lists.
- Accepts a resume file and displays feedback. The dashboard reads the file as
  text, even for PDF and Word uploads. The Firebase resume handler returns the
  same score of 75 and the same section feedback for every submission.

## Stack

React 18, TypeScript, Create React App, React Router, and Tailwind CSS.
The backend uses Firebase Functions on Node.js 22 and Cloud Firestore.
The separate `mcp-servers/` package contains Model Context Protocol tools.
The dashboard requests its analysis over HTTP from Firebase Functions.

## Run it locally

From the repository root, start the frontend with Node.js and npm.

```sh
npm ci
npm start
```

Open `http://localhost:3000`. The landing page needs no environment variables.
The sign-in and profile requests use `REACT_APP_API_URL`, which defaults to
`https://skillbridge-career-dev.web.app`. Setting it redirects those requests,
but the analysis hooks and OAuth callback still point to hosted addresses.

The Firebase OAuth function reads `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`
from `functions/.env`, which is not committed.

For the separate MCP tools, the GitHub fetcher optionally reads `GITHUB_TOKEN`.
The portfolio and resume tools read `USER_ID` and have a development default.

## Status

Last worked on in August 2026. The root `start:server` script points to a missing `server/` directory. Starting the
frontend does not start Firebase or provide a fully local sign-in flow.
Hosted sign-in, profile persistence, and deployment status
have not been verified. [Frontend URL](https://skillbridgev1.vercel.app).

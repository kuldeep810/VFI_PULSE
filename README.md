# VFI Pulse

VFI Pulse is VFI Group's internal task and ticketing system:

1. An Admin assigns tasks to any employee, and each task becomes a numbered ticket (`VFI-TKT-2026-0001`).
2. Employees start the work, update progress, upload deliverables and submit.
3. An Admin approves the work, or returns it with a reason.
4. Dashboards, reports and notifications update live. The employee and the person who assigned the task also get emails.

**Stack:**
- React 18 + Vite + Tailwind (client)
- Node.js 22 + Express + Socket.IO (server)
- MongoDB (Atlas)
- S3 for attachments

For production hosting, see **[DEPLOYMENT.md](DEPLOYMENT.md)**.

## Project layout

```
shared/   Roles, permissions, ticket rules, validation and report maths — used by both server and client
server/   REST API, auth, ticket workflow, notifications, due-date job, file storage, Socket.IO
client/   React web app (dashboards, tickets, approvals, reports, settings)
deploy/   EC2 setup, Nginx config, deploy scripts, IAM policy
```

## Run it locally

You need Node.js 22 or newer.

```bash
npm install
cp .env.example .env        # then set MONGODB_URI, JWT_SECRET and SEED_ADMIN_EMAIL
npm run seed                # creates the settings + the first Admin (prints a password)
npm run dev                 # API on :4000, web app on http://localhost:5173
```

**No Atlas cluster yet?** Run a local database instead. In a second terminal, run `npm run dev:db`, then set `MONGODB_URI=mongodb://127.0.0.1:27018/vfi_pulse`.

In development (`STORAGE_DRIVER=local`), attachments are saved to `server/uploads/`. In production, set `STORAGE_DRIVER=s3`.

## Scripts

| Command             | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `npm run dev`       | API (auto-restart) + web app with hot reload                    |
| `npm run build`     | Production build of client (`client/dist`) and server (`server/dist`) |
| `npm start`         | Run the built server; it also serves the built web app          |
| `npm run seed`      | Default settings and the first Admin (safe to re-run)           |
| `npm test`          | API integration tests (in-memory MongoDB)                       |
| `npm run typecheck` | TypeScript checks for all packages                              |

## Roles

| Role         | Can do                                                                                          |
| ------------ | ----------------------------------------------------------------------------------------------- |
| **Admin**    | Add employees, assign tasks to anyone, see every ticket, approve or reject work, reports, settings |
| **Employee** | Work on their own tickets: start, update progress, comment, upload and submit                     |

In the database and code, the Admin role is stored as `super_admin`.

The server enforces every permission. The client uses the same rules from `shared/` to decide what to show.

## Ticket lifecycle

```
New ──start──▶ In Progress ──submit──▶ Awaiting Approval ──approve──▶ Completed
                    ▲                         │
                    └──── resubmit ◀── Revision Required ◀──reject (reason required)
```

**Overdue** is not a stored status. Any ticket that is not completed after the end of its due date counts as overdue. A background job checks every minute: it sends "deadline approaching" alerts, and it marks and notifies overdue tickets once each.

## Notes for maintainers

- **Ticket numbers** come from an atomic counter, so they stay unique when several tasks are created at once. The format is set in Settings → Ticket number configuration.
- **Sign-in sessions:**
  - People sign in with their password, or with a 6-digit code sent by email (`server/src/services/login-code.service.ts`). Codes need email to be set up.
  - New employees get their password by email. They can change it in Settings, but do not have to.
  - Sessions are httpOnly cookies, valid for 12 hours.
  - Changing or resetting a password signs out other sessions.
  - Deactivating a user ends their sessions immediately.
- **Dashboards and reports** are calculated from each user's permission-scoped ticket list, using the same formulas as the original prototype (`shared/src/stats.ts`). The list endpoint returns light rows (no comments, activity or file data). This keeps it fast for many thousands of tickets. Revisit it if the volume grows very large.
- **Direct messages** (`server/src/routes/messages.routes.ts`, `client/src/pages/Messages.tsx`) are one-to-one, text only, between any two active users. The sender can edit a message (it shows "Edited") or delete it (the text is erased for both and a marker stays). People with messages unread for 30 minutes get one email covering all of them, at most every 2 hours (`server/src/services/message-mail.service.ts`). The API only ever returns the signed-in user's own conversations, whatever their role.
- **Email notifications** (`server/src/services/mail.service.ts`) go out one at a time through Amazon SES (or SMTP) and follow the same per-person preferences as in-app notifications. They are off until `MAIL_DRIVER` is set. A failed email is retried up to three times and logged; it never blocks the action that caused it.
- **Remembered forms and filters** (`client/src/lib/saved.ts`): text typed in forms is kept in the browser, per user, until it is submitted or the user logs out. Filters and chosen files are kept until the page is refreshed.

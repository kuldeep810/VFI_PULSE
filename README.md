# VFI Pulse

VFI Pulse is VFI Group's internal task and ticketing system:

1. Managers assign tasks, and each task becomes a numbered ticket (`VFI-TKT-2026-0001`).
2. Employees start the work, update progress, upload deliverables and submit.
3. Managers approve the work, or return it with a reason.
4. Dashboards, reports and notifications update live for everyone.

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
npm run seed                # creates departments + the first Super Admin (prints a temporary password)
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
| `npm run seed`      | Default settings, departments and the first Super Admin (safe to re-run) |
| `npm test`          | API integration tests (in-memory MongoDB)                       |
| `npm run typecheck` | TypeScript checks for all packages                              |

## Roles

| Role            | Can do                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------- |
| **Super Admin** | Everything: all departments, approvals, reports, users, departments and system settings  |
| **Manager**     | Assign tasks to employees in the departments they manage, review submissions, view team reports |
| **Employee**    | Work on their own tickets: start, update progress, comment, upload and submit             |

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
  - Sessions are httpOnly cookies, valid for 12 hours.
  - Changing or resetting a password signs out other sessions.
  - Deactivating a user ends their sessions immediately.
- **Dashboards and reports** are calculated from each user's permission-scoped ticket list, using the same formulas as the original prototype (`shared/src/stats.ts`). The list endpoint returns light rows (no comments, activity or file data). This keeps it fast for many thousands of tickets. Revisit it if the volume grows very large.
- **Email notifications** are not connected yet. Notifications are in-app and live. The notification service (`server/src/services/notify.service.ts`) is the place to add Amazon SES.

# Deploying VFI Pulse to AWS

This runbook takes VFI Pulse from this folder to a live HTTPS site on AWS. It uses:

- one **EC2** instance (Ubuntu 24.04) running Node.js behind Nginx
- **MongoDB Atlas** for the database
- a private **S3** bucket for ticket attachments

Plan for about an hour the first time. Every step happens in the AWS / Atlas consoles or over SSH. Nothing here needs AWS keys on your laptop.

```
Users ──HTTPS──▶ Nginx (EC2) ──▶ Node.js app :4000 (PM2)
                                     ├──▶ MongoDB Atlas
                                     └──▶ S3 bucket (via the instance's IAM role)
```

**What you need before starting:**
- An AWS account with console access.
- The MongoDB Atlas connection string.
- A domain or sub-domain you can point at the server (for example `pulse.vfigroup.org`), with access to its DNS.
- The name and email of the first Admin.

Region: everything below uses **ap-south-1 (Mumbai)**. Keep EC2, S3 and the Atlas cluster in the same region.

---

## 1. S3 bucket for attachments

1. AWS console → **S3** → **Create bucket**.
2. **Name:** e.g. `vfi-pulse-attachments-prod`. Names are global, so add a suffix if this one is taken.
3. **Region:** `ap-south-1`.
4. **Object Ownership:** ACLs disabled.
5. **Block all public access:** leave **ON**.
6. **Default encryption:** SSE-S3 (the default).
7. **Bucket Versioning:** Enable. This lets you recover a file if it is overwritten or deleted.
8. Create the bucket.

Files are never public. The app checks the user's permission on every download, then hands out a link that expires after 5 minutes.

## 2. IAM role for the server

This gives the EC2 instance access to the bucket without any keys stored on disk.

1. **IAM → Policies → Create policy → JSON.** Paste [deploy/iam-s3-policy.json](deploy/iam-s3-policy.json) and replace `YOUR-BUCKET-NAME` (2 places). Name it `VfiPulseS3Access`.
2. **IAM → Roles → Create role.** Trusted entity: **AWS service → EC2**. Attach `VfiPulseS3Access` and name the role `VfiPulseEC2Role`.

## 3. Launch the EC2 instance

1. **EC2 → Launch instance.**
2. **Name:** `vfi-pulse-prod`.
3. **AMI:** Ubuntu Server 24.04 LTS (64-bit x86).
4. **Instance type:** `t3.small` (2 GB RAM). This is enough for a few hundred users. Choose `t3.medium` if you expect heavy use.
5. **Key pair:** create one, e.g. `vfi-pulse`, and download the `.pem` file. Keep it safe.
6. **Network settings → Create security group** `vfi-pulse-sg` with these inbound rules:

   | Type  | Port | Source                    |
   | ----- | ---- | ------------------------- |
   | SSH   | 22   | **My IP** (office IP only) |
   | HTTP  | 80   | Anywhere (0.0.0.0/0)      |
   | HTTPS | 443  | Anywhere (0.0.0.0/0)      |

7. **Storage:** 20 GB gp3.
8. **Advanced details → IAM instance profile:** `VfiPulseEC2Role`.
9. Launch the instance.
10. **Elastic IP:** EC2 → Elastic IPs → Allocate, then **Associate** it with the instance. This gives the server a fixed address.

## 4. MongoDB Atlas

1. Atlas → **Network Access → Add IP address**. Add the **Elastic IP** from step 3 (`x.x.x.x/32`).
2. Atlas → **Database Access**. Create a database user, e.g. `vfi_pulse_app`, with the **readWrite** role on the `vfi_pulse` database.
3. Copy the connection string and set the database name `vfi_pulse` in it:
   `mongodb+srv://vfi_pulse_app:<password>@<cluster>.mongodb.net/vfi_pulse?retryWrites=true&w=majority`
4. Recommended: turn on **Cloud Backup** for daily snapshots on M10 or larger clusters.

## 5. DNS

At your DNS provider, add an **A record**:

| Name                  | Value      |
| --------------------- | ---------- |
| `pulse.vfigroup.org`  | Elastic IP |

Wait until `ping pulse.vfigroup.org` answers from the Elastic IP before step 8.

## 6. Prepare the server (one time)

From the project folder on your Mac:

```bash
chmod 400 ~/Downloads/vfi-pulse.pem
scp -i ~/Downloads/vfi-pulse.pem deploy/ec2-setup.sh ubuntu@<ELASTIC_IP>:~
ssh -i ~/Downloads/vfi-pulse.pem ubuntu@<ELASTIC_IP> 'sudo bash ~/ec2-setup.sh'
```

This installs Node.js 22, PM2, Nginx, Certbot and automatic security updates. It also creates the `vfi` app user and `/opt/vfi-pulse`, and turns on the firewall.

## 7. Copy the code, configure, start

From your Mac:

```bash
bash deploy/push-to-server.sh ubuntu@<ELASTIC_IP> ~/Downloads/vfi-pulse.pem
ssh -i ~/Downloads/vfi-pulse.pem ubuntu@<ELASTIC_IP>
```

Create the production `.env` on the server:

```bash
sudo -iu vfi
cd /opt/vfi-pulse
cp .env.example .env
nano .env
```

Set at least these values:

```dotenv
NODE_ENV=production
APP_URL=https://pulse.vfigroup.org
MONGODB_URI=mongodb+srv://vfi_pulse_app:<password>@<cluster>.mongodb.net/vfi_pulse?retryWrites=true&w=majority
JWT_SECRET=<output of: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))">
STORAGE_DRIVER=s3
AWS_REGION=ap-south-1
S3_BUCKET=vfi-pulse-attachments-prod
TZ=Asia/Kolkata
SEED_ADMIN_NAME=Full Name
SEED_ADMIN_EMAIL=admin@vfigroup.org
```

Then lock the file down:

```bash
chmod 600 .env
```

Build, start, and create the first admin:

```bash
bash deploy/deploy.sh          # npm ci → build → pm2 start → health check
npm run seed                   # settings + first Admin (prints a password)
```

Copy the **password** that the seed prints.

## 8. Nginx and HTTPS

First add the DNS record where the domain's **nameservers** are hosted (for vfigroup.org that is HostGator, `sns5/sns6.hostgator.in`, not the registrar):

| Type | Host / Name | Points to | TTL |
|---|---|---|---|
| A | `pulse` | the Elastic IP (e.g. `3.111.175.107`) | 300 (or lowest offered) |

Once `dig +short pulse.vfigroup.org` returns the Elastic IP, run on the server:

```bash
exit                                               # back to the ubuntu user
sudo bash /opt/vfi-pulse/deploy/enable-https.sh pulse.vfigroup.org
```

The script checks the DNS record, points Nginx at the domain, gets a Let's Encrypt certificate, and redirects HTTP to HTTPS. It turns on automatic renewal (`certbot.timer`, twice a day, with an Nginx reload after each renewal) and tests it. Finally it sets `APP_URL=https://…` and `COOKIE_SECURE=true` in `.env` and restarts the app. You can add an email address as a second argument to get certificate expiry warnings.

## 9. Email notifications

Email carries task updates, new employees' sign-in details and one-time sign-in codes. It stays off until the server has a mailbox to send from. With Google Workspace:

1. Choose or create the sending mailbox, e.g. `pulse@vfigroup.org`, and turn on **2-Step Verification** for it.
2. Signed in as that mailbox, open <https://myaccount.google.com/apppasswords> and create an app password named `VFI Pulse`. If the page is unavailable, the Workspace admin has to allow 2-Step Verification first.
3. On the server, as `vfi`, run `nano /opt/vfi-pulse/.env` and set:

   ```dotenv
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=pulse@vfigroup.org
   SMTP_PASS=<the 16-character app password, without spaces>
   MAIL_FROM="VFI Pulse <pulse@vfigroup.org>"
   ```

4. Run `pm2 restart vfi-pulse`, then assign a test task. **Settings → Notification preferences** shows Email as **On**. If nothing arrives, run `pm2 logs vfi-pulse` and look for "Email not sent".

## 10. Check it

```bash
curl https://pulse.vfigroup.org/api/health
# {"ok":true,"db":true,"storage":true,"driver":"s3",...}
```

Then confirm in a browser:

1. Open `https://pulse.vfigroup.org` and sign in with the Admin email and password. Then set your own password in **Settings → My profile**.
2. **Settings → Organisation profile:** confirm the defaults or adjust them.
3. **Employees → Add employee:** add your team. Each new person gets their email and password by email (section 9). The password is also shown to you once.
4. As the Admin, create a task. As the employee, start it, upload a file and submit. As the Admin, approve it.
5. **S3 console:** the uploaded file is under `tickets/…` or `briefs/…`.
6. Reboot the instance (`sudo reboot`). After a minute the site should be back up on its own.

---

## Updating to a new version

```bash
bash deploy/push-to-server.sh ubuntu@<ELASTIC_IP> ~/Downloads/vfi-pulse.pem     # from your Mac
ssh -i ~/Downloads/vfi-pulse.pem ubuntu@<ELASTIC_IP> "sudo -iu vfi bash -c 'cd /opt/vfi-pulse && bash deploy/deploy.sh'"
```

`pm2 reload` restarts the app in a few seconds. Open browsers reconnect automatically.

## Day-to-day operations

| Task                         | Command (on the server, as `vfi`: `sudo -iu vfi`)                |
| ---------------------------- | ---------------------------------------------------------------- |
| Status                       | `pm2 status`                                                     |
| Live logs                    | `pm2 logs vfi-pulse`                                             |
| Restart                      | `pm2 restart vfi-pulse`                                          |
| Health                       | `curl -s localhost:4000/api/health`                              |
| Reset a forgotten password   | In the app: Settings → User management → Reset password          |
| Logs on disk                 | `/opt/vfi-pulse/logs/` (rotated daily, 14 kept)                  |

**Backups:**
- The database is backed up by Atlas Cloud Backup.
- Attachments are protected by S3 versioning.
- The server itself holds no data other than `.env`. Keep a copy of `.env` in your password manager.

**Recommended monitoring:**
- Add a CloudWatch alarm on EC2 `StatusCheckFailed`.
- Point an uptime check (for example UptimeRobot or Route 53 health checks) at `https://<domain>/api/health`.

## Security checklist

- [ ] SSH (port 22) is limited to the office IP in the security group.
- [ ] `.env` has `chmod 600`, and `JWT_SECRET` is a fresh random value of at least 32 characters.
- [ ] S3 bucket has Block Public Access **on**.
- [ ] Atlas network access lists only the Elastic IP, and the database user has readWrite on `vfi_pulse` only.
- [ ] HTTPS works and HTTP redirects to it (Certbot `--redirect`).
- [ ] The first admin has set their own password.
